import { cache } from "react";
import { d1TaxonomyEnabled } from "@/lib/d1/taxonomy-backend";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { listVendors } from "@/lib/data/directory";
import { getRegions, getTaxonomyRows, type RegionOption } from "@/lib/data/taxonomy";
import { listAllRfpsCached, thinCompanySlugs } from "@/lib/data/trade-city";
import type { RfpListItem, VendorListItem } from "@/lib/data/types";
import { buildRegionIndex, listingRegionSlugs, type RollupRegion } from "@/lib/regions/rollup";
import { decideRegion, type IndexDecision } from "@/lib/seo/place-pages";

/**
 * What each /regions/<place> page holds, and whether search engines may list
 * it. The page's robots tag, the sitemap and the admin report all read this,
 * so they can't disagree (the sitemap listed /regions/nunavut, a page that
 * said noindex, because it counted a supplier the page doesn't show).
 */
export interface RegionPage {
  region: RegionOption;
  /** Trade companies serving it whose own profile is in search. */
  companies: number;
  /** Everything the page lists there, open and past, its child places included. */
  listings: number;
  index: IndexDecision;
}

/** The trade companies a region page shows, in directory order. Suppliers have their own pages. */
export function companiesInRegion<T extends Pick<VendorListItem, "regions">>(companies: readonly T[], region: Pick<RegionOption, "name">): T[] {
  return companies.filter((c) => c.regions.includes(region.name));
}

/** Pure: one decision per region, from one pass over the board. */
export function buildRegionPages(input: {
  regions: readonly RegionOption[];
  /** Every region row, for the rollup (a Toronto tender is also a GTA and an Ontario one). */
  rows: readonly RollupRegion[];
  /** Trade companies only, never suppliers. */
  companies: readonly Pick<VendorListItem, "slug" | "regions">[];
  rfps: readonly RfpListItem[];
  /** Companies whose own profile is kept out of search. */
  thinCompanies: ReadonlySet<string>;
}): RegionPage[] {
  const idx = buildRegionIndex(input.rows);
  const listings = new Map<string, number>();
  // Most listings share a few hundred places, so each place is looked up once.
  const places = new Map<string, ReadonlySet<string>>();
  for (const r of input.rfps) {
    const key = [r.regionName, r.city, r.province].map((s) => s ?? "").join("|");
    let slugs = places.get(key);
    if (!slugs) places.set(key, (slugs = listingRegionSlugs(r, idx)));
    for (const slug of slugs) listings.set(slug, (listings.get(slug) ?? 0) + 1);
  }
  const solid = input.companies.filter((c) => !input.thinCompanies.has(c.slug));
  return input.regions.map((region) => {
    const count = { companies: companiesInRegion(solid, region).length, listings: listings.get(region.slug) ?? 0 };
    return { region, ...count, index: decideRegion(count) };
  });
}

/** Every region row for the rollup (sample regions, without parents, when there is no database). */
export async function regionRows(): Promise<RollupRegion[]> {
  if (!isSupabaseConfigured() && !d1TaxonomyEnabled()) {
    return (await getRegions()).map((r) => ({ ...r, id: r.slug, parent_id: null }));
  }
  return getTaxonomyRows("regions");
}

/** Every listed trade company, once per request. */
export const listTradeCompaniesCached = cache(() => listVendors());

/** Every region page's decision, once per request. */
export const listRegionPages = cache(async (): Promise<RegionPage[]> => {
  const [regions, rows, companies, rfps, thinCompanies] = await Promise.all([
    getRegions(),
    regionRows(),
    listTradeCompaniesCached(),
    listAllRfpsCached(),
    thinCompanySlugs(),
  ]);
  return buildRegionPages({ regions, rows, companies, rfps, thinCompanies });
});
