"use client";

import { useEffect, useRef } from "react";
import { cameFromBadge, VISIT_PATH } from "@/lib/badge/kit";
import { browserOptedOut } from "@/lib/tracking/privacy";

/**
 * On a public company profile: when the visitor arrived by the company's
 * badge (utm_source=badge), count one badge visit (/api/badge-kit/visit).
 * Once per page view; nothing at all for Do-Not-Track / Global Privacy
 * Control browsers. Renders nothing, reads the URL in the browser so the
 * page itself stays cacheable.
 */
export function BadgeVisitBeacon({ slug }: { slug: string }) {
  const sent = useRef(false);
  useEffect(() => {
    if (sent.current || !cameFromBadge(window.location.search)) return;
    if (browserOptedOut(navigator as Navigator & { globalPrivacyControl?: boolean }, window as Window & { doNotTrack?: string | null })) return;
    sent.current = true;
    fetch(VISIT_PATH, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ slug }),
      keepalive: true,
      credentials: "omit",
    }).catch(() => {});
  }, [slug]);
  return null;
}
