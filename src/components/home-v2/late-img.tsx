"use client";

import { useSyncExternalStore } from "react";
import { phoneOf } from "@/lib/home-v2/images";

/**
 * A story picture that waits its turn. Every scene shares one sticky screen, so
 * the browser's own lazy loading sees them all as "on screen" and fetches the
 * lot at once: on a slow phone that held the first picture back by seconds.
 * These start once the page has loaded, or at the first scroll, tap or key,
 * whichever comes first. Without script the picture is plain HTML.
 */
let open = false;
const waiting = new Set<() => void>();
const STARTS = ["scroll", "wheel", "touchstart", "keydown"] as const;

function start() {
  if (open) return;
  open = true;
  for (const e of STARTS) window.removeEventListener(e, start);
  window.removeEventListener("load", start);
  for (const cb of waiting) cb();
}

function subscribe(cb: () => void): () => void {
  if (!open && waiting.size === 0) {
    if (document.readyState === "complete") queueMicrotask(start);
    else {
      window.addEventListener("load", start);
      for (const e of STARTS) window.addEventListener(e, start, { passive: true });
    }
  }
  waiting.add(cb);
  return () => { waiting.delete(cb); };
}

export function LateImg({ src, alt = "", className, width, height }: { src: string; alt?: string; className?: string; width?: number; height?: number }) {
  const ready = useSyncExternalStore(subscribe, () => open, () => false);
  const small = phoneOf(src);
  const img = (
    <picture>
      {small && <source media="(max-width: 899px)" srcSet={small} />}
      <img className={className} src={src} alt={alt} width={width} height={height} loading="lazy" decoding="async" />
    </picture>
  );
  return ready ? img : <noscript>{img}</noscript>;
}
