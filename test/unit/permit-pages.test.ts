import { describe, expect, it } from "vitest";
import {
  PERMIT_CITY_PAGES,
  PERMIT_PAGE_MIN_ROWS,
  RECENT_DAYS,
  isPermitCityIndexable,
  permitCitiesIn,
  permitCityBySlug,
  permitCityPath,
  permitsIndexPath,
  summarizePermits,
  type PermitPageRow,
} from "@/lib/open-data/permit-pages";
import { PERMIT_CITIES } from "@/lib/open-data/load";

const row = (over: Partial<PermitPageRow>): PermitPageRow => ({
  issued_on: "2026-11-01",
  contractor: "Acme Builders Ltd.",
  contractor_key: "acme builders",
  value_cad: 200_000,
  work_type: "New · Commercial",
  source: "permits-lead-red-deer",
  ...over,
});

describe("one public page per permit city", () => {
  it("covers every city the permit import fills, with a clean slug and its province", () => {
    expect(new Set(PERMIT_CITY_PAGES.map((c) => c.city))).toEqual(PERMIT_CITIES);
    const rd = permitCityBySlug("red-deer");
    expect(rd).toMatchObject({ city: "Red Deer", province: "Alberta" });
    expect(permitCityPath(rd!)).toBe("/building-permits/red-deer");
    expect(permitCityBySlug("maple-ridge")?.city).toBe("Maple Ridge");
    // Grande Prairie withdrew its permit layer (Dec 7, 2026): no page until it is back.
    expect(permitCityBySlug("grande-prairie")).toBeUndefined();
    expect(permitCityBySlug("Red-Deer")).toBeUndefined();
    expect(permitCityBySlug("toronto")?.province).toBe("Ontario");
    expect(permitCityBySlug("ottawa")).toBeUndefined();
    expect(new Set(PERMIT_CITY_PAGES.map((c) => c.slug)).size).toBe(PERMIT_CITY_PAGES.length);
  });

  it("US cities: their own country, a city-state slug, the US index; Canada stays Canada-only", () => {
    const sea = permitCityBySlug("seattle-wa");
    expect(sea).toMatchObject({ city: "Seattle", province: "Washington", country: "US" });
    expect(permitCityPath(sea!)).toBe("/building-permits/seattle-wa");
    expect(permitCityBySlug("austin-tx")).toMatchObject({ city: "Austin", province: "Texas", country: "US" });
    expect(permitCityBySlug("seattle")).toBeUndefined();
    expect(permitCityBySlug("calgary")).toMatchObject({ country: "CA" });
    // Chicago is on since its terms were read (Dec 7, 2026).
    expect(permitCityBySlug("chicago-il")).toMatchObject({ city: "Chicago", province: "Illinois", country: "US" });
    expect(permitCitiesIn("US").map((c) => c.city).sort()).toEqual(
      ["Austin", "Baton Rouge", "Chicago", "Cincinnati", "Columbus", "Las Vegas", "Miami", "Miami-Dade County", "Minneapolis", "New York", "Raleigh", "Seattle"]);
    // Phase 2 (Dec 8, 2026): the state's two-letter code in the slug, as for phase 1.
    expect(permitCityBySlug("las-vegas-nv")).toMatchObject({ city: "Las Vegas", province: "Nevada", country: "US" });
    expect(permitCityBySlug("baton-rouge-la")).toMatchObject({ city: "Baton Rouge", country: "US" });
    expect(permitCityBySlug("miami-fl")).toMatchObject({ city: "Miami", country: "US" });
    expect(permitCityBySlug("new-york-ny")).toMatchObject({ city: "New York", country: "US" });
    expect(permitCityBySlug("miami-dade-county-fl")).toMatchObject({ city: "Miami-Dade County", country: "US" });
    expect(permitCitiesIn("CA").some((c) => c.country === "US")).toBe(false);
    expect(permitCitiesIn("CA").map((c) => c.city)).toContain("Toronto");
    expect(permitsIndexPath("CA")).toBe("/building-permits");
    expect(permitsIndexPath("US")).toBe("/building-permits?country=us");
  });

  it("goes to Google only with enough permits to be worth a visit", () => {
    expect(isPermitCityIndexable(PERMIT_PAGE_MIN_ROWS)).toBe(true);
    expect(isPermitCityIndexable(PERMIT_PAGE_MIN_ROWS - 1)).toBe(false);
  });
});

describe("summarizePermits", () => {
  it("totals the window and ranks contractors by permits, then value", () => {
    const s = summarizePermits([
      row({ issued_on: "2026-12-04", contractor: "Acme Builders Ltd.", value_cad: 300_000 }),
      row({ issued_on: "2026-06-01", contractor: "ACME BUILDERS LTD", value_cad: 150_000 }),
      row({ issued_on: "2026-10-10", contractor: "Big Co Inc.", contractor_key: "big co", value_cad: 2_000_000 }),
      row({ issued_on: "2025-01-15", contractor: "Small Reno Corp", contractor_key: "small reno", value_cad: 120_000 }),
    ]);
    expect(s.count).toBe(4);
    expect(s.total).toBe(2_570_000);
    expect(s.newest).toBe("2026-12-04");
    expect(s.oldest).toBe("2025-01-15");
    expect(s.contractors.map((c) => [c.name, c.permits, c.total, c.latest])).toEqual([
      ["Acme Builders Ltd.", 2, 450_000, "2026-12-04"], // the newest spelling names the company
      ["Big Co Inc.", 1, 2_000_000, "2026-10-10"],
      ["Small Reno Corp", 1, 120_000, "2025-01-15"],
    ]);
    expect(s.largest?.value_cad).toBe(2_000_000);
  });

  it("counts what is new: permits issued in the last 30 days", () => {
    const s = summarizePermits(
      [row({ issued_on: "2026-12-04" }), row({ issued_on: "2026-11-07" }), row({ issued_on: "2026-11-06" }), row({ issued_on: "2025-01-15" })],
      "2026-12-07",
    );
    expect(s.recent).toBe(2);
    expect(RECENT_DAYS).toBe(30);
  });

  it("is empty without rows", () => {
    expect(summarizePermits([])).toMatchObject({ count: 0, total: 0, newest: null, oldest: null, contractors: [], largest: null });
  });
});
