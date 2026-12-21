import type { CSSProperties, ReactNode } from "react";
import { Check } from "lucide-react";
import { CineVideo } from "./cine-video";

/** A general card in the story: a category or a kind of member, linked to a general page. Never one record. */
export interface CineCard {
  key: string;
  kicker: string;
  label: string;
  meta?: string;
  href: string;
  /** Hero scene only: a small picture and the action line. */
  thumb?: string;
  action?: string;
}

export interface CineBeat {
  key: string;
  /** One word for the progress rail. */
  step: string;
  line: string;
  /** The end of the headline, in mint, like the hero's last word. */
  accent?: string;
  sub: string;
  cta: { label: string; href: string };
  cta2?: { label: string; href: string };
  /** Picture used when the scenes are stacked (no scroll timelines, or reduced motion). */
  still: string;
  /** The one thing to look at on the picture: a pin with a card tied to it. */
  focus?: { kicker: string; label: string; items?: string[] };
  /** How far into the beat the first card starts (in steps of --p). */
  cardDelay?: number;
  /** Cards that fly out of the building into a deck. */
  cards?: CineCard[];
  /** A head pill with rows that connect to it, one line at a time. */
  graph?: { head: string; rows: CineCard[] };
  /** One general figure with its page. */
  stat?: { kicker: string; value: string; meta: string; href: string };
}

/*
 * The master clock. --p runs 0 (hero) to 7 (end of the word) with the scroll.
 * Layers, bottom to top, each with its own windows on that one clock:
 *   1 camera plates   2 the roofline and the pinned cards   3 cards   4 headlines and buttons   5 site header (outside the stage)
 * Headline windows never overlap: hero 0 to 0.5, beat n from n - 0.5 to n + 0.5, the word 5.5 to 7.
 */
const TOTAL = 7;
const pct = (p: number) => `${Math.max(0, Math.min(100, (p / TOTAL) * 100)).toFixed(2)}%`;
const win = (from: number, to: number) => ({ "--r0": pct(from), "--r1": pct(to) }) as CSSProperties;

/** Where each clip lives on the clock: [marker id, from, to]. */
const MARKS: [string, number, number][] = [
  ["cm-yard", 2.8, 3.7],
  ["cm-tech", 3.3, 4.2],
  ["cm-types", 3.85, 4.75],
  ["cm-city", 4.9, 7],
];

/** The roof of the building in the day plate, traced (1600 x 900): the part slide 3 is about. */
const WIRE = ["M592 281 L970 147 L1352 226", "M742 214 L742 178 L815 173 L1022 100 L1125 121 L1125 160"];

