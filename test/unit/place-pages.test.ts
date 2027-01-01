import { describe, expect, it } from "vitest";
import { decideRegion, decideTradePlaces, type TradePlace } from "@/lib/seo/place-pages";

const PARENT: Record<string, string | null> = {
  toronto: "gta", brampton: "gta", vaughan: "gta", gta: "ontario", hamilton: "ontario", ontario: null, alberta: null, calgary: "alberta",
};
const ancestry = (place: string) => {
  const out: string[] = [];
  for (let p: string | null = place; p; p = PARENT[p] ?? null) out.push(p);
  return out;
};
const decide = (pages: (Partial<TradePlace> & { place: string })[], thin: string[] = []) =>
  decideTradePlaces(
    pages.map((p) => ({ trade: "waterproofing", companies: [], listings: [], ...p })),
    { thinCompanies: new Set(thin), isProvince: (p) => p === "ontario" || p === "alberta", ancestry },
  );

describe("which trade × place pages search engines may list", () => {
  it("keeps one of several cities with the same companies, and points the others at it", () => {
    const same = ["a", "b", "c"];
    const out = decide([
      { place: "brampton", companies: same },
      { place: "hamilton", companies: [...same].reverse() },
      { place: "toronto", companies: same },
      // Toronto has more companies on PMRFP overall, so it is the one that stays.
      { place: "toronto", trade: "hvac", companies: ["d", "e"] },
    ]);
    expect(out.map((d) => d.indexable)).toEqual([false, false, true, true]);
    expect(out[0]).toMatchObject({ reason: "same-list-as-another-place", sameAs: "toronto" });
    expect(out[2].reason).toBe("own-companies");
  });

  it("keeps the same page whatever order the pages arrive in", () => {
    const pages = ["vaughan", "brampton", "hamilton"].map((place) => ({ place, companies: ["a", "b"] }));
    const kept = (list: typeof pages) => list[decide(list).findIndex((d) => d.indexable)].place;
    expect(kept(pages)).toBe(kept([...pages].reverse()));
    expect(decide(pages).filter((d) => d.indexable)).toHaveLength(1);
  });

  it("lists two cities whose companies differ", () => {
    expect(decide([{ place: "brampton", companies: ["a", "b"] }, { place: "hamilton", companies: ["a", "c"] }]).every((d) => d.indexable)).toBe(true);
  });

  it("sets aside a bigger area that repeats a city's tenders with no new company", () => {
    const listings = ["t1", "t2", "t3"];
    const out = decide([
      { place: "toronto", listings, companies: ["a", "b", "c"] },
      { place: "gta", listings, companies: ["a", "b"] },
      { place: "ontario", listings, companies: [] },
    ]);
    expect(out.map((d) => d.indexable)).toEqual([true, false, false]);
    expect(out[1]).toMatchObject({ reason: "same-tenders-as-smaller-place", sameAs: "toronto" });
    expect(out[2].sameAs).toBe("toronto");
  });

  it("keeps the bigger area when it adds a company or a tender", () => {
    const listings = ["t1", "t2", "t3"];
    expect(decide([{ place: "toronto", listings, companies: ["a"] }, { place: "gta", listings, companies: ["a", "z"] }])[1].indexable).toBe(true);
    expect(decide([{ place: "toronto", listings }, { place: "gta", listings: [...listings, "t4"] }])[1].indexable).toBe(true);
  });

  it("never sets aside both copies of one list", () => {
    // Same two tenders and companies in Toronto and the GTA; the GTA is the bigger place.
    const out = decide([
      { place: "toronto", listings: ["t1"], companies: ["a", "b"] },
      { place: "gta", listings: ["t1"], companies: ["a", "b"] },
      { place: "gta", trade: "hvac", companies: ["c", "d", "e"] },
    ]);
    expect(out[0].indexable).toBe(true);
    expect(out[1].indexable).toBe(false);
  });

  it("keeps the city, not the bigger area around it, when both have the same companies and no tenders", () => {
    // The GTA has more companies overall, which would otherwise make it the one that stays.
    const out = decide([
      { place: "toronto", companies: ["a", "b"] },
      { place: "gta", companies: ["a", "b"] },
      { place: "gta", trade: "hvac", companies: ["c", "d", "e"] },
    ]);
    expect(out[0]).toEqual({ indexable: true, reason: "own-companies" });
    expect(out[1]).toEqual({ indexable: false, reason: "same-list-as-another-place", sameAs: "toronto" });
  });

  it("does not let companies kept out of search open a page in search", () => {
    const out = decide([{ place: "calgary", companies: ["timber", "p"] }], ["p"]);
    expect(out[0]).toEqual({ indexable: false, reason: "companies-too-thin" });
  });

  it("needs tenders, not only companies, for a whole province", () => {
    expect(decide([{ place: "alberta", companies: ["a", "b", "c"] }])[0]).toEqual({ indexable: false, reason: "province-companies-only" });
    expect(decide([{ place: "alberta", companies: ["a"], listings: ["t1", "t2", "t3"] }])[0].indexable).toBe(true);
  });
});

describe("region pages", () => {
  it("needs two companies or three listings", () => {
    expect(decideRegion({ companies: 0, listings: 1 })).toEqual({ indexable: false, reason: "too-little" });
    expect(decideRegion({ companies: 1, listings: 2 }).indexable).toBe(false);
    expect(decideRegion({ companies: 2, listings: 0 }).indexable).toBe(true);
    expect(decideRegion({ companies: 0, listings: 3 }).indexable).toBe(true);
  });
});
