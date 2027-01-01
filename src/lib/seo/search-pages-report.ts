/**
 * The publication eligibility report behind /admin/search-pages: which place
 * pages search engines may list, and why the others are held back. It only
 * counts and words the decisions the pages and the sitemap already use
 * (lib/seo/place-pages). Canada and the U.S. are reported apart.
 */
import type { RegionPage } from "@/lib/data/region-pages";
import type { TradeCityCombo } from "@/lib/data/trade-city";
import { MIN_INDEX_COMPANIES, MIN_INDEX_LISTINGS, type PlaceReason } from "@/lib/seo/place-pages";
import { regionCountry, type CountryCode } from "@/lib/visitor-geo";

/** Most rows one table shows. */
export const REPORT_ROWS = 500;

/** Each reason in plain words (admin screen, English only). */
export const REASON_TEXT: Record<PlaceReason, string> = {
  "own-tenders": `At least ${MIN_INDEX_LISTINGS} tenders or past contracts, and not just a copy of a smaller place's page`,
  "own-companies": `At least ${MIN_INDEX_COMPANIES} companies, in a list no other page for this trade has`,
  "same-tenders-as-smaller-place": "A smaller place inside it has the same tenders, and this page adds no company",
  "same-list-as-another-place": "Another place's page for this trade has the same companies and tenders",
  "companies-too-thin": `Fewer than ${MIN_INDEX_COMPANIES} companies whose own profile is in search, and fewer than ${MIN_INDEX_LISTINGS} tenders`,
  "province-companies-only": `A province or state with companies but fewer than ${MIN_INDEX_LISTINGS} tenders`,
  "too-little": `Fewer than ${MIN_INDEX_COMPANIES} companies in search and fewer than ${MIN_INDEX_LISTINGS} listings`,
};

export interface HeldBackPage {
  path: string;
  trade: string;
  place: string;
  why: string;
  companies: number;
  open: number;
  past: number;
  /** The page that carries the same content, for the two "same" reasons. */
  same: { path: string; place: string } | null;
}

export interface SearchPagesReport {
  tradePlaces: { total: number; inSearch: number; heldBack: HeldBackPage[] };
  /** Trade × place pages per reason, most first. */
  reasons: { reason: PlaceReason; text: string; indexable: boolean; pages: number }[];
  regions: { total: number; inSearch: number; heldBack: RegionPage[] };
}

/** Pure: the report for one country. */
export function searchPagesReport(
  combos: readonly TradeCityCombo[], regionPages: readonly RegionPage[], country: CountryCode,
): SearchPagesReport {
  const pages = combos.filter((c) => regionCountry(c.region) === country);
  const regions = regionPages.filter((p) => regionCountry(p.region) === country);
  const placeName = new Map(regionPages.map((p) => [p.region.slug, p.region.name]));
  const reasons = new Map<PlaceReason, { indexable: boolean; pages: number }>();
  for (const { index } of pages) {
    reasons.set(index.reason, { indexable: index.indexable, pages: (reasons.get(index.reason)?.pages ?? 0) + 1 });
  }
  const heldBack = pages.filter((c) => !c.index.indexable).map((c): HeldBackPage => ({
    path: `/trades/${c.category.slug}/${c.region.slug}`,
    trade: c.category.name,
    place: c.region.name,
    why: REASON_TEXT[c.index.reason],
    companies: c.vendorCount,
    open: c.open.length,
    past: c.past.length,
    same: c.index.sameAs
      ? { path: `/trades/${c.category.slug}/${c.index.sameAs}`, place: placeName.get(c.index.sameAs) ?? c.index.sameAs }
      : null,
  }));
  const regionsOut = regions.filter((p) => !p.index.indexable);
  return {
    tradePlaces: { total: pages.length, inSearch: pages.length - heldBack.length, heldBack },
    reasons: [...reasons].map(([reason, r]) => ({ reason, text: REASON_TEXT[reason], ...r })).sort((a, b) => b.pages - a.pages),
    regions: { total: regions.length, inSearch: regions.length - regionsOut.length, heldBack: regionsOut },
  };
}
