"use client";

import { useEffect, useRef } from "react";
import { ViewabilityTimer } from "@/lib/ads/viewability";

/**
 * Sends rendered / measurable / viewable for one served ad, each at most
 * once. First-party POST only: no cookies (credentials "omit"), no storage,
 * no fingerprinting. The server dedupes per decision, so remounts and
 * replays cannot add views. Previews send nothing.
 */
export function AdObserver({ token, preview }: { token: string; preview: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current?.parentElement;
    if (!el || preview) return;
    const send = (k: string) =>
      fetch("/api/ads/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ t: token, k, ct: new Date().toISOString() }),
        credentials: "omit",
        keepalive: true,
      }).catch(() => {});

    send("rendered");
    if (typeof IntersectionObserver === "undefined") return;

    let timer: ReturnType<typeof setTimeout> | null = null;
    const clock = new ViewabilityTimer((s) => send(s));
    const schedule = () => {
      if (timer) clearTimeout(timer);
      timer = null;
      const due = clock.dueAt();
      if (due !== null) timer = setTimeout(() => { clock.tick(performance.now()); schedule(); }, Math.max(0, due - performance.now()) + 20);
    };
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) clock.observe(e.intersectionRatio, performance.now());
        schedule();
        if (clock.has("viewable")) io.disconnect();
      },
      { threshold: [0, 0.25, 0.5, 0.75, 1] },
    );
    const onVisibility = () => {
      clock.setTabVisible(document.visibilityState === "visible", performance.now());
      schedule();
    };
    clock.setTabVisible(document.visibilityState === "visible", performance.now());
    document.addEventListener("visibilitychange", onVisibility);
    io.observe(el);
    return () => {
      io.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      if (timer) clearTimeout(timer);
    };
  }, [token, preview]);
  return <span ref={ref} hidden />;
}
