/**
 * What a trade × place page (/trades/[category]/[city]) may say about its past
 * contracts and its sources. Pure: the page passes in rows it already has.
 *
 * The median follows the same rule as /benchmarks (lib/data/price-benchmarks),
 * so the same awards can't show two different medians on two pages.
 */
import { isPastContract, parseAward } from "@/lib/data/fomo";
import {
  MIN_USABLE_AMOUNT,
  benchmarkAwards,
  canonicalProvince,
  computeBenchmark,
  priceStats,
  provinceCountry,
  type PriceStats,
} from "@/lib/data/price-benchmarks";
import type { RegionOption } from "@/lib/data/taxonomy";
import type { RfpListItem } from "@/lib/data/types";
import { allReadSince, type FeedDates } from "@/lib/feeds/freshness";
import { feedsCovering } from "@/lib/feeds/tender-feeds";
import { PUBLIC_TENDER_SOURCES, publicTenderSource } from "@/lib/tenders/sources";
import { regionCountry, type CountryCode } from "@/lib/visitor-geo";

type AwardRow = Pick<RfpListItem, "summary" | "deadline">;

/** First and last award day (YYYY-MM-DD) among some rows; null when none is dated. */
export interface AwardDates {
  from: string;
  to: string;
}

export interface AwardFacts {
  total: number;
  /** Awards whose notice gives a value. */
  valued: number;
  dates: AwardDates | null;
  /** Null below MIN_RANGE_AWARDS awards of at least MIN_USABLE_AMOUNT. */
  stats: PriceStats | null;
  /** Award dates of the rows behind `stats`. */
  statsDates: AwardDates | null;
}

function awardDates(rows: readonly AwardRow[]): AwardDates | null {
  const days = rows.map((r) => r.deadline?.slice(0, 10) ?? "").filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
  return days.length ? { from: days[0], to: days[days.length - 1] } : null;
}

export function awardFacts(past: readonly AwardRow[]): AwardFacts {
  const priced = past.map((row) => ({ row, amount: parseAward(row.summary).amount ?? 0 })).filter((p) => p.amount > 0);
  const usable = priced.filter((p) => p.amount >= MIN_USABLE_AMOUNT);
  const stats = priceStats(usable.map((p) => p.amount));
  return {
    total: past.length,
    valued: priced.length,
    dates: awardDates(past),
    stats,
    statsDates: stats ? awardDates(usable.map((p) => p.row)) : null,
  };
}

/** The country a region is in, and its province or state (the region itself when it is one). */
export function placeOf(region: RegionOption): { country: CountryCode; province: string | null } {
  const country = regionCountry(region);
  // The regions table leaves `province` empty on the U.S. states themselves.
  const province = canonicalProvince(region.province) ?? canonicalProvince(region.name);
  return { country, province: province && provinceCountry(province) === country ? province : null };
}

/** What a source gives this page, and the day it was last read (null = unknown, say nothing). */
export interface SourceRead {
  what: "open" | "past" | "both";
  on: string | null;
}

/**
 * The public sources PMRFP reads that can carry work in a place, one entry per
 * portal. Open tenders and past contracts of one portal can come from two
 * files read on different days, so they keep their own date unless it is the
 * same. Closed-tender archives are left out: this page never shows them.
 */
export function sourcesRead(
  place: { country: CountryCode; province: string | null },
  dates: FeedDates | null,
): { portal: string; reads: SourceRead[] }[] {
  const sources = PUBLIC_TENDER_SOURCES.filter((s) => !s.closedArchive);
  const byPortal = new Map<string, { open: string[]; past: string[] }>();
  for (const feed of feedsCovering(place.country, place.province)) {
    for (const source of sources) {
      if (source.key !== feed.key) continue;
      const entry = byPortal.get(source.portal) ?? { open: [], past: [] };
      entry[source.past ? "past" : "open"].push(feed.key);
      byPortal.set(source.portal, entry);
    }
  }
  return [...byPortal].map(([portal, keys]) => {
    const open = allReadSince(keys.open, dates);
    const past = allReadSince(keys.past, dates);
    const reads: SourceRead[] = [];
    if (keys.open.length && keys.past.length && open === past) reads.push({ what: "both", on: open });
    else {
      if (keys.open.length) reads.push({ what: "open", on: open });
      if (keys.past.length) reads.push({ what: "past", on: past });
    }
    return { portal, reads };
  });
}

/** Licence credits of every public source with a record on the page, each once. */
export function creditsOf(rows: readonly Pick<RfpListItem, "slug" | "sourceType">[]): string[] {
  return [...new Set(rows.filter((r) => r.sourceType === "public_source").map((r) => publicTenderSource(r.slug).attribution))];
}

/**
 * Is /benchmarks/<trade>/<province> worth linking? Its own index rule (a real
 * range behind it), worked out from the board rows the page already holds.
 */
export function hasPriceBenchmark(
  rfps: readonly RfpListItem[],
  trade: string,
  province: string,
  regions: readonly RegionOption[],
  today: string,
): boolean {
  const past = rfps.filter((r) => r.categories.includes(trade) && isPastContract(r));
  const regionProvince = new Map(regions.map((r) => [r.name, r.province] as const));
  return computeBenchmark(benchmarkAwards(past, { regionProvince }), { trade, province }, today).enough;
}
