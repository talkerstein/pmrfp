/**
 * Board numbers for the command center, from the same cached board snapshot
 * the public pages use. Canada and the U.S. are counted apart. Pure.
 */
import type { RfpListItem } from "@/lib/data/types";
import { isPastContract } from "@/lib/data/fomo";
import { countOpenListings } from "@/lib/data/site-counters";
import { inCountry } from "@/lib/visitor-geo";
import type { WeekWindows, Window } from "./weeks";

export interface WindowCounts {
  thisWeek: number;
  lastWeekSoFar: number;
  lastWeek: number;
}

export interface BoardData {
  /** Open right now (the board's own "open" rule). */
  open: { CA: number; US: number };
  /** First posted by the buyer (published_at) in each window; award notices and demo listings left out. */
  posted: { CA: WindowCounts; US: WindowCounts };
}

const inWindow = (iso: string | null | undefined, w: Window) => {
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(t) && t >= w.from.getTime() && t < w.to.getTime();
};

export function countWindows(times: readonly (string | null | undefined)[], w: WeekWindows): WindowCounts {
  return {
    thisWeek: times.filter((t) => inWindow(t, w.thisWeek)).length,
    lastWeekSoFar: times.filter((t) => inWindow(t, w.lastWeekSoFar)).length,
    lastWeek: times.filter((t) => inWindow(t, w.lastWeek)).length,
  };
}

export function boardNumbers(rows: readonly RfpListItem[], w: WeekWindows): BoardData {
  const posted = (country: "CA" | "US") => countWindows(
    inCountry(rows, country).filter((r) => !r.isDemo && !isPastContract(r)).map((r) => r.publishedAt),
    w,
  );
  return {
    open: { CA: countOpenListings(rows, "CA"), US: countOpenListings(rows, "US") },
    posted: { CA: posted("CA"), US: posted("US") },
  };
}
