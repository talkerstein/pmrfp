import { daysUntil, isPastContract } from "@/lib/data/fomo";
import type { RfpListItem } from "@/lib/data/types";
import { rfpMarket } from "@/lib/visitor-geo";
import { isBadTenderTitle } from "@/lib/tenders/bad-title";
import { publicTenderSource } from "@/lib/tenders/sources";

/** Three real open tenders from the busiest trade in one country, for the Trade Pro email preview (/pricing and the home). */
export function emailPreview(rfps: RfpListItem[], country: "CA" | "US"): { items: RfpListItem[]; trade: string } | null {
  const openHere = rfps.filter(
    (r) => r.status === "open" && !isPastContract(r) && rfpMarket(r) === country && (daysUntil(r.deadline) ?? 99) >= 3
      // A sample email must read well: never a listing whose title is still a fragment.
      && !isBadTenderTitle(r.title),
  );
  // English notices first: a French SEAO sample is the wrong first impression
  // for most readers. Fall back to everything if that's all there is.
  const english = openHere.filter((r) => r.sourceType !== "public_source" || publicTenderSource(r.slug).key !== "seao");
  const open = english.length >= 3 ? english : openHere;
  const counts = new Map<string, number>();
  for (const r of open) for (const c of r.categories.slice(0, 1)) counts.set(c, (counts.get(c) ?? 0) + 1);
  const trade = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (!trade) return null;
  const items = open
    .filter((r) => r.categories[0] === trade)
    .sort((a, b) => (a.deadline ?? "9999").localeCompare(b.deadline ?? "9999"))
    .slice(0, 3);
  return items.length ? { items, trade } : null;
}
