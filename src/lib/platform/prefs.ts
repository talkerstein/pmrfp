import type { RfpListItem } from "@/lib/data/types";
import type { RoleKind } from "./nav";

/**
 * What a visitor told the platform about their business, before any account:
 * a role, the trades (or topics) they picked and one region. Kept in a small
 * first-party cookie so the home feed can be matched on the server. Nothing
 * personal is stored: only a role id and taxonomy slugs.
 */
export const PREFS_COOKIE = "pmrfp_pf";
export const ALL_REGION = "all";
export const MAX_PICKS = 12;

export const ROLE_IDS = ["contractor", "pm", "realestate", "supplier", "builder", "exploring"] as const;
export type RoleId = (typeof ROLE_IDS)[number];

export const ROLE_KIND: Record<RoleId, RoleKind> = {
  contractor: "work",
  pm: "hire",
  realestate: "intel",
  supplier: "work",
  builder: "work",
  exploring: "work",
};

/** The existing sign-up page, opened for the right audience. */
export const ROLE_SIGNUP: Record<RoleId, string> = {
  contractor: "/sign-up?role=trade",
  pm: "/sign-up?role=property_manager",
  realestate: "/sign-up?role=real_estate_agent",
  supplier: "/sign-up?role=supplier",
  builder: "/sign-up?role=general_contractor",
  exploring: "/sign-up",
};

/** What a real-estate visitor can follow (not trades). */
export const INTEL_TOPICS = ["awards", "tenders", "contractors", "report"] as const;

/** Stroke paths (24 x 24) for the role cards, from the design. */
export const ROLE_ICON: Record<RoleId, string> = {
  contractor: "M3 17h18M5 17v-2a7 7 0 0 1 14 0v2M10 8V5h4v3",
  pm: "M4 21V5l8-2v18M12 9h8v12M3 21h18M8 8h.01M8 12h.01M8 16h.01M16 13h.01M16 17h.01",
  realestate: "M3 11l9-7 9 7M5 10v10h14V10M9 20v-5h6v5",
  supplier: "M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3zM4 7.5l8 4.5 8-4.5M12 12v9",
  builder: "M13 3l6 6-2.5 2.5-6-6L13 3zM11.5 8.5L4 16l4 4 7.5-7.5",
  exploring: "M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18zM15.5 8.5l-2 5-5 2 2-5 5-2z",
};

export interface PlatformPrefs {
  role: RoleId;
  /** Trade category slugs (or INTEL_TOPICS for real estate). */
  picks: string[];
  /** A region slug, ALL_REGION for the whole country, or "" when not chosen yet. */
  region: string;
}

const SLUG = /^[a-z0-9][a-z0-9-]{0,63}$/;
const isRole = (v: unknown): v is RoleId => typeof v === "string" && (ROLE_IDS as readonly string[]).includes(v);

/** Cookie value -> prefs. Anything malformed is treated as "never asked". */
export function parsePrefs(raw: string | null | undefined): PlatformPrefs | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(decodeURIComponent(raw)) as { r?: unknown; p?: unknown; g?: unknown };
    if (!isRole(v.r)) return null;
    const picks = Array.isArray(v.p) ? [...new Set(v.p.filter((s): s is string => typeof s === "string" && SLUG.test(s)))].slice(0, MAX_PICKS) : [];
    const region = typeof v.g === "string" && SLUG.test(v.g) ? v.g : "";
    return { role: v.r, picks, region };
  } catch {
    return null;
  }
}

export function serializePrefs(p: PlatformPrefs): string {
  return encodeURIComponent(JSON.stringify({ r: p.role, p: p.picks.slice(0, MAX_PICKS), g: p.region }));
}

/** A feed is matched only once there is a real role, at least one pick and a region. */
export function isPersonalized(p: PlatformPrefs | null): p is PlatformPrefs {
  return !!p && p.role !== "exploring" && p.picks.length > 0 && p.region !== "";
}

/**
 * Open tenders split into "matches your trades and area" and "also open in
 * your country". `inRegion` is the open list already narrowed to the region
 * (or the whole country). Never pads: no match means an empty list.
 */
export function splitMatches(openInCountry: RfpListItem[], inRegion: RfpListItem[], pickNames: ReadonlySet<string>): { matches: RfpListItem[]; others: RfpListItem[] } {
  const matches = inRegion.filter((r) => r.categories.some((c) => pickNames.has(c)));
  const taken = new Set(matches.map((r) => r.slug));
  return { matches, others: openInCountry.filter((r) => !taken.has(r.slug)) };
}

/** The feed role for a signed-in account, so a member is never asked what they are. */
export function roleFromAccount(role: string | null | undefined): RoleId {
  if (role === "trade") return "contractor";
  if (role === "property_manager" || role === "public_buyer") return "pm";
  if (role === "real_estate_agent") return "realestate";
  if (role === "supplier") return "supplier";
  return "exploring";
}