/** A pin on the picture with its card. Slide 2 pins the leak, slide 3 the roof above it. */
function Focus({ f, at: pin, line, name, from, to }: { f: NonNullable<CineBeat["focus"]>; at: [number, number]; line: string; name: string; from: number; to: number }) {
  return (
    <div className={`fx fx-${name}`} style={{ "--s": from, ...win(from, to) } as CSSProperties}>
      <svg className="fx-line" viewBox="0 0 1600 900" preserveAspectRatio="none" aria-hidden>
        <path d={line} pathLength={1} />
      </svg>
      <i className="hs-pin main" aria-hidden style={at(pin)} />
      <div className="fx-card">
        <span className="hv2-kicker">{f.kicker}</span>
        <strong>{f.label}</strong>
        {f.items && (
          <ul>
            {f.items.map((t, i) => (
              <li key={t} style={{ "--k": i } as CSSProperties}><Check aria-hidden size={16} strokeWidth={3} />{t}</li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

/* The hero scene, in the cityscape's 1600 x 900 space: three members of the network and two more lit properties. */
const HS_PINS: [number, number][] = [[1330, 313], [726, 528]];
const HS_MAIN: Record<string, [number, number]> = { rfp: [935, 319], trade: [1493, 522], supplier: [1179, 656] };
/* tender to the businesses that bid, businesses to the suppliers behind them, supplies back to the property */
const HS_LINKS = ["M935 319 Q1250 300 1493 522", "M1493 522 Q1400 665 1179 656", "M1179 656 Q985 560 935 319"];
const at = ([x, y]: [number, number]) => ({ left: `${(x / 16).toFixed(2)}%`, top: `${(y / 9).toFixed(2)}%` });

function Card({ c, className, style }: { c: CineCard; className: string; style: CSSProperties }) {
  return (
    <a href={c.href} className={className} style={style}>
      <span className="hv2-kicker">{c.kicker}</span>
      <strong>{c.label}</strong>
      {c.meta && <span className="cine-card-meta">{c.meta}</span>}
    </a>
  );
}

/**
 * The cinematic stage (home-v2 prototype). One screen that stays put while the
 * page scrolls under it. One number, --p, is driven by the section's scroll
 * position through a CSS scroll timeline; every layer reads it. There is no
 * script, so nothing initialises twice, nothing needs cleanup, and any scroll
 * position (forward, backward, dragged, jumped to, after a resize) always
 * shows the same frame. The wheel is never taken over.
 *
 * Anything not on screen is `visibility: hidden` (no clicks, no focus, not
 * read out), and links only take clicks once they are close to fully drawn.
 *
 * Without scroll timelines, or with reduced motion on, the same content is a
 * plain stack of sections with still pictures.
 */
export function CineStory({
  hero,
  beats,
  word,
  endLine,
  audiences,
  skipHref,
  scene,
}: {
  hero: ReactNode;
  beats: CineBeat[];
  word: string;
  endLine: string;
  audiences: string[];
  skipHref: string;
  /** Three general cards for the hero cityscape, keyed rfp, trade, supplier. */
  scene: CineCard[];
}) {
  const focusOf = (key: string) => beats.find((b) => b.key === key)?.focus;
  return (
    <section className="cine" aria-label="How PMRFP works">
      {/* Markers laid out where each clip's part of the scroll sits, so a clip loads and plays only near its moment. */}
      {MARKS.map(([id, from, to]) => (
        <i key={id} id={id} className="cine-mark" aria-hidden style={{ "--m0": from, "--m1": to } as CSSProperties} />
      ))}
      <div className="cine-stage">
        {/* Layer 1, the camera: plates moved and cut by --p. The hero cityscape is last so it sits on top. */}
        <div className="rig">
          {/* the building, by day, once we are back outside */}
          <div className="plate plate-day">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/home-v2/property.webp" alt="" loading="lazy" decoding="async" />
            {/* Layer 2: the wireframe and the lit systems, fixed to the building. */}
            <svg className="wire" viewBox="0 0 1600 900" preserveAspectRatio="none" aria-hidden>
              {WIRE.map((d, i) => (
                <path key={i} d={d} pathLength={1} style={{ "--k": i } as CSSProperties} />
              ))}
            </svg>
            {focusOf("rfp") && <Focus f={focusOf("rfp")!} at={[1075, 172]} line="M1075 172 L1075 330" name="rfp" from={1.78} to={2.5} />}
          </div>
          {/* one requirement: inside a unit */}
          <div className="plate plate-need">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/home-v2/leak.webp" alt="" loading="lazy" decoding="async" />
            {focusOf("need") && <Focus f={focusOf("need")!} at={[1100, 200]} line="M1100 200 L1100 400" name="need" from={0.8} to={1.5} />}
          </div>
          {/* the trades */}
          <div className="plate plate-crew" aria-hidden>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/home-v2/crew.webp" alt="" loading="lazy" decoding="async" />
          </div>
          {/* suppliers and materials */}
          <div className="plate plate-yard" aria-hidden>
            <CineVideo src="/video/home-v2/yard.mp4" poster="/images/home-v2/yard.webp" watch="cm-yard" />
          </div>
          <div className="plate plate-tech" aria-hidden>
            <CineVideo src="/video/home-v2/tech.mp4" poster="/images/home-v2/tech.webp" watch="cm-tech" />
          </div>
          {/* homes, storefronts, offices, warehouses */}
          <div className="plate plate-types" aria-hidden>
            <CineVideo src="/video/home-v2/types.mp4" poster="/images/home-v2/types.webp" watch="cm-types" />
          </div>
          <div className="plate plate-dusk" aria-hidden>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/home-v2/dusk.webp" alt="" loading="lazy" decoding="async" />
          </div>
          {/* the city: the same building, one lit block among a district */}
          <div className="plate plate-city" aria-hidden>
            <CineVideo src="/video/home-v2/city.mp4" poster="/images/home-v2/city.webp" watch="cm-city" />
          </div>
          {/* the hero: a whole district, with the network drawn onto it during the first five seconds */}
          <div className="plate plate-hero">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/home-v2/hero.webp" alt="" fetchPriority="high" decoding="async" />
            <div className="hs" style={win(0, 0.34)}>
              <svg className="hs-lines" viewBox="0 0 1600 900" preserveAspectRatio="none" aria-hidden>
                {HS_LINKS.map((d, i) => (
                  <g key={i} style={{ "--k": i } as CSSProperties}>
                    <path className="c" d={d} pathLength={1} />
                    <path className="l" d={d} pathLength={1} />
                    <path className="f" d={d} pathLength={1} />
                  </g>
                ))}
              </svg>
              {HS_PINS.map((xy, i) => (
                <i key={i} className="hs-pin" aria-hidden style={{ ...at(xy), "--n": i } as CSSProperties} />
              ))}
              {scene.map((c, i) => (
                <i key={c.key} className="hs-pin main" aria-hidden style={{ ...at(HS_MAIN[c.key] ?? [0, 0]), "--n": 2 + i } as CSSProperties} />
              ))}
              {scene.map((c, i) => (
                <a key={c.key} href={c.href} className={`hs-card hs-${c.key}`} style={{ "--n": i } as CSSProperties}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {c.thumb && <img className="hs-thumb" src={c.thumb} alt="" width={72} height={72} decoding="async" />}
                  <span className="hs-body">
                    <span className="hv2-kicker">{c.kicker}</span>
                    <strong>{c.label}</strong>
                    {c.meta && <span className="hs-meta">{c.meta}</span>}
                    {c.action && <em>{c.action}</em>}
                  </span>
                </a>
              ))}
            </div>
          </div>
        </div>
        <div className="hero-shade" aria-hidden />
        <div className="cine-shade" aria-hidden />

        {/* Layer 4: one headline with its buttons at a time. */}
        <header className="beat beat-hero first" style={{ "--i": 0, ...win(0, 0.5) } as CSSProperties}>
          <div className="cine-media" aria-hidden>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/home-v2/hero.webp" alt="" fetchPriority="high" decoding="async" />
          </div>
          {hero}
        </header>

        {beats.map((b, i) => {
          const from = i + 0.5;
          const to = i + 1.5;
          return (
            <article key={b.key} className={`beat beat-${b.key}`} style={{ "--i": i + 1, ...win(from, to) } as CSSProperties}>
              <div className="cine-media" aria-hidden>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={b.still} alt="" loading="lazy" decoding="async" />
              </div>
              <div className="cine-copy">
                <h2>{b.line}{b.accent && <> <span>{b.accent}</span></>}</h2>
                <p>{b.sub}</p>
                <div className="cine-ctas">
                  <a href={b.cta.href} className="pf-btn mint hv2-cta">{b.cta.label}</a>
                  {b.cta2 && <a href={b.cta2.href} className="hv2-cta2">{b.cta2.label}</a>}
                </div>
              </div>
              {b.focus && (
                <div className="cine-over fx-stack">
                  <span className="hv2-kicker">{b.focus.kicker}</span>
                  <strong>{b.focus.label}</strong>
                  {b.focus.items && <ul>{b.focus.items.map((t) => <li key={t}><Check aria-hidden size={16} strokeWidth={3} />{t}</li>)}</ul>}
                </div>
              )}
              {/* Layer 3: cards, each on its own window inside the beat. */}
              {b.cards && b.cards.length > 0 && (
                <div className="cine-over cine-deck">
                  {b.cards.map((c, k) => {
                    const s = from + (b.cardDelay ?? 0.06) + k * 0.07;
                    return <Card key={c.key} c={c} className="cine-card fly" style={{ "--k": k, "--s": s, ...win(s, to) } as CSSProperties} />;
                  })}
                </div>
              )}
              {b.graph && (
                <div className="cine-over cine-graph">
                  <p className="cine-graph-head">{b.graph.head}</p>
                  <ul>
                    {b.graph.rows.map((c, k) => {
                      const s = from + 0.06 + k * 0.07;
                      return (
                        <li key={c.key} className="fly" style={{ "--k": k, "--s": s, ...win(s, to) } as CSSProperties}>
                          <Card c={c} className="cine-row" style={{}} />
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
              {b.stat && (
                <div className="cine-over">
                  <a href={b.stat.href} className="cine-win">
                    <span className="hv2-kicker">{b.stat.kicker}</span>
                    <span className="cine-win-n">{b.stat.value}</span>
                    <span className="cine-win-meta">{b.stat.meta}</span>
                  </a>
                </div>
              )}
            </article>
          );
        })}

        {/* The word: the dusk plate shows through the letters while the type pans across. */}
        <div className="word-cover" aria-hidden>
          <p className="word">{word}</p>
        </div>
        <article className="beat beat-word last" style={{ "--i": 6, ...win(5.5, 7) } as CSSProperties}>
          <ul className="aud">
            {audiences.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
          <div className="word-end" style={win(6.66, 7)}>
            <h2><span className="hv2-sr">{word}. </span>{endLine}</h2>
            <a href={skipHref} className="pf-btn mint hv2-cta">See open tenders</a>
          </div>
        </article>

        <ol className="cine-steps" aria-hidden>
          {beats.map((b, i) => (
            <li key={b.key} style={{ "--i": i + 1 } as CSSProperties}>{b.step}</li>
          ))}
        </ol>
        <a href={skipHref} className="cine-skip" style={win(0.5, 6.5)}>Skip to open tenders</a>
      </div>
    </section>
  );
}
