import type { UserRole } from "@/types/db";

/**
 * The platform shows one of three sides first, by what the visitor does:
 * finds work (trades, suppliers, builders), hires (property managers, public
 * buyers) or follows the market (real estate).
 */
export type RoleKind = "work" | "hire" | "intel";

export function roleKind(role: UserRole | null | undefined): RoleKind {
  if (role === "property_manager" || role === "public_buyer") return "hire";
  if (role === "real_estate_agent") return "intel";
  return "work";
}

export type NavIcon =
  | "compass" | "search" | "mark" | "cup" | "users" | "bag" | "chat" | "grid" | "bldg" | "plus" | "doc" | "chart"
  | "home" | "feed" | "bell" | "target" | "card" | "gear" | "pen" | "clock" | "shield" | "out";

export type NavKey =
  | "discover" | "findWork" | "saved" | "winners" | "directory" | "jobs" | "forum" | "tools" | "company"
  | "postJob" | "findContractors" | "myJobs" | "savedVendors" | "vendorTools"
  | "openTenders" | "companies" | "reports" | "savedSearches";

export interface NavItem {
  key: NavKey;
  href: string;
  icon: NavIcon;
}

export const PLATFORM_HOME = "/";

const item = (key: NavKey, href: string, icon: NavIcon): NavItem => ({ key, href, icon });

/**
 * Side menu per side, in the design's order. A link points at the public page
 * Google can index wherever one exists (it wears the same shell); a /platform/*
 * page is noindex, so it is linked only when it has no public twin (saved,
 * tools, post a job, the previews).
 */
export const PLATFORM_NAV: Record<RoleKind, NavItem[]> = {
  work: [
    item("discover", PLATFORM_HOME, "compass"),
    item("findWork", "/rfps", "search"),
    item("saved", "/platform/saved", "mark"),
    item("winners", "/contract-winners", "cup"),
    item("directory", "/directory", "users"),
    item("jobs", "/jobs", "bag"),
    item("forum", "/forum", "chat"),
    item("tools", "/platform/tools", "grid"),
    item("company", "/dashboard/company", "bldg"),
  ],
  hire: [
    item("discover", PLATFORM_HOME, "compass"),
    item("postJob", "/platform/post-job", "plus"),
    item("findContractors", "/directory", "users"),
    item("myJobs", "/platform/compare", "bag"),
    item("savedVendors", "/pm-dashboard/saved-vendors", "mark"),
    item("vendorTools", "/platform/tools", "grid"),
    item("forum", "/forum", "chat"),
    item("company", "/dashboard/company", "bldg"),
  ],
  intel: [
    item("discover", PLATFORM_HOME, "compass"),
    item("winners", "/contract-winners", "cup"),
    item("openTenders", "/rfps", "doc"),
    item("companies", "/directory", "users"),
    item("reports", "/reports/contract-winners", "chart"),
    item("savedSearches", "/dashboard/following", "mark"),
    item("forum", "/forum", "chat"),
  ],
};

/** Phone tab bar: the same five for everyone (design: Find work, Trades, Post, Saved, Forum). */
export const PLATFORM_TABS: NavItem[] = [
  item("findWork", "/rfps", "search"),
  item("directory", "/directory", "users"),
  item("postJob", "/platform/post-job", "plus"),
  item("saved", "/platform/saved", "mark"),
  item("forum", "/forum", "chat"),
];

/** Stroke paths (24 x 24) for the menu icons, from the design. */
export const NAV_ICON_PATH: Record<NavIcon, string> = {
  compass: "M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18zM15.5 8.5l-2 5-5 2 2-5 5-2z",
  search: "M11 4a7 7 0 1 0 0 14a7 7 0 0 0 0-14zM16 16l4 4",
  mark: "M6 4h12v17l-6-4-6 4V4z",
  cup: "M8 4h8v5a4 4 0 0 1-8 0V4zM8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8 20h8",
  users: "M9 11a3.5 3.5 0 1 0 0-7a3.5 3.5 0 0 0 0 7zM3 20a6 6 0 0 1 12 0M16 5a3.5 3.5 0 0 1 0 6M17 14a6 6 0 0 1 4 6",
  bag: "M4 8h16v11H4V8zM9 8V5h6v3M4 13h16",
  chat: "M4 5h16v11H9l-5 4V5z",
  grid: "M4 4h7v7H4V4zM13 4h7v7h-7V4zM4 13h7v7H4v-7zM13 13h7v7h-7v-7z",
  bldg: "M5 21V4h9v17M14 9h5v12M3 21h18M8 8h3M8 12h3M8 16h3",
  plus: "M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18zM12 8v8M8 12h8",
  doc: "M6 3h9l4 4v14H6V3zM14 3v5h5M9 13h7M9 17h7",
  chart: "M4 20V4M4 20h16M8 16v-4M12 16V8M16 16v-6",
  // Dashboard menu icons.
  home: "M4 11l8-7 8 7M6 9.5V20h12V9.5M10 20v-5h4v5",
  feed: "M5 5a14 14 0 0 1 14 14M5 11a8 8 0 0 1 8 8M6 19h.01",
  bell: "M6 16V11a6 6 0 0 1 12 0v5l2 2H4l2-2zM10 20a2 2 0 0 0 4 0",
  target: "M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18zM12 7a5 5 0 1 0 0 10a5 5 0 0 0 0-10zM12 11v2",
  card: "M3 6h18v12H3V6zM3 10h18M7 15h4",
  gear: "M12 9a3 3 0 1 0 0 6a3 3 0 0 0 0-6zM12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1",
  pen: "M4 20l4-1 11-11-3-3L5 16l-1 4zM14 6l3 3",
  clock: "M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18zM12 7v5l3 2",
  shield: "M12 3l8 3v6c0 4.5-3.4 8-8 9c-4.6-1-8-4.5-8-9V6l8-3zM9 12l2 2 4-4",
  out: "M14 4h5v16h-5M10 8l-4 4 4 4M6 12h10",
};

