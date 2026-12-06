"use client";

import { useEffect, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import { track, type BeaconProps } from "@/lib/tracking/client";
import type { ClientEvent } from "@/lib/tracking/events";

export interface NudgeEvents {
  /** Sent once when the card is drawn. */
  view?: ClientEvent;
  /** Sent when it is hidden. */
  dismiss?: ClientEvent;
  props?: BeaconProps;
}

function remember(name: string, value: string, maxAge: number) {
  const secure = window.location.protocol === "https:" ? "; secure" : "";
  document.cookie = `${name}=${value}; path=/; max-age=${maxAge}; samesite=lax${secure}`;
}

/**
 * The browser half of components/growth/nudge: notes that the card was shown
 * (which starts its once-a-day clock), and hides it for good on "hide". The
 * server already decided it may show, and computed both cookie values.
 */
export function NudgeFrame({
  id,
  cookie,
  maxAge,
  values,
  events,
  hideLabel,
  className,
  children,
}: {
  id: string;
  cookie: string;
  maxAge: number;
  values: { shown: string; dismissed: string };
  events?: NudgeEvents;
  hideLabel: string;
  className?: string;
  children: ReactNode;
}) {
  const [hidden, setHidden] = useState(false);
  const view = events?.view;
  const dismiss = events?.dismiss;
  const props = JSON.stringify(events?.props ?? {});

  useEffect(() => {
    remember(cookie, values.shown, maxAge);
    if (view) track(view, JSON.parse(props) as BeaconProps);
  }, [cookie, values.shown, maxAge, view, props]);

  if (hidden) return null;
  return (
    <section className={`relative ${className ?? ""}`} data-nudge={id}>
      <button
        type="button"
        onClick={() => {
          remember(cookie, values.dismissed, maxAge);
          if (dismiss) track(dismiss, JSON.parse(props) as BeaconProps);
          setHidden(true);
        }}
        aria-label={hideLabel}
        title={hideLabel}
        className="absolute right-2 top-2 inline-flex size-11 items-center justify-center rounded-full text-muted-foreground hover:bg-black/5 hover:text-foreground"
      >
        <X className="size-4" aria-hidden />
      </button>
      {children}
    </section>
  );
}
