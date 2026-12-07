import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn, revalidatePath: vi.fn(), revalidateTag: vi.fn() }));

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { creditFor } from "@/lib/data-credits";
import { OGL_RED_DEER } from "@/lib/open-data/attribution";
import { openDataAboutSources } from "@/lib/open-data/credits";
import { PERMIT_CITIES } from "@/lib/open-data/load";
import { OPEN_DATA_JOBS, jobsFor } from "@/lib/open-data/run";
import { OPEN_DATA_SOURCES } from "@/lib/open-data/sources";
import {
  REDDEER_ATTRIBUTION,
  REDDEER_ESTIMATED_ROWS,
  REDDEER_MAX_REQUESTS,
  REDDEER_SOURCE,
  collectRedDeer,
  rawRedDeerPermits,
  redDeerBatch,
  redDeerUrl,
  redDeerWorkType,
  type RedDeerPermit,
} from "@/lib/open-data/reddeer";

const page = JSON.parse(readFileSync(join(process.cwd(), "test/unit/fixtures/open-data/reddeer-permits.json"), "utf8")) as {
  totalCount: number;
  buildingPermits: (RedDeerPermit & Record<string, unknown>)[];
};
const TODAY = "2026-10-23";
const LEAD_KEYS = ["as_of", "city", "contractor", "contractor_key", "issued_on", "province", "source", "source_key", "value_cad", "work_type"];

/** A fake data.reddeer.ca: `rowAt(i)` is the permit at position i of the full list (oldest first, like the real API). */
function fakeApi(total: number, rowAt: (i: number) => RedDeerPermit) {
  const urls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      urls.push(url);
      const q = new URL(url).searchParams;
      const skip = Number(q.get("skip"));
      const take = Number(q.get("take"));
      const rows = Array.from({ length: Math.max(0, Math.min(take, total - skip)) }, (_, k) => rowAt(skip + k));
      return { ok: true, status: 200, json: async () => ({ totalCount: total, filterCount: total, buildingPermits: rows }) };
    }),
  );
  return urls;
}

const permit = (i: number, permitDate: string): RedDeerPermit => ({
  permitNumber: `BP${String(i).padStart(6, "0")}`,
  permitDate: `${permitDate}T00:00:00`,
  value: 250_000,
  contractor: "EXAMPLE HOMES LTD.",
  type: "RESIDENTIAL",
  subType: "RES 1 UNIT",
  status: "COMPLETED",
});

afterEach(() => vi.unstubAllGlobals());

