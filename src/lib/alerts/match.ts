/**
 * Which tenders match a company: the ONE rule, used in two places.
 *  - The daily alert email (digest.ts buildDigests, cron/rfp-alerts).
 *  - The trade dashboard: the "Tenders that match you" count, the top
 *    matches and the feed's default view (match-server.ts).
 * So the dashboard never counts a tender the email would not send, and the
 * other way round. Pure and client-safe (test/unit/tender-match.test.ts).
 *
 * A tender matches a company when it is filed under one of the company's
 * trades, is in a country the company works in, and is in a region the
 * company serves (a region covers everything under it: Ontario covers
 * Toronto), is filed for the whole country, or has no region at all.
 */
import { servedRegionIds, type RegionNode } from "@/lib/data/region-tree";
import { isPastContract } from "@/lib/data/fomo";
import type { CountryCode } from "@/lib/visitor-geo";
import { orgCountries } from "./country";

export interface MatchProfile {
  /** Trade (category) ids the company works in. */
  categories: ReadonlySet<string>;
  /** The regions it serves, every region under them, and the national regions (region-tree servedRegionIds). */
  regions: ReadonlySet<string>;
  /** The countries it works in (country.ts orgCountries). */
  countries: ReadonlySet<CountryCode>;
}

export interface MatchTender {
  categoryIds: readonly string[];
  regionId: string | null;
  /** The listing's country (country.ts listingCountry). Missing means Canada. */
  country?: CountryCode;
}

/** THE match rule. */
export function tenderMatches(t: MatchTender, p: MatchProfile): boolean {
  return (
    t.categoryIds.some((c) => p.categories.has(c)) &&
    p.countries.has(t.country ?? "CA") &&
    (!t.regionId || p.regions.has(t.regionId))
  );
}

/**
 * A company's profile from the trades and regions it saved, built the way
 * the alert cron builds it: the regions it picked plus everything under
 * them and the national regions, and the countries of the regions it picked
 * (Canada when it picked none).
 */
export function matchProfile(
  categoryIds: Iterable<string>,
  ownRegionIds: Iterable<string>,
  tree: RegionNode[],
  countryByRegion: ReadonlyMap<string, CountryCode>,
): MatchProfile {
  const own = [...ownRegionIds];
  return {
    categories: new Set(categoryIds),
    regions: servedRegionIds(own, tree),
    countries: orgCountries({}, own, countryByRegion),
  };
}

export interface OpenTender extends MatchTender {
  slug: string;
  deadline: string | null;
  sourceType: string | null;
}

/**
 * Open right now: it closes today or later, or has no closing date (the
 * email's date check), and it is not an award notice (the board's
 * isOpenListing). `today` is YYYY-MM-DD.
 */
export function isOpenTender(t: Pick<OpenTender, "slug" | "deadline" | "sourceType">, today: string): boolean {
  return (!t.deadline || t.deadline.slice(0, 10) >= today) && !isPastContract(t);
}

export interface CompanyScope {
  /** One country only: Canada and the U.S. are never mixed on one screen. */
  country: CountryCode;
  /**
   * YYYY-MM-DD. The email passes its UTC date. The dashboard passes the
   * earliest day on the continent and then drops what has closed where the job
   * is (match-server.ts).
   */
  today: string;
  /** The regions the company picked itself (not expanded). */
  ownRegionIds: ReadonlySet<string>;
  /** region id → parent id, to tell which of its regions covers a tender. */
  parentOf: ReadonlyMap<string, string | null>;
}

export interface CompanyMatch<T> {
  tender: T;
  /** The company's trades the tender is filed under (ids, the tender's order). */
  tradeIds: string[];
  /** The company's own region that covers the tender; null when the tender has no region. */
  regionId: string | null;
}

/**
 * The open tenders in one country that match a company, with why each one
 * matched, closing soonest first (no closing date last).
 */
export function companyMatches<T extends OpenTender>(
  tenders: readonly T[],
  profile: MatchProfile,
  scope: CompanyScope,
): CompanyMatch<T>[] {
  const out: CompanyMatch<T>[] = [];
  for (const t of tenders) {
    if ((t.country ?? "CA") !== scope.country) continue;
    if (!isOpenTender(t, scope.today) || !tenderMatches(t, profile)) continue;
    out.push({
      tender: t,
      tradeIds: [...new Set(t.categoryIds.filter((c) => profile.categories.has(c)))],
      regionId: coveringRegion(t.regionId, scope),
    });
  }
  return out.sort((a, b) => {
    const da = a.tender.deadline;
    const db = b.tender.deadline;
    if (!da !== !db) return da ? -1 : 1;
    return (da ?? "").localeCompare(db ?? "") || a.tender.slug.localeCompare(b.tender.slug);
  });
}

/** The tender's own region or the nearest one above it that the company picked. */
function coveringRegion(regionId: string | null, scope: CompanyScope): string | null {
  if (!regionId) return null;
  const seen = new Set<string>();
  for (let id: string | null | undefined = regionId; id && !seen.has(id); id = scope.parentOf.get(id)) {
    if (scope.ownRegionIds.has(id)) return id;
    seen.add(id);
  }
  return regionId;
}