/** Dashboard menu icon by href (TRADE_NAV, PM_NAV, PUBLIC_BUYER_NAV in lib/site.ts). Admin pages have none. */
export const DASH_ICONS: Record<string, NavIcon> = {
  "/dashboard": "home",
  "/dashboard/company": "bldg",
  "/dashboard/rfps": "feed",
  "/dashboard/saved-rfps": "mark",
  "/dashboard/following": "bell",
  "/dashboard/interests": "target",
  "/dashboard/projects": "grid",
  "/jobs/manage": "bag",
  "/dashboard/listings": "users",
  "/dashboard/billing": "card",
  "/dashboard/settings": "gear",
  "/pm-dashboard": "home",
  "/pm-dashboard/rfps": "doc",
  "/pm-dashboard/bid-comparisons": "chart",
  "/pm-dashboard/rfps/new": "plus",
  "/rfp-writer": "pen",
  "/pm-dashboard/saved-vendors": "mark",
  "/pm-dashboard/roster": "clock",
  "/pm-dashboard/vendor-insurance": "shield",
  "/pm-dashboard/contracts": "doc",
  "/pm-dashboard/properties": "bldg",
  "/buyer-dashboard": "home",
  "/buyer-dashboard/jobs": "doc",
  "/buyer-dashboard/edit": "pen",
  "/admin": "home",
};

/** Section homes: lit only on their own page, not on every page under them. */
export const SECTION_ROOTS = new Set(["/", "/dashboard", "/pm-dashboard", "/buyer-dashboard", "/admin", "/platform"]);

/**
 * The rest of the platform, shown under the role menu for everyone so the
 * site reads as one product. `soon` items are sample-data previews.
 */
export type MoreGroup = "market" | "business" | "soon";
export type MoreKey = "buyers" | "projects" | "passport" | "shouldBid" | "advertise" | "feed" | "automations" | "ads";

export interface MoreItem {
  key: MoreKey;
  href: string;
  icon: NavIcon;
}

const more = (key: MoreKey, href: string, icon: NavIcon): MoreItem => ({ key, href, icon });

export const PLATFORM_MORE: { group: MoreGroup; items: MoreItem[] }[] = [
  // The feed is real data since Dec 8, 2026 (lib/platform/live-feed), so it sits with the market, not the previews.
  { group: "market", items: [more("feed", "/platform/feed", "chat"), more("buyers", "/buyers", "bldg"), more("projects", "/major-projects", "chart")] },
  { group: "business", items: [more("passport", "/platform/passport", "doc"), more("shouldBid", "/platform/should-bid", "compass"), more("advertise", "/advertise", "cup")] },
  // No "Coming soon" group: the sample-data previews (/platform/automations, /platform/ads) stay
  // reachable by URL but are not in the menu (Rishon, Dec 8, 2026: nothing made-up in public).
];

/** Pages that need an account. A signed-out visitor sees them locked, and the link goes to sign-up. */
export const MEMBER_ONLY = new Set([
  "/platform/saved",
  "/platform/compare",
  "/platform/passport",
  "/dashboard/company",
  "/dashboard/following",
  "/pm-dashboard/saved-vendors",
]);

export const SIGN_UP = "/sign-up";

/** How many rows of a list a signed-out visitor sees before the sign-up wall. */
export const VISITOR_ROWS = 5;

/** Rows shown, and rows held back, for this viewer. Members get the page's own limit. */
export function visitorCut(total: number, memberLimit: number, signedIn: boolean): { shown: number; held: number } {
  const shown = Math.min(total, signedIn ? memberLimit : VISITOR_ROWS);
  return { shown, held: signedIn ? 0 : total - shown };
}
