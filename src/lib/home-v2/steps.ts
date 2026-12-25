/**
 * What gets used on the new home. Pure and client-safe.
 *
 * Same method as the homeowner quote check (lib/home-quotes/steps): the live
 * site_events table refuses event names it doesn't know, so each tap is
 * counted as a page view under /home-v2/<action>/<detail>. site_page_views
 * takes any path, so this needs no database change and no server setting. The
 * cost: these are taps per day, not distinct people. Each one is sent at most
 * once per page load, which keeps the two close.
 *
 * Only our own names for the button, card or mode are sent. Never what
 * someone typed. The site report leaves these paths out of its page views.
 */

export const HOME_PATH = "/home-v2";
/**
 * The new home shown at `/`. That address also serves the members' feed, so its
 * page views can't say which one was seen; this can.
 */
export const HOME_OPENED = `${HOME_PATH}/opened`;

/** GA4 name (after cookie consent) → our path segment and what the admin table calls it. */
const ACTIONS = {
  home_search: { step: "search", label: "Ran a search" },
  home_mode_selected: { step: "mode", label: "Switched the search" },
  home_card_clicked: { step: "card", label: "Opened a card" },
  home_cta_clicked: { step: "button", label: "Tapped a button" },
  home_role_selected: { step: "role", label: "Picked who they are" },
  home_pro_viewed: { step: "pro-seen", label: "Saw the Trade Pro offer" },
} as const;

export type HomeEvent = keyof typeof ACTIONS;
export const HOME_EVENTS = Object.keys(ACTIONS) as HomeEvent[];

export function isHomeEvent(v: unknown): v is HomeEvent {
  return typeof v === "string" && Object.hasOwn(ACTIONS, v);
}

/** The props that say which one was tapped, in the order they read best. */
const DETAIL = ["mode", "place", "kind", "role"] as const;
const MAX_DETAIL = 60;

export function homeStepPath(event: HomeEvent, props: Record<string, unknown> = {}): string {
  const detail = DETAIL.map((k) => props[k])
    .filter((v): v is string => typeof v === "string" && v !== "")
    .join("-")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, MAX_DETAIL);
  return `${HOME_PATH}/${ACTIONS[event].step}${detail ? `/${detail}` : ""}`;
}

export interface HomeUsageRow {
  key: string;
  label: string;
  detail: string;
  taps: number;
}

const OPENED = new Set([HOME_OPENED, HOME_PATH, `/fr${HOME_PATH}`, `/es${HOME_PATH}`]);
const MAX_ROWS = 60;

/** Stored page-view rows → the page itself, then each action in order, most tapped first. Other paths are ignored. */
export function shapeHomeUsage(rows: readonly { path: string; views: number }[]): HomeUsageRow[] {
  const order = Object.values(ACTIONS);
  const total = new Map<string, { group: number; row: HomeUsageRow }>();
  let opened = 0;
  for (const r of rows) {
    const n = Number(r.views);
    if (!Number.isFinite(n) || n <= 0) continue;
    if (OPENED.has(r.path)) {
      opened += n;
      continue;
    }
    if (!r.path.startsWith(`${HOME_PATH}/`)) continue;
    const [step, detail = "", ...rest] = r.path.slice(HOME_PATH.length + 1).split("/");
    const group = order.findIndex((a) => a.step === step);
    if (group < 0 || rest.length) continue;
    const at = total.get(r.path);
    if (at) at.row.taps += n;
    else total.set(r.path, { group, row: { key: r.path, label: order[group].label, detail: detail.replaceAll("-", " "), taps: n } });
  }
  const taps = [...total.values()].sort((a, b) => a.group - b.group || b.row.taps - a.row.taps || a.row.key.localeCompare(b.row.key));
  return [{ key: HOME_PATH, label: "Opened the page", detail: "", taps: opened }, ...taps.slice(0, MAX_ROWS).map((t) => t.row)];
}
