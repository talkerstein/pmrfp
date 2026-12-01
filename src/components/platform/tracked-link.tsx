"use client";

import type { CSSProperties, ReactNode } from "react";
import { track, type BeaconProps } from "@/lib/tracking/client";
import type { ClientEvent } from "@/lib/tracking/events";
import { localizePath } from "@/i18n/config";
import { useLang } from "@/i18n/provider";

/**
 * A link that reports one first-party funnel event when clicked (the same
 * site_events the live pages report, e.g. upgrade_clicked), then navigates.
 * Only events a browser is allowed to report (CLIENT_EVENTS) are accepted.
 */
export function TrackedLink({ href, event, props, className, style, children }: { href: string; event: ClientEvent; props?: BeaconProps; className?: string; style?: CSSProperties; children: ReactNode }) {
  const lang = useLang();
  return (
    <a href={localizePath(href, lang)} className={className} style={style} onClick={() => track(event, props)}>
      {children}
    </a>
  );
}
