import type { CSSProperties, ReactNode } from "react";
import { CineVideo } from "./cine-video";

export interface CineScene {
  key: string;
  line: string;
  sub?: string;
  media: { kind: "photo"; src: string; alt: string } | { kind: "video"; src: string; poster: string; alt: string };
  /** Real records or links laid over the picture (DOM, clickable). */
  overlay?: ReactNode;
}

/**
 * The cinematic story (home-v2 prototype). One full-screen stage that stays put
 * while the page scrolls underneath it; each scene's picture, line and cards
 * are driven by the scroll position through CSS scroll timelines (no scroll
 * listener, no script, nothing locks the wheel). Where the browser has no
 * scroll timelines, or the visitor asked for less motion, the same scenes are
 * simply stacked as full-width sections.
 */
export function CineStory({ scenes, word, wordPhoto, wordLine, skipHref }: { scenes: CineScene[]; word: string; wordPhoto: string; wordLine: string; skipHref: string }) {
  const n = scenes.length + 1;
  return (
    <section className="cine" style={{ "--n": n } as CSSProperties} aria-label="How PMRFP works">
      <div className="cine-stage">
        {scenes.map((s, i) => (
          <article key={s.key} className={`cine-scene${i === 0 ? " first" : ""}`} style={{ "--i": i } as CSSProperties}>
            <div className="cine-media">
              {s.media.kind === "video" ? (
                <CineVideo src={s.media.src} poster={s.media.poster} alt={s.media.alt} />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={s.media.src} alt={s.media.alt} loading="lazy" decoding="async" />
              )}
            </div>
            <div className="cine-shade" aria-hidden />
            <div className="cine-copy">
              <h2>{s.line}</h2>
              {s.sub && <p>{s.sub}</p>}
            </div>
            {s.overlay && <div className="cine-over">{s.overlay}</div>}
          </article>
        ))}
        <article className="cine-scene cine-word last" style={{ "--i": scenes.length } as CSSProperties}>
          <p className="cine-mask" style={{ backgroundImage: `url(${wordPhoto})` }}>{word}</p>
          <p className="cine-word-line">{wordLine}</p>
        </article>
        <div className="cine-rail" aria-hidden><i /></div>
        <a href={skipHref} className="cine-skip">Skip to open tenders</a>
      </div>
    </section>
  );
}
