import type { CSSProperties, ReactNode } from "react";
import { CineVideo } from "./cine-video";

/** A building system lit up on the picture. x/y are in the plate's 1600 x 900 space. */
export interface CineHotspot {
  key: string;
  label: string;
  x: number;
  y: number;
  /** Open tenders in that trade right now; 0 shows the name alone. */
  count: number;
  href: string | null;
}

export interface CineBeat {
  key: string;
  /** One word for the progress rail. */
  step: string;
  line: string;
  sub: string;
  cta: { label: string; href: string };
  cta2?: { label: string; href: string };
  /** Picture used when the scenes are stacked (no scroll timelines, or reduced motion). */
  still: string;
  /** Real records laid over the picture. */
  over?: ReactNode;
}

const TOTAL = 7; // hero 0, five beats 1 to 5, the word 6 to 7
const pct = (p: number) => `${Math.max(0, Math.min(100, (p / TOTAL) * 100)).toFixed(2)}%`;
const range = (from: number, to: number) => ({ "--r0": pct(from), "--r1": pct(to) }) as CSSProperties;

/** Architectural lines traced over the building in the day plate (1600 x 900). */
const WIRE = [
  "M580 310 L975 185 L1395 268", // tower roof line
  "M580 310 L580 440 M1395 268 L1395 440", // tower edges
  "M975 185 L975 852", // the near corner
  "M545 447 L975 447 L1452 447", // podium top
  "M545 447 L545 625 M1452 447 L1452 745", // podium edges
  "M545 625 L975 852 L1452 745", // ground line
  "M580 343 L975 250 L1395 311 M580 375 L975 316 L1395 354 M580 408 L975 381 L1395 397", // tower floors
  "M545 483 L975 528 L1452 507 M545 518 L975 609 L1452 566 M545 554 L975 690 L1452 626 M545 590 L975 771 L1452 685", // podium floors
  "M742 186 L742 178 L965 100 L1125 100 L1125 172", // mechanical penthouse
];

/**
 * The cinematic stage (home-v2 prototype). One screen that stays put while the
 * page scrolls under it. A single number, --p (0 at the hero, 7 at the end),
 * is driven by the section's scroll position through a CSS scroll timeline;
 * the camera, the wireframe, the cards and the type all read it. No scroll
 * listener and no animation library; the wheel is never taken over.
 *
 * Without scroll timelines, or with reduced motion on, the same content is a
 * plain stack of sections with still pictures.
 */
export function CineStory({
  hero,
  beats,
  hotspots,
  word,
  audiences,
  skipHref,
}: {
  hero: ReactNode;
  beats: CineBeat[];
  hotspots: CineHotspot[];
  word: string;
  audiences: string[];
  skipHref: string;
}) {
  return (
    <section className="cine" aria-label="How PMRFP works">
      <div className="cine-stage">
        {/* The camera: four plates of one building, moved and cut by --p. */}
        <div className="rig">
          <div className="plate plate-day" style={range(0, 2.65)}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/home-v2/property.webp" alt="" fetchPriority="high" decoding="async" />
            <svg className="wire" viewBox="0 0 1600 900" preserveAspectRatio="none" aria-hidden>
              {WIRE.map((d, i) => (
                <path key={i} d={d} pathLength={1} style={{ "--k": i } as CSSProperties} />
              ))}
            </svg>
            <ul className="hots" style={range(0.62, 2.3)} aria-label="Building systems with open tenders">
              {hotspots.map((h, i) => {
                const inner = (
                  <>
                    <i aria-hidden />
                    <span>
                      <b>{h.label}</b>
                      {h.count > 0 && <em>{h.count} open</em>}
                    </span>
                  </>
                );
                return (
                  <li key={h.key} style={{ "--k": i, left: `${(h.x / 16).toFixed(2)}%`, top: `${(h.y / 9).toFixed(2)}%` } as CSSProperties}>
                    {h.href ? <a href={h.href}>{inner}</a> : <span className="hot">{inner}</span>}
                  </li>
                );
              })}
            </ul>
          </div>
          <div className="plate plate-crew" aria-hidden>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/home-v2/crew.webp" alt="" loading="lazy" decoding="async" />
          </div>
          <div className="plate plate-tech" aria-hidden>
            <CineVideo src="/video/home-v2/tech.mp4" poster="/images/home-v2/tech.webp" />
          </div>
          <div className="plate plate-dusk" aria-hidden>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/home-v2/dusk.webp" alt="" loading="lazy" decoding="async" />
          </div>
        </div>
        <div className="cine-shade" aria-hidden />

        <header className="beat beat-hero first" style={{ "--i": 0, ...range(0, 0.6) } as CSSProperties}>
          <div className="cine-media" aria-hidden>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/home-v2/property.webp" alt="" fetchPriority="high" decoding="async" />
          </div>
          {hero}
        </header>

        {beats.map((b, i) => (
          <article key={b.key} className={`beat beat-${b.key}`} style={{ "--i": i + 1, ...range(i + 0.45, i + 1.55) } as CSSProperties}>
            <div className="cine-media" aria-hidden>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={b.still} alt="" loading="lazy" decoding="async" />
            </div>
            <div className="cine-copy">
              <h2>{b.line}</h2>
              <p>{b.sub}</p>
              <div className="cine-ctas">
                <a href={b.cta.href} className="pf-btn mint hv2-cta">{b.cta.label}</a>
                {b.cta2 && <a href={b.cta2.href} className="hv2-cta2">{b.cta2.label}</a>}
              </div>
            </div>
            {b.over && <div className="cine-over">{b.over}</div>}
          </article>
        ))}

        {/* The word: the dusk plate shows through the letters while the type pans across. */}
        <div className="word-cover" aria-hidden>
          <p className="word">{word}</p>
        </div>
        <article className="beat beat-word last" style={{ "--i": 6, ...range(5.45, 7) } as CSSProperties}>
          <div className="word-end">
            <h2><span className="hv2-sr">{word}. </span>An entire industry, on one board.</h2>
            <a href={skipHref} className="pf-btn mint hv2-cta">See open tenders</a>
          </div>
          <ul className="aud">
            {audiences.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
        </article>

        <ol className="cine-steps" aria-hidden>
          {beats.map((b, i) => (
            <li key={b.key} style={{ "--i": i + 1 } as CSSProperties}>{b.step}</li>
          ))}
        </ol>
        <a href={skipHref} className="cine-skip">Skip to open tenders</a>
      </div>
    </section>
  );
}
