import type { RfpListItem } from "@/lib/data/types";

/**
 * The Toronto day the newest of these awards reached PMRFP (YYYY-MM-DD): when
 * a monthly report last changed. `createdAt`, not `publishedAt`: an award's
 * publishedAt is its award date, which says nothing about when the report was
 * updated. Null when no award carries a readable date, and then the page shows
 * no date at all rather than today's.
 */
export function newestAwardAdded(slugs: Iterable<string>, rfps: readonly Pick<RfpListItem, "slug" | "createdAt">[]): string | null {
  const wanted = new Set(slugs);
  let newest = NaN;
  for (const r of rfps) {
    if (!r.createdAt || !wanted.has(r.slug)) continue;
    const at = Date.parse(r.createdAt);
    if (!Number.isNaN(at) && !(newest >= at)) newest = at;
  }
  return Number.isNaN(newest) ? null : new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto" }).format(newest);
}
