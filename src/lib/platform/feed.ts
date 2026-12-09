import { cookies } from "next/headers";
import { getSession, isDemoMode, type SessionContext } from "@/lib/access/access";
import { canSaveRfps, viewerOf } from "@/lib/access/free-actions";
import { loadSavedRfps } from "@/lib/d1/saved-page";
import type { SavedRfpItem } from "@/lib/d1/contracts";
import { listRfps } from "@/lib/data/rfps";
import { isOpenListing } from "@/lib/data/site-counters";
import { getCategories, getRegions, type CategoryOption, type RegionOption } from "@/lib/data/taxonomy";
import type { RfpListItem } from "@/lib/data/types";
import { regionCountry } from "@/lib/visitor-geo";
import { getVisitorMarket } from "@/lib/visitor-geo.server";
import { ALL_REGION, PREFS_COOKIE, parsePrefs, type PlatformPrefs } from "./prefs";

const COUNTRY_SLUGS = new Set(["canada", "usa", "us", "united-states"]);

export interface PlatformContext {
  session: SessionContext | null;
  country: "CA" | "US";
  prefs: PlatformPrefs | null;
  categories: CategoryOption[];
  /** Regions in the visitor's country only (country-first, never mixed). */
  regions: RegionOption[];
  /** Whether this account may save tenders, and the slugs it already saved. */
  canSave: boolean;
  saved: Set<string>;
  savedItems: SavedRfpItem[] | null;
}

/** Everything a platform page needs to know about who is looking. Never throws. */
export async function platformContext(): Promise<PlatformContext> {
  const [session, country, jar, categories, allRegions] = await Promise.all([
    getSession().catch(() => null),
    getVisitorMarket(),
    cookies(),
    getCategories().catch(() => [] as CategoryOption[]),
    getRegions().catch(() => [] as RegionOption[]),
  ]);
  const canSave = canSaveRfps(viewerOf(session));
  const savedItems = session && canSave && !isDemoMode()
    ? await loadSavedRfps(session.userId).catch(() => null)
    : [];
  return {
    session,
    country,
    prefs: parsePrefs(jar.get(PREFS_COOKIE)?.value),
    categories,
    // A whole-country row ("Canada") is dropped: "All of Canada" already covers it.
    regions: allRegions.filter((r) => regionCountry(r) === country && !COUNTRY_SLUGS.has(r.slug)),
    canSave,
    saved: new Set(savedItems?.map(s => s.slug)),
    savedItems,
  };
}

const byDeadline = (a: RfpListItem, b: RfpListItem) => (a.deadline ?? "9999").localeCompare(b.deadline ?? "9999");

/** Open tenders in one country (optionally one region), soonest closing first. Empty when the board can't be read. */
export async function openTenders(country: "CA" | "US", region?: string, q?: string): Promise<RfpListItem[]> {
  try {
    const rows = await listRfps({ country, ...(region && region !== ALL_REGION ? { region } : {}), ...(q ? { q } : {}) });
    return rows.filter(isOpenListing).sort(byDeadline);
  } catch {
    return [];
  }
}

/** Quebec (SEAO) notices are published in French: on English and Spanish pages they go after the rest. Nothing is hidden. */
export function frenchLast(rows: RfpListItem[], lang: string): RfpListItem[] {
  if (lang === "fr") return rows;
  const fr = (r: RfpListItem) => /-qca?-/.test(r.slug);
  return [...rows.filter((r) => !fr(r)), ...rows.filter(fr)];
}
