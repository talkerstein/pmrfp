import { isOpenListing } from "@/lib/data/site-counters";
import type { RfpListItem } from "@/lib/data/types";

/** Cards per grid on the trade and region pages. */
export const HUB_CARDS = 6;

/**
 * The listing cards on a trade or region page, in two lists that never mix:
 * work someone can still bid on, and everything else (closed or awarded),
 * newest first. An award notice is never open, even when it carries no date.
 */
export function hubListings(rows: readonly RfpListItem[]): { open: RfpListItem[]; recent: RfpListItem[] } {
  return {
    open: rows.filter(isOpenListing).slice(0, HUB_CARDS),
    recent: rows
      .filter((r) => !isOpenListing(r))
      .sort((a, b) => (b.deadline ?? "").localeCompare(a.deadline ?? ""))
      .slice(0, HUB_CARDS),
  };
}
