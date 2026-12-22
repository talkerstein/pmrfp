"use client";

import { useEffect } from "react";
import { eventFromData, homeEvent, homeOpened } from "@/lib/home-v2/track";

/**
 * Counts clicks on the home's cards and buttons. One listener for the page: any
 * link with a data-ev attribute is counted, so the server-rendered markup needs
 * no script of its own. The link itself is never held up. Also counts that the
 * page was shown.
 */
export function HomeTracker() {
  useEffect(() => {
    homeOpened(location.pathname);
    const onClick = (e: MouseEvent) => {
      if (e.type === "auxclick" && e.button !== 1) return;
      const el = (e.target as Element | null)?.closest?.<HTMLElement>(".hv2 [data-ev]");
      const hit = el && eventFromData(el.dataset);
      if (hit) homeEvent(hit.event, hit.props);
    };
    document.addEventListener("click", onClick);
    document.addEventListener("auxclick", onClick);
    return () => {
      document.removeEventListener("click", onClick);
      document.removeEventListener("auxclick", onClick);
    };
  }, []);
  return null;
}
