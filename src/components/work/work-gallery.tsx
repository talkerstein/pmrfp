"use client";
/* eslint-disable @next/next/no-img-element -- photos are pre-sized WebP files from the importer, served as they are */

import { useCallback, useEffect, useRef, useState } from "react";
import type { ImportedImage } from "@/lib/portfolio-imports/types";

export interface GalleryLabels {
  before: string;
  after: string;
  close: string;
  prev: string;
  next: string;
  /** "Photo {n} of {total}" */
  count: string;
  /** "Open photo {n} full screen" */
  open: string;
}

const fill = (s: string, n: number, total: number) => s.replace("{n}", String(n)).replace("{total}", String(total));

/**
 * The photos of one entry. Before/after pairs sit side by side first; every
 * photo opens in a full-screen viewer with arrow keys, swipe and Escape.
 */
export function WorkGallery({ images, pairs, labels }: { images: ImportedImage[]; pairs: [string, string][]; labels: GalleryLabels }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [at, setAt] = useState<number | null>(null);
  const touch = useRef<number | null>(null);
  const total = images.length;
  const index = (id: string) => images.findIndex((i) => i.id === id);
  const paired = new Set(pairs.flat());

  const open = (i: number) => { setAt(i); dialog.current?.showModal(); };
  const close = () => dialog.current?.close();
  const step = useCallback((d: number) => setAt((i) => (i === null ? i : (i + d + total) % total)), [total]);

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") step(1);
      else if (e.key === "ArrowLeft") step(-1);
    };
    const onClose = () => setAt(null);
    el.addEventListener("keydown", onKey);
    el.addEventListener("close", onClose);
    return () => { el.removeEventListener("keydown", onKey); el.removeEventListener("close", onClose); };
  }, [step]);

  const Shot = ({ img, hero = false }: { img: ImportedImage; hero?: boolean }) => (
    <button type="button" className="pw-shot" onClick={() => open(index(img.id))} aria-label={fill(labels.open, index(img.id) + 1, total)}>
      <img
        src={hero ? img.src : img.thumb}
        srcSet={`${img.thumb} 640w, ${img.src} 1600w`}
        sizes={hero ? "(max-width: 900px) 100vw, 760px" : "(max-width: 560px) 50vw, 260px"}
        width={img.width}
        height={img.height}
        alt={img.alt}
        loading={hero ? "eager" : "lazy"}
        decoding="async"
      />
      {(img.role === "before" || img.role === "after") && <span className={`lb ${img.role}`}>{img.role === "before" ? labels.before : labels.after}</span>}
    </button>
  );

  const rest = images.filter((i) => !paired.has(i.id));
  const current = at === null ? null : images[at];
  return (
    <div>
      {pairs.map(([b, a]) => (
        <div className="pw-pair" key={b + a}>
          <Shot img={images[index(b)]} />
          <Shot img={images[index(a)]} />
        </div>
      ))}
      {rest.length > 0 && (
        <div className={`pw-shots${rest.length === 1 && pairs.length === 0 ? " one" : ""}`}>
          {rest.map((img) => <Shot key={img.id} img={img} hero={rest.length === 1 && pairs.length === 0} />)}
        </div>
      )}
      <dialog
        ref={dialog}
        className="pw-lb"
        aria-label={current ? fill(labels.count, (at ?? 0) + 1, total) : undefined}
        onClick={(e) => { if (e.target === e.currentTarget) close(); }}
      >
        {current && (
          <div
            className="in"
            onClick={(e) => { if (e.target === e.currentTarget) close(); }}
            onTouchStart={(e) => { touch.current = e.touches[0].clientX; }}
            onTouchEnd={(e) => {
              const dx = e.changedTouches[0].clientX - (touch.current ?? e.changedTouches[0].clientX);
              if (Math.abs(dx) > 50) step(dx < 0 ? 1 : -1);
              touch.current = null;
            }}
          >
            <img src={current.src} width={current.width} height={current.height} alt={current.alt} />
            <button type="button" className="x" onClick={close} aria-label={labels.close} autoFocus>×</button>
            {total > 1 && <button type="button" className="pv" onClick={() => step(-1)} aria-label={labels.prev}>‹</button>}
            {total > 1 && <button type="button" className="nx" onClick={() => step(1)} aria-label={labels.next}>›</button>}
            <div className="cap" aria-live="polite">
              <b>{fill(labels.count, (at ?? 0) + 1, total)}{current.role === "before" ? ` · ${labels.before}` : current.role === "after" ? ` · ${labels.after}` : ""}</b>
              {current.alt}
            </div>
          </div>
        )}
      </dialog>
    </div>
  );
}
