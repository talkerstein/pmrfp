import { track, type BeaconProps } from "@/lib/tracking/client";
import { isHomeEvent, type HomeEvent } from "@/lib/tracking/events";
import { gaEvent } from "@/lib/tracking/ga-events";

/** Phone, tablet or desktop, by the width of the window (the same breaks the page uses). */
export function deviceOf(width: number): "phone" | "tablet" | "desktop" {
  return width < 700 ? "phone" : width < 1100 ? "tablet" : "desktop";
}

/**
 * One event from the home. Goes to our own counter (/api/t, which drops it until
 * PMRFP_HOME_EVENTS is on) and to GA4 when the visitor accepted analytics.
 * Never pass what someone typed: only which mode, which button and which kind of
 * visitor. Where the visit came from is already on every row (utm, first touch).
 */
export function homeEvent(event: HomeEvent, props: BeaconProps = {}): void {
  if (typeof window === "undefined") return;
  const all: BeaconProps = { ...props, device: deviceOf(window.innerWidth) };
  track(event, all);
  const ga: Record<string, string | number | boolean> = {};
  for (const [k, v] of Object.entries(all)) if (v !== null) ga[k] = v;
  gaEvent(event, ga);
}

/** Reads `data-ev="home_card_clicked" data-ev-place="hero" data-ev-kind="tenders"` off a clicked element. */
export function eventFromData(data: Record<string, string | undefined>): { event: HomeEvent; props: BeaconProps } | null {
  if (!isHomeEvent(data.ev)) return null;
  const props: BeaconProps = {};
  if (data.evPlace) props.place = data.evPlace;
  if (data.evKind) props.kind = data.evKind;
  if (data.evRole) props.role = data.evRole;
  return { event: data.ev, props };
}
