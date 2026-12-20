"use client";

import { useEffect, useRef, useState } from "react";

/**
 * A muted background clip for one story scene. The poster image renders first
 * (server-side, lazy; the hero passes none because its still is already there). The clip is only fetched once its scene is near the
 * screen, only plays while on screen, and never loads for visitors who asked
 * for reduced motion or data saving.
 */
export function CineVideo({ src, poster, alt = "" }: { src: string; poster?: string; alt?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [load, setLoad] = useState(false);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    if (!window.matchMedia("(prefers-reduced-motion: no-preference)").matches) return;
    const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    if (conn?.saveData) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) setLoad(true);
        const v = video.current;
        if (!v) return;
        if (e.isIntersecting) void v.play().catch(() => {});
        else v.pause();
      },
      { rootMargin: "50% 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div ref={box} className="cine-video">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {poster && <img src={poster} alt={alt} loading="lazy" decoding="async" />}
      {load && <video ref={video} src={src} muted autoPlay loop playsInline preload="auto" aria-hidden />}
    </div>
  );
}
