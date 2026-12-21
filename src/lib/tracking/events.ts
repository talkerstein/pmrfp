/**
 * First-party funnel events (site_events, migration 20261021000200). Pure
 * and client-safe: the beacon, the server helper and the admin report all
 * read the same lists.
 *
 * Most events are recorded on the server, where the thing happened (a
 * sign-up, a checkout, a post). A browser may only report the handful in
 * CLIENT_EVENTS, so nobody can fake a sign-up or a sale through /api/t.
 */

export const SITE_EVENTS = [
  // Sign-up funnel, in order. signup_viewed is the page opening (the browser
  // reports it); signup_started is the form being SUBMITTED; signup_completed
  // is the account existing; email_confirmed is the emailed link opened;
  // onboarding_step records how far the company form got. Before 2026-10-22
  // "signup_started" meant "the page opened" (migration 20261022000100
  // relabels those rows signup_viewed).
  "signup_viewed",
  "signup_step",
  "signup_started",
  "signup_completed",
  "email_confirmed",
  "onboarding_step",
  "onboarding_completed",
  "writer_started",
  "writer_draft_generated",
  "rfp_posted",
  "pricing_viewed",
  "upgrade_clicked",
  "checkout_started",
  "checkout_failed",
  "checkout_completed",
  "trial_started",
  "follow_buyer",
  "claim_started",
  "claim_verified",
  "respond_to_job",
  "quote_request_posted",
  // PMRFP for Towns, Part C.
  "sealed_opened",
  "award_published",
  // Trial-first conversion (migration 20261025000100). The three clicks and
  // views are reported by the browser; trial_started stays server-side.
  "trial_cta_clicked",
  "trial_banner_upgrade_clicked",
  "missed_bids_card_viewed",
] as const;
export type SiteEvent = (typeof SITE_EVENTS)[number];

/** What the browser beacon may report. Everything else comes from the server. */
export const CLIENT_EVENTS = [
  "signup_viewed",
  "signup_step",
  "pricing_viewed",
  "upgrade_clicked",
  "writer_started",
  "trial_cta_clicked",
  "trial_banner_upgrade_clicked",
  "missed_bids_card_viewed",
] as const;
export type ClientEvent = (typeof CLIENT_EVENTS)[number];

/**
 * Condo board pilot events (docs/condo-boards/EVENTS.md). Kept out of
 * SITE_EVENTS on purpose: the live site_events CHECK refuses them until Dev
 * runs deploy/vps/condo-board-events.sql, and one refused row fails the whole
 * tracking batch (page views included). They are written only while
 * PMRFP_BOARD_EVENTS is on (lib/condo-board/config).
 */
export const BOARD_EVENTS = [
  "board_start",
  "check_complete",
  "board_qualified",
  "report_used",
  "manager_handoff",
  "quote_request_live",
  "quote_received",
  "two_quotes_received",
  "renewal_saved",
] as const;
export type BoardEvent = (typeof BOARD_EVENTS)[number];

/** The board events a browser may report. The rest need a server-side fact. */
export const BOARD_CLIENT_EVENTS = ["board_start", "check_complete", "report_used"] as const;
export type BoardClientEvent = (typeof BOARD_CLIENT_EVENTS)[number];

/**
 * Home v2 events (docs/creative/pmrfp-cinematic/LAUNCH-READINESS.md). Same
 * rule as the board events: written only while PMRFP_HOME_EVENTS is on
 * (lib/home-v2/config), after Dev has run deploy/vps/home-v2-events.sql.
 * Clicks and picks on the page, plus the Trade Pro offer coming on screen.
 * Its button is the existing upgrade_clicked (where: "home_monthly" or "home_annual"); sign-ups, posted
 * jobs, checkout starts and payments are the existing server-side events.
 */
export const HOME_EVENTS = ["home_search", "home_mode_selected", "home_card_clicked", "home_cta_clicked", "home_role_selected", "home_pro_viewed"] as const;
export type HomeEvent = (typeof HOME_EVENTS)[number];

export function isHomeEvent(v: unknown): v is HomeEvent {
  return typeof v === "string" && (HOME_EVENTS as readonly string[]).includes(v);
}

export function isBoardEvent(v: unknown): v is BoardEvent {
  return typeof v === "string" && (BOARD_EVENTS as readonly string[]).includes(v);
}

export function isBoardClientEvent(v: unknown): v is BoardClientEvent {
  return typeof v === "string" && (BOARD_CLIENT_EVENTS as readonly string[]).includes(v);
}

export function isSiteEvent(v: unknown): v is SiteEvent {
  return typeof v === "string" && (SITE_EVENTS as readonly string[]).includes(v);
}

export function isClientEvent(v: unknown): v is ClientEvent {
  return typeof v === "string" && (CLIENT_EVENTS as readonly string[]).includes(v);
}

export type PropValue = string | number | boolean | null;
export type Props = Record<string, PropValue>;

export const MAX_PROPS = 8;
export const MAX_PROP_LEN = 80;
const KEY = /^[a-z][a-z0-9_]{0,30}$/i;
const EMAIL = /[^\s/@]+@[^\s/@]+/;

/**
 * Small, flat, safe properties: at most 8 keys, short strings (anything that
 * looks like an email address is dropped), finite numbers, booleans.
 */
export function sanitizeProps(raw: unknown): Props {
  const out: Props = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (Object.keys(out).length >= MAX_PROPS) break;
    if (!KEY.test(k)) continue;
    if (typeof v === "string") {
      const s = v.trim().replace(/\p{Cc}|[<>]/gu, "").slice(0, MAX_PROP_LEN);
      if (s && !EMAIL.test(s) && !s.includes("%40")) out[k] = s;
    } else if (typeof v === "number") {
      if (Number.isFinite(v)) out[k] = Math.round(v * 100) / 100;
    } else if (typeof v === "boolean" || v === null) {
      out[k] = v;
    }
  }
  return out;
}

/** "CA" and "US" stay apart; everything else (and unknown) is "other". */
export type Market = "CA" | "US" | "other";
export const MARKETS: readonly Market[] = ["CA", "US", "other"];

export function marketOf(country: string | null | undefined): Market {
  const c = String(country ?? "").toUpperCase();
  return c === "CA" ? "CA" : c === "US" ? "US" : "other";
}

/** A two-letter country code from a header, or null. */
export function countryCode(raw: string | null | undefined): string | null {
  const c = String(raw ?? "").trim().toUpperCase();
  return /^[A-Z]{2}$/.test(c) ? c : null;
}

/** The page language from a path: /fr/… and /es/…, English otherwise. */
export function langOfPath(path: string | null | undefined): "en" | "fr" | "es" {
  const first = String(path ?? "").split("/")[1];
  return first === "fr" || first === "es" ? first : "en";
}
