import { describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { buildProvinceHub, PROVINCES, torontoRepeatWinners } from "@/lib/data/province-hub";
import { localDays } from "@/lib/data/closing-day";
import { winnersFromRfps } from "@/lib/data/winners";
import type { RfpListItem } from "@/lib/data/types";

const rfp = (o: Partial<RfpListItem>): RfpListItem => ({
  slug: "x", title: "T", summary: null, categories: [], regionName: null, propertyTypeName: null, city: null,
  province: null, deadline: "2026-12-01", isDemo: false, photoUrls: [], status: "open", sourceType: null, ...o,
});

describe("buildProvinceHub", () => {
  const tree = [
    { slug: "canada", name: "Canada", parentSlug: null },
    { slug: "ontario", name: "Ontario", parentSlug: "canada" },
    { slug: "toronto", name: "Toronto", parentSlug: "ontario" },
    { slug: "alberta", name: "Alberta", parentSlug: "canada" },
    { slug: "calgary", name: "Calgary", parentSlug: "alberta" },
  ];
  const regions = tree.map((t) => ({ slug: t.slug, name: t.name, province: t.slug === "toronto" ? "Ontario" : null }));
  const categories = [{ slug: "roofing", name: "Roofing" }, { slug: "hvac", name: "HVAC" }];
  const rfps = [
    rfp({ slug: "a", regionName: "Toronto", categories: ["Roofing"] }),
    rfp({ slug: "b", regionName: "Calgary", categories: ["HVAC"] }),
    rfp({ slug: "c", province: "ON", categories: ["HVAC"] }),
    rfp({ slug: "d", regionName: "Toronto", categories: ["Roofing"], deadline: "2020-01-01" }),
    rfp({ slug: "e", regionName: "Toronto", isDemo: true }),
  ];
  const hub = buildProvinceHub({
    def: PROVINCES.ontario, rfps, tree, regions, categories, dayIn: localDays(new Date("2026-10-06T16:00:00Z")),
    combos: [{ category: { slug: "roofing", name: "Roofing" }, region: { slug: "toronto", name: "Toronto" }, open: [1, 2, 3], past: [] }],
  });

  it("keeps only this province's live, non-demo listings", () => {
    expect(hub.open.map((r) => r.slug).sort()).toEqual(["a", "c"]);
  });
  it("ranks trades and links cities and trade×city pages", () => {
    expect(hub.trades.map((t) => t.slug).sort()).toEqual(["hvac", "roofing"]);
    expect(hub.places.map((p) => p.slug)).toEqual(["toronto"]);
    expect(hub.tradeCity[0].href).toBe("/trades/roofing/toronto");
  });

  it("keeps a tender open until its closing day ends in the province", () => {
    const openAt = (iso: string) =>
      buildProvinceHub({
        def: PROVINCES.alberta, tree, regions, categories, combos: [], dayIn: localDays(new Date(iso)),
        rfps: [rfp({ slug: "closes-today", regionName: "Calgary", deadline: "2026-10-06" })],
      }).open.length;
    expect(openAt("2026-10-07T05:30:00Z")).toBe(1); // 11:30 pm on Oct 6 in Alberta
    expect(openAt("2026-10-07T06:30:00Z")).toBe(0); // 12:30 am on Oct 7
  });

  const award = (ref: string, winner: string, amount: string, regionName: string, date: string) =>
    rfp({
      slug: `job-${ref}`, sourceType: "public_source", regionName, deadline: date, status: "closed",
      summary: `Awarded ${date} to ${winner} — $${amount} CAD.`,
    });
  const awards = [
    award("tora-1001", "Maple Roofing Ltd.", "100,000", "Toronto", "2026-02-01"),
    award("tora-1002", "Maple Roofing Ltd.", "50,000", "Toronto", "2026-05-01"),
    award("cba-1003", "Maple Roofing Ltd.", "900,000", "Calgary", "2026-06-01"),
    award("cba-1004", "One Ontario Win Inc.", "700,000", "Toronto", "2026-03-01"),
    award("cba-1005", "One Ontario Win Inc.", "800,000", "Calgary", "2026-04-01"),
  ];
  const ontario = buildProvinceHub({ def: PROVINCES.ontario, rfps: awards, tree, regions, categories, combos: [] });

  it("counts repeat winners from this province's awards only, two or more", () => {
    expect(ontario.winners).toEqual([{ slug: "maple-roofing-ltd", name: "Maple Roofing Ltd.", count: 2, total: 150_000 }]);
    expect(ontario.winnersPeriod).toEqual({ from: "2026-02-01", to: "2026-05-01" });
    // The link is the company's real page, whatever the province's rows alone would have named it.
    expect(winnersFromRfps(awards).map((w) => w.slug)).toContain(ontario.winners[0].slug);
  });

  it("lists the sources with listings, and nothing on the page calls them buyers", () => {
    expect(ontario.sources).toEqual([{ name: "the City of Toronto", count: 2 }, { name: "the Government of Canada", count: 1 }]);
    const page = readFileSync(resolve(__dirname, "../../src/components/public/province-hub.tsx"), "utf8");
    // The number counts sources with listings here, not every source read for the province.
    expect(page).toContain("Sources listed");
    expect(page).not.toContain("Sources we read");
    // torontoRepeatWinners drops every company the first winner table shows, so no award is in both.
    expect(page).not.toMatch(/in both lists/);
    expect(page).not.toMatch(/Public buyers|active buyers|other public buyers|Buyers tendering/);
  });
});

describe("torontoRepeatWinners", () => {
  const supplier = (name: string, count: number, indexable = true) => ({
    slug: name.toLowerCase().replace(/\W+/g, "-"), name, count, total: 1000, latest: "2026-01-01", first: "2012-01-01", topDivision: null, indexable,
  });

  it("needs two wins and never repeats a company the province table shows", () => {
    const list = torontoRepeatWinners(
      [supplier("One Big Win Inc.", 1), supplier("MAPLE ROOFING LIMITED", 9), supplier("Guild Electric Limited", 4), supplier("Office Supplies Co.", 5, false)],
      [{ name: "Maple Roofing Ltd." }],
    );
    expect(list.map((s) => s.name)).toEqual(["Guild Electric Limited"]);
  });
});
