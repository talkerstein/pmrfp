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

export type NavIcon = "compass" | "search" | "mark" | "cup" | "users" | "bag" | "chat" | "grid" | "bldg" | "plus" | "doc" | "chart";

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

/** Side menu per side, in the design's order. Links point at the redesigned page where one exists, otherwise at the live page. */
export const PLATFORM_NAV: Record<RoleKind, NavItem[]> = {
  work: [
    item("discover", PLATFORM_HOME, "compass"),
    item("findWork", "/platform/search", "search"),
    item("saved", "/platform/saved", "mark"),
    item("winners", "/platform/winners", "cup"),
    item("directory", "/platform/directory", "users"),
    item("jobs", "/platform/jobs", "bag"),
    item("forum", "/platform/forum", "chat"),
    item("tools", "/platform/tools", "grid"),
    item("company", "/dashboard/company", "bldg"),
  ],
  hire: [
    item("discover", PLATFORM_HOME, "compass"),
    item("postJob", "/platform/post-job", "plus"),
    item("findContractors", "/platform/directory", "users"),
    item("myJobs", "/platform/compare", "bag"),
    item("savedVendors", "/pm-dashboard/saved-vendors", "mark"),
    item("vendorTools", "/platform/tools", "grid"),
    item("forum", "/platform/forum", "chat"),
    item("company", "/dashboard/company", "bldg"),
  ],
  intel: [
    item("discover", PLATFORM_HOME, "compass"),
    item("winners", "/platform/winners", "cup"),
    item("openTenders", "/platform/search", "doc"),
    item("companies", "/platform/directory", "users"),
    item("reports", "/reports/contract-winners", "chart"),
    item("savedSearches", "/dashboard/following", "mark"),
    item("forum", "/platform/forum", "chat"),
  ],
};

/** Phone tab bar: the same five for everyone (design: Find work, Trades, Post, Saved, Forum). */
export const PLATFORM_TABS: NavItem[] = [
  item("findWork", "/platform/search", "search"),
  item("directory", "/platform/directory", "users"),
  item("postJob", "/platform/post-job", "plus"),
  item("saved", "/platform/saved", "mark"),
  item("forum", "/platform/forum", "chat"),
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
};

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
  { group: "market", items: [more("buyers", "/platform/buyers", "bldg"), more("projects", "/platform/projects", "chart")] },
  { group: "business", items: [more("passport", "/platform/passport", "doc"), more("shouldBid", "/platform/should-bid", "compass"), more("advertise", "/platform/advertise", "cup")] },
  { group: "soon", items: [more("feed", "/platform/feed", "chat"), more("automations", "/platform/automations", "grid"), more("ads", "/platform/ads", "chart")] },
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
