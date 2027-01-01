import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { newestAwardAdded } from "@/lib/data/monthly-report-updated";

describe("monthly report: last updated", () => {
  const board = [
    { slug: "a", createdAt: "2026-11-20T09:00:00Z" },
    { slug: "b", createdAt: "2026-12-03T02:30:00Z" }, // Dec 2, 9:30 pm in Toronto
    { slug: "other-month", createdAt: "2026-12-30T12:00:00Z" },
  ];

  it("is the Toronto day the newest of the report's own awards was added", () => {
    expect(newestAwardAdded(["a", "b"], board)).toBe("2026-12-02");
    expect(newestAwardAdded(["a"], board)).toBe("2026-11-20");
  });

  it("is unknown, never today, when no award carries a readable date", () => {
    expect(newestAwardAdded(["a"], [])).toBeNull();
    expect(newestAwardAdded(["x", "y"], [{ slug: "x", createdAt: null }, { slug: "y", createdAt: "not a date" }])).toBeNull();
  });

  it("leaves the date out of the page and its structured data when it is unknown", () => {
    const page = readFileSync(resolve(__dirname, "../../src/app/[lang]/(v3)/reports/contract-winners/[month]/page.tsx"), "utf8");
    expect(page.match(/\.\.\.\(updated \? \{ dateModified: updated \} : \{\}\)/g)).toHaveLength(2);
    expect(page.match(/dateModified/g)).toHaveLength(2);
    expect(page).toMatch(/\{updated && \(/);
  });

  it("says under the trade table that a contract can count toward more than one trade", () => {
    const page = readFileSync(resolve(__dirname, "../../src/app/[lang]/(v3)/reports/contract-winners/[month]/page.tsx"), "utf8");
    expect(page).toMatch(/rows=\{r\.byTrade\}.*\n\s*<p className="small muted">\{partnersReport\.tradeNote\}<\/p>/);
  });
});
