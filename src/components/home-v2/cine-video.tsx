"use client";

import { useEffect, useRef, useState } from "react";
import { phoneOf } from "@/lib/home-v2/images";

/**
 * A muted background clip for one story scene. The poster image renders first
 * (with a marker, the still waits too). The clip is only fetched when its part of the story is
 * near, only plays while that part is on screen, and never loads for visitors
 * who asked for reduced motion or data saving, or when the stage is not shown.
 *
 * `watch` is the id of a marker laid out where this clip's part of the scroll
 * sits. All clips share one fixed stage, so watching the clip itself would
 * load every one of them at page load.
 */
export function CineVideo({ src, poster, alt = "", watch }: { src: string; poster?: string; alt?: string; watch?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [load, setLoad] = useState(false);

  useEffect(() => {
    const el = box.current;
    if (!el || el.offsetParent === null) return; // stage hidden (stacked fallback): stills only
    if (!window.matchMedia("(prefers-reduced-motion: no-preference)").matches) return;
    const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    if (conn?.saveData) return;
    const target = (watch && document.getElementById(watch)) || el;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) setLoad(true);
        const v = video.current;
        if (!v) return;
        if (e.isIntersecting) void v.play().catch(() => {});
        else v.pause();
      },
      { rootMargin: "150% 0px" },
    );
    io.observe(target);
    return () => io.disconnect();
  }, [watch]);

  return (
    <div ref={box} className="cine-video">
      {poster && (load || !watch) && (
        <picture>
          {phoneOf(poster) && <source media="(max-width: 899px)" srcSet={phoneOf(poster)!} />}
          { }
          <img src={poster} alt={alt} loading="lazy" decoding="async" />
        </picture>
      )}
      {load && <video ref={video} src={src} muted autoPlay loop playsInline preload="auto" aria-hidden />}
    </div>
  );
}
