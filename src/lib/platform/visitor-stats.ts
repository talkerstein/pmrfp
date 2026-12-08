import { daysUntil } from "@/lib/data/fomo";

export type VisitorStatKey = "open" | "closing" | "awards" | "permits";
export interface VisitorStat {
  key: VisitorStatKey;
  n: number;
}

/**
 * The numbers on the signed-out home strip, for one country. Activity, not
 * size: open tenders, the ones closing within 7 days, the dollars in contract
 * awards on record, and building permits naming the contractor. The trade
 * company count is left out on purpose (Rishon, Dec 8 2026: "this is
 * embarrassing.. shows very little activity"). A zero is left out.
 */
export function visitorStats(i: { open: readonly { deadline: string | null }[]; awardsValue: number; permits: number; now?: Date }): VisitorStat[] {
  const closing = i.open.filter((r) => {
    const d = daysUntil(r.deadline, i.now);
    return d !== null && d >= 0 && d <= 7;
  }).length;
  const all: VisitorStat[] = [
    // The list is already the open board (lib/platform/feed openTenders), the same count as /rfps.
    { key: "open", n: i.open.length },
    { key: "closing", n: closing },
    { key: "awards", n: Math.round(i.awardsValue) },
    { key: "permits", n: i.permits },
  ];
  return all.filter((s) => s.n > 0);
}