describe("Red Deer building permits (data.reddeer.ca, its own JSON API)", () => {
  it("asks for a slice of the list by position, because the API has no date filter", () => {
    expect(redDeerUrl(48339, 1000)).toBe("https://data.reddeer.ca/api/datasets/building-permits?skip=48339&take=1000");
    expect(redDeerUrl(-5, 1)).toBe("https://data.reddeer.ca/api/datasets/building-permits?skip=0&take=1");
  });

  it("keeps permits of $100,000 or more with a business contractor, as leads for Red Deer, Alberta", () => {
    const b = redDeerBatch(page.buildingPermits, TODAY);
    expect(b.leads.map((l) => l.source_key).sort()).toEqual(["BP900001", "BP900002", "BP900003", "BP900011", "BP900012"]);
    expect(b.leads.find((l) => l.source_key === "BP900001")).toEqual({
      source: REDDEER_SOURCE,
      source_key: "BP900001",
      city: "Red Deer",
      province: "Alberta",
      issued_on: "2026-09-30",
      value_cad: 412001,
      contractor: "Example Homes Ltd.",
      contractor_key: "example homes",
      work_type: "Residential · 1 unit",
      as_of: TODAY,
    });
    for (const l of b.leads) {
      expect(Object.keys(l).sort()).toEqual(LEAD_KEYS);
      expect(l.value_cad).toBeGreaterThanOrEqual(100_000);
    }
  });

  it("counts why every other row was dropped, cancelled and expired permits included", () => {
    const b = redDeerBatch(page.buildingPermits, TODAY);
    expect(b.read).toBe(12);
    expect(b.skipped).toEqual({ "not-a-business": 2, "below-min-value": 1, "too-old": 1, "no-id": 1, "cancelled-or-expired": 2 });
  });

  it("never carries the address, lot, plan, land use or free-text description, not even into the work type", () => {
    for (const r of rawRedDeerPermits(page.buildingPermits).raws) {
      expect(Object.keys(r).sort()).toEqual(["city", "contractor", "id", "issued", "province", "source", "value", "workType"]);
    }
    const stored = JSON.stringify(redDeerBatch(page.buildingPermits, TODAY).leads);
    for (const p of page.buildingPermits) {
      for (const k of ["address", "description", "planNumber", "landUseDistrict"]) expect(stored, k).not.toContain(String(p[k]));
    }
    expect(stored).not.toContain("Example Tenant Cafe");
  });

  it("turns the City's codes into plain words", () => {
    expect(redDeerWorkType("RESIDENTIAL", "RES 1 UNIT")).toBe("Residential · 1 unit");
    expect(redDeerWorkType("COMMERCIAL", "COM-REN - Example Tenant Cafe")).toBe("Commercial · Renovation");
    expect(redDeerWorkType("INDUSTRIAL", "COM-REN-TENANT")).toBe("Industrial · Tenant improvement");
    expect(redDeerWorkType("PUBLIC SERVICE", "COM-NEW-FULL")).toBe("Public service · New building");
    expect(redDeerWorkType("COMMERCIAL", "COM-NEW-MULTI")).toBe("Commercial · New multi-unit building");
    expect(redDeerWorkType("INDUSTRIAL", "COM-ADD")).toBe("Industrial · Addition");
    expect(redDeerWorkType("RESIDENTIAL", "ONLY KITCHEN RENOVATION")).toBe("Residential · Kitchen renovation");
    expect(redDeerWorkType("RESIDENTIAL", "TOWN HOUSE")).toBe("Residential · Town house");
    expect(redDeerWorkType("COMMERCIAL", "COMMERCIAL")).toBe("Commercial");
    expect(redDeerWorkType("XXX", "OTHER")).toBeNull();
    expect(redDeerWorkType("null", null)).toBeNull();
    expect(redDeerWorkType("RESIDENTIAL", "RES-NEW-DETACHED")).toBe("Residential · New house");
    expect(redDeerWorkType("RESIDENTIAL", "RES-NEW-HOT")).toBe("Residential · Hot tub");
    expect(redDeerWorkType("RESIDENTIAL", "ONLY SOLAR")).toBe("Residential · Solar");
    expect(redDeerWorkType("RESIDENTIAL", "RENO/ALTERATION")).toBe("Residential · Renovation");
    expect(redDeerWorkType("RESIDENTIAL", "RES 3 UNIT")).toBe("Residential · 3 units");
    expect(redDeerWorkType("COMMERCIAL", "- CHANGE OF USE - NO CONSTRUCTION")).toBe("Commercial · Change of use");
  });

  it("keeps the code but drops a name glued to it, and drops sub-types that are only free text", () => {
    // Shapes from the 2026-12-07 sample (the names here are made up): a tenant or food truck after
    // the code, a code glued to a name, a name with no code at all, text cut off at the front.
    const cases: [string, string][] = [
      ["COM-REN-TENANT - Example Dental", "Commercial · Tenant improvement"],
      ["COM-REN-TENANT- Example Cheer", "Commercial · Tenant improvement"],
      ["COM-REN-TENANT IMPROVEMENTS", "Commercial · Tenant improvement"],
      ["COM-NEW-BASE - Example storage dome 30 x 40", "Commercial · New building"],
      ["- MCO - EXAMPLE FOOD TRUCK", "Commercial"],
      ["- EXAMPLE BREWING & COFFEE ROASTING", "Commercial"],
      ["COMM-MCO-EXAMPLE DE LIMON", "Commercial"],
      ["MCO (EXAMPLE CHURROS)", "Commercial"],
      [" Example Phone Fix", "Commercial"],
      ["NGE OF USE - EXAMPLE STUDIO", "Commercial"],
      ["phase 4 - COM-REN-TENANT", "Commercial"],
    ];
    for (const [sub, want] of cases) expect(redDeerWorkType("COMMERCIAL", sub), sub).toBe(want);
    expect(redDeerWorkType("RESIDENTIAL", "CK 11")).toBe("Residential");
  });

  it("never copies the City's free text into the work type, whatever shape it comes in", () => {
    const shapes = [
      "ZEBRA", "ONLY ZEBRA", "- ZEBRA", "- MCO - ZEBRA FOOD TRUCK", "COMM-MCO-ZEBRA DE LIMON", "MCO (ZEBRA CHURROS)", " Zebra Phone Fix",
      "NGE OF USE - ZEBRA STUDIO", "COM-REN-TENANT- Zebra Cheer", "COM-REN-TENANT ZEBRA", "COM-ZEBRA", "RES-ZEBRA-HOUSE", "RES ZEBRA UNIT", "ZEBRA - COM-REN",
    ];
    for (const type of ["COMMERCIAL", "RESIDENTIAL", "ZEBRA", "", null]) {
      for (const sub of shapes) expect(redDeerWorkType(type, sub) ?? "", `${type} / ${sub}`).not.toMatch(/zebra/i);
    }
  });

  it("reads the newest pages first and stops after a page with nothing in the 24-month window", async () => {
    // 3,500 permits: positions 2,600+ are recent, one recent permit sits at 2,000 (dates follow
    // permit numbers only roughly), and nothing from position 1,500 down is in the window.
    const urls = fakeApi(3500, (i) => permit(i, i >= 2600 || i === 2000 ? "2026-09-01" : i >= 1500 ? "2024-01-01" : "2023-05-01"));
    const r = await collectRedDeer(TODAY, { delayMs: 0 });
    expect(urls).toEqual([redDeerUrl(0, 1), redDeerUrl(2500, 1000), redDeerUrl(1500, 1000), redDeerUrl(500, 1000)]);
    expect(r.requests).toBe(4);
    expect(r.leads).toHaveLength(901);
    expect(r.skipped).toEqual({ "too-old": 2099 });
  });

  it("stops at its request cap instead of reading the whole archive", async () => {
    fakeApi(50_000, (i) => permit(i, "2026-09-01"));
    await expect(collectRedDeer(TODAY, { delayMs: 0 })).rejects.toThrow(`more than ${REDDEER_MAX_REQUESTS} requests`);
  });

  it("fails loudly when the response has no permit count", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ items: [] }) })));
    await expect(collectRedDeer(TODAY, { delayMs: 0 })).rejects.toThrow(/totalCount/);
  });

  it("runs every Monday with the other permit cities", () => {
    expect(OPEN_DATA_JOBS.find((j) => j.key === REDDEER_SOURCE)?.group).toBe("weekly");
    expect(jobsFor("weekly").map((j) => j.key)).toContain(REDDEER_SOURCE);
    expect(jobsFor("weekly", REDDEER_SOURCE).map((j) => j.key)).toEqual([REDDEER_SOURCE]);
    expect(PERMIT_CITIES.has("Red Deer")).toBe(true);
  });

  it("credits the City's own licence wording, in three languages, wherever the data shows", () => {
    expect(OGL_RED_DEER).toBe("Contains information licensed under the Open Government Licence – The City of Red Deer.");
    expect(REDDEER_ATTRIBUTION).toBe(OGL_RED_DEER);
    const s = OPEN_DATA_SOURCES.find((x) => x.key === REDDEER_SOURCE);
    expect(s).toMatchObject({ group: "weekly", how: "cron", licenceChecked: true, attribution: OGL_RED_DEER });
    const c = creditFor(OGL_RED_DEER);
    expect(c?.fr).toContain("Red Deer");
    expect(c?.es).toContain("Red Deer");
    expect(openDataAboutSources("en")).toContainEqual({ name: "City of Red Deer", what: "Building permits", licence: OGL_RED_DEER });
  });

  it("its size estimate covers the offline dry run on 2026-12-07 (464 leads)", () => {
    expect(REDDEER_ESTIMATED_ROWS).toBeGreaterThanOrEqual(464);
    expect(REDDEER_ESTIMATED_ROWS).toBeLessThanOrEqual(464 * 1.8);
  });
});
