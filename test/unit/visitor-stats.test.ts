import { describe, expect, it } from "vitest";
import { visitorStats } from "@/lib/platform/visitor-stats";

// Rishon, Dec 8 2026, on the visitor home strip ("514 open tenders, 68 trade companies,
// 206 companies with contract wins"): "this is embarrassing.. shows very little activity".
// The strip shows activity now: open, closing this week, award dollars, permits.
const NOW = new Date("2026-12-08T12:00:00Z");
const inDays = (d: number) => new Date(NOW.getTime() + d * 86_400_000).toISOString().slice(0, 10);

describe("visitor home stats", () => {
  it("shows open tenders, closing this week, award dollars and permits, in that order", () => {
    const open = [{ deadline: inDays(1) }, { deadline: inDays(6) }, { deadline: inDays(20) }, { deadline: null }];
    expect(visitorStats({ open, awardsValue: 2_400_000_000, permits: 3_228, now: NOW })).toEqual([
      { key: "open", n: 4 },
      { key: "closing", n: 2 },
      { key: "awards", n: 2_400_000_000 },
      { key: "permits", n: 3_228 },
    ]);
  });

  it("never shows the trade company count", () => {
    const keys = visitorStats({ open: [{ deadline: inDays(2) }], awardsValue: 1, permits: 1, now: NOW }).map((s) => s.key);
    expect(keys).not.toContain("companies");
    expect(keys).not.toContain("winners");
  });

  it("leaves out a zero, and a deadline already past", () => {
    expect(visitorStats({ open: [{ deadline: inDays(-1) }], awardsValue: 0, permits: 0, now: NOW })).toEqual([{ key: "open", n: 1 }]);
  });
});
