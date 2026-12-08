import { afterEach, describe, expect, it, vi } from "vitest";
import {
  SOCRATA_CITIES,
  SOCRATA_MAX_REQUESTS,
  SOCRATA_PAGE,
  collectSocrataCity,
  socrataCountUrl,
  socrataPageUrl,
  socrataRawPermits,
  socrataWhere,
  socrataCity,
  type SocrataCity,
} from "@/lib/open-data/socrata-permits";
import { PERMIT_MIN_VALUE_CAD } from "@/lib/open-data/permits";

const TODAY = "2026-12-07";
const city: SocrataCity = {
  key: "testville",
  source: "permits-lead-testville",
  city: "Testville",
  province: "Alberta",
  resourceUrl: "https://data.example.ca/resource/abcd-1234.json",
  fields: { id: "permitnum", issued: "issueddate", value: "estprojectcost", contractor: "contractorname", workType: ["permittype", "workclass"] },
  attribution: "Contains information licensed under the Open Government Licence – Testville.",
  licence: "Open Government Licence – Testville",
  licenceChecked: true,
  datasetUrl: "https://data.example.ca/d/abcd-1234",
  estimatedRows: 100,
  enabled: true,
};

describe("Socrata permit connector", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("filters on the server: value at or above the minimum, issued in the last 24 months, a contractor named", () => {
    expect(socrataWhere(city, TODAY, PERMIT_MIN_VALUE_CAD)).toBe(
      "estprojectcost >= 5000 AND issueddate >= '2024-12-07T00:00:00' AND contractorname IS NOT NULL",
    );
    expect(socrataWhere({ ...city, valueIsText: true }, TODAY, 5000)).toMatch(/^estprojectcost::number >= 5000 /);
  });

  it("Calgary: the City's building permits, business contractors, no personal columns asked for", () => {
    const c = socrataCity("calgary")!;
    expect(c).toMatchObject({ city: "Calgary", province: "Alberta", enabled: true, licenceChecked: true, source: "permits-lead-calgary" });
    expect(c.resourceUrl).toBe("https://data.calgary.ca/resource/c2es-76ed.json");
    expect(c.fields).toEqual({ id: "permitnum", issued: "issueddate", value: "estprojectcost", contractor: "contractorname", workType: ["workclassgroup", "permitclassgroup"] });
    expect(c.attribution).toBe("Contains information licensed under the Open Government Licence – City of Calgary.");
    // ~25,700 rows match on the server (Dec 7, 2026): 26 pages + the count fit the cap.
    expect(Math.ceil(25_700 / SOCRATA_PAGE) + 1).toBeLessThanOrEqual(c.maxRequests ?? SOCRATA_MAX_REQUESTS);
    // Dry run at $5K on 2026-12-07: 22,276 leads kept. A run keeping over twice the estimate fails.
    expect(c.estimatedRows).toBeGreaterThanOrEqual(22_276);
    expect(c.estimatedRows).toBeLessThanOrEqual(22_276 * 1.8);
    expect(new Set(SOCRATA_CITIES.map((x) => x.source)).size).toBe(SOCRATA_CITIES.length);
    for (const s of SOCRATA_CITIES) {
      const select = new URL(socrataPageUrl(s, TODAY, 5000, 0)).searchParams.get("$select")!;
      expect(select.replace(/\bapplicant_business_name\b/, "company"), s.key).not.toMatch(/applicant|address|owner|description|latitude|longitude|location/i);
    }
  });

  it("asks only for the id, date, value, contractor and work-type columns, in a stable order", () => {
    const u = new URL(socrataPageUrl(city, TODAY, 5000, 2000));
    expect(u.origin + u.pathname).toBe(city.resourceUrl);
    expect(u.searchParams.get("$select")).toBe("permitnum,issueddate,estprojectcost,contractorname,permittype,workclass");
    expect(u.searchParams.get("$order")).toBe("permitnum");
    expect(u.searchParams.get("$limit")).toBe(String(SOCRATA_PAGE));
    expect(u.searchParams.get("$offset")).toBe("2000");
    const c = new URL(socrataCountUrl(city, TODAY, 5000));
    expect(c.searchParams.get("$select")).toBe("count(*) AS n");
  });

  it("turns rows into permits; the shared filter keeps businesses only", () => {
    const raws = socrataRawPermits(city, [
      { permitnum: "BP1", issueddate: "2026-11-02T00:00:00.000", estprojectcost: "250000", contractorname: "ACME BUILDERS LTD", permittype: "Commercial", workclass: "New", originaladdress: "1 Main St" },
    ]);
    expect(raws).toEqual([
      { source: "permits-lead-testville", id: "BP1", city: "Testville", province: "Alberta", issued: "2026-11-02T00:00:00.000", value: "250000", contractor: "ACME BUILDERS LTD", workType: "Commercial · New" },
    ]);
    expect(JSON.stringify(raws)).not.toContain("Main St");
  });

  it("pages until a short page, then folds the leads", async () => {
    const calls: string[] = [];
    const page = (n: number, from: number) =>
      Array.from({ length: n }, (_, i) => ({ permitnum: `BP${from + i}`, issueddate: "2026-10-01T00:00:00.000", estprojectcost: "9000", contractorname: i % 2 ? "JOHN SMITH" : "Acme Builders Ltd" }));
    vi.stubGlobal("fetch", async (u: string) => {
      calls.push(u);
      const url = new URL(u);
      if (url.searchParams.get("$select")?.startsWith("count")) return Response.json([{ n: "1500" }]);
      const offset = Number(url.searchParams.get("$offset"));
      return Response.json(offset === 0 ? page(SOCRATA_PAGE, 0) : page(500, SOCRATA_PAGE));
    });
    const r = await collectSocrataCity(city, TODAY, { delayMs: 0 });
    expect(r.serverCount).toBe(1500);
    expect(r.read).toBe(1500);
    expect(r.leads).toHaveLength(750); // the sole-proprietor names are dropped
    expect(r.requests).toBe(3);
    expect(calls).toHaveLength(3);
  });

  it("stops past its request cap instead of paging forever", async () => {
    vi.stubGlobal("fetch", async (u: string) =>
      new URL(u).searchParams.get("$select")?.startsWith("count")
        ? Response.json([{ n: "999999" }])
        : Response.json(Array.from({ length: SOCRATA_PAGE }, (_, i) => ({ permitnum: `X${i}` }))),
    );
    await expect(collectSocrataCity(city, TODAY, { delayMs: 0 })).rejects.toThrow(`more than ${SOCRATA_MAX_REQUESTS} requests`);
  });
});
