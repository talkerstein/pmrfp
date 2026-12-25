import { trackPageView, type BeaconProps } from "@/lib/tracking/client";
import { gaEvent } from "@/lib/tracking/ga-events";
import { HOME_OPENED, HOME_PATH, homeStepPath, isHomeEvent, type HomeEvent } from "./steps";

/** Phone, tablet or desktop, by the width of the window (the same breaks the page uses). */
export function deviceOf(width: number): "phone" | "tablet" | "desktop" {
  return width < 700 ? "phone" : width < 1100 ? "tablet" : "desktop";
}

/** Paths already counted since this page loaded. */
const counted = new Set<string>();

/** The new home was shown. At its own address the page view already says so. Once per page load. */
export function homeOpened(pathname: string): void {
  if (pathname.endsWith(HOME_PATH) || counted.has(HOME_OPENED)) return;
  counted.add(HOME_OPENED);
  trackPageView(HOME_OPENED);
}

/**
 * One tap on the home. Goes to our own counter as a page view of its own (see
 * steps.ts), once per page load, and to GA4 when the visitor accepted analytics.
 * Never pass what someone typed: only which mode, which button and which kind of
 * visitor. Where the visit came from is already on every row (utm, first touch).
 */
export function homeEvent(event: HomeEvent, props: BeaconProps = {}): void {
  if (typeof window === "undefined") return;
  const path = homeStepPath(event, props);
  if (!counted.has(path)) {
    counted.add(path);
    trackPageView(path);
  }
  const all: BeaconProps = { ...props, device: deviceOf(window.innerWidth) };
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
