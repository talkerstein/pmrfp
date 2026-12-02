import { awardTotals, listWinners } from "@/lib/data/winners";
import { openTenders } from "@/lib/platform/feed";
import { getVisitorMarket } from "@/lib/visitor-geo.server";

/**
 * The two real numbers on the media kit: open listings and contract winners
 * on record in the visitor's country, read when the page loads. Zero when the
 * board cannot be read. Only fetched for the media kit screen.
 */
export async function mediaKitCounts(need: boolean): Promise<{ open: number; winners: number; market: "CA" | "US" }> {
  const market = await getVisitorMarket();
  if (!need) return { open: 0, winners: 0, market };
  const [open, winners] = await Promise.all([openTenders(market), listWinners(market).catch(() => [])]);
  return { open: open.length, winners: awardTotals(winners).companies, market };
}
