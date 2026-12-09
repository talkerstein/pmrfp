import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  REGINA_ESTIMATED_ROWS,
  REGINA_FILES,
  REGINA_SOURCE,
  collectRegina,
  reginaBatch,
  reginaContractor,
  reginaFilesFor,
  reginaFileUrl,
} from "@/lib/open-data/regina";
import { readXlsxRows } from "@/lib/open-data/xlsx";
import { businessOnly } from "@/lib/open-data/business-name.mjs";
import { OPEN_DATA_JOBS } from "@/lib/open-data/run";
import { PERMIT_CITIES } from "@/lib/open-data/load";
import { permitCityBySlug } from "@/lib/open-data/permit-pages";
import { attributionForSource } from "@/lib/open-data/sources";

const TODAY = "2026-12-07";
const bytes = () => new Uint8Array(readFileSync("test/unit/fixtures/open-data/regina-permits.xlsx"));

describe("Regina building permits (weekly xlsx on openregina.ca)", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("keeps the company half of 'COMPANY - Person' and 'Person - Company Ltd.'", () => {
    expect(reginaContractor("PRAIRIE RENOVATIONS LTD - Jane Doe")).toBe("PRAIRIE RENOVATIONS LTD");
    expect(reginaContractor("Sam Example - NORTHERN GROUP OF COMPANIES LTD.")).toBe("NORTHERN GROUP OF COMPANIES LTD.");
    expect(reginaContractor("MUNRO HOMES LTD.")).toBe("MUNRO HOMES LTD.");
    expect(reginaContractor("John Smith")).toBe("John Smith"); // the shared filter then drops it
    expect(reginaContractor("")).toBeNull();
  });

  it("one lead per permit from its Contractor row: $5K+, 24 months, issued, business only", () => {
    const b = reginaBatch(readXlsxRows(bytes()), TODAY);
    expect(b.leads.map((l) => l.source_key).sort()).toEqual(["BP26-0001", "BP26-0003", "BP26-0007", "BP26-0008", "BP26-0010"]);
    const acme = b.leads.find((l) => l.source_key === "BP26-0001")!;
    expect(acme).toMatchObject({ source: REGINA_SOURCE, city: "Regina", province: "Saskatchewan", issued_on: "2026-11-02", value_cad: 250000, work_type: "Building · Commercial" });
    expect(acme.contractor).toBe(businessOnly("ACME BUILDERS LTD"));
    expect(b.skipped).toMatchObject({ "below-min-value": 1, "not-a-business": 1, "too-old": 1, "no-date": 1 });
    expect(b.noContractor).toBe(1);
    // Owners, people after the dash and addresses never reach a lead.
    expect(JSON.stringify(b.leads)).not.toMatch(/Jane Doe|Sam Example|Pat Owner|REDACTED|Main St/);
  });

  it("finds the value column under each year's header", () => {
    const rows = readXlsxRows(bytes());
    rows[0][2] = "Cost of construction"; // the 2024 file's spelling
    expect(reginaBatch(rows, TODAY).leads).toHaveLength(5);
    rows[0][2] = "Something else";
    expect(() => reginaBatch(rows, TODAY)).toThrow(/Regina: no "cost of construction" column/);
  });

  it("downloads one file per year in the window, by resource id, and refuses a year with no file", () => {
    expect(reginaFilesFor(TODAY).map((f) => f.year)).toEqual([2024, 2025, 2026]);
    expect(reginaFilesFor("2027-01-20").map((f) => f.year)).toEqual([2025, 2026]); // January grace for the new file
    expect(() => reginaFilesFor("2027-02-01")).toThrow(/no file for 2027/);
    for (const f of REGINA_FILES) expect(reginaFileUrl(f)).toMatch(/^https:\/\/openregina\.ca\/dataset\/[0-9a-f-]+\/resource\/[0-9a-f-]+\/download$/);
  });

  it("collects politely and merges a permit listed in two files once", async () => {
    const calls: string[] = [];
    vi.stubGlobal("fetch", async (u: string) => {
      calls.push(u);
      return new Response(bytes(), { headers: { "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" } });
    });
    const r = await collectRegina(TODAY, { delayMs: 0 });
    expect(calls).toHaveLength(3);
    expect(r.requests).toBe(3);
    expect(r.leads).toHaveLength(5);
  });

  it("is a weekly job with a page, a credit line and an estimate that covers the Dec 7 dry run", () => {
    expect(OPEN_DATA_JOBS.find((j) => j.key === REGINA_SOURCE)?.group).toBe("weekly");
    expect(PERMIT_CITIES.has("Regina")).toBe(true);
    expect(permitCityBySlug("regina")).toMatchObject({ city: "Regina", province: "Saskatchewan" });
    expect(attributionForSource(REGINA_SOURCE)).toBe("Contains information licensed under the Open Government Licence – City of Regina.");
    // Dry run on the City's three files of 2026-12-07: 2,283 leads kept.
    expect(REGINA_ESTIMATED_ROWS).toBeGreaterThanOrEqual(2_283);
    expect(REGINA_ESTIMATED_ROWS).toBeLessThanOrEqual(2_283 * 1.8);
  });
});
