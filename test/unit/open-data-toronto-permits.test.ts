import { afterEach, describe, expect, it, vi } from "vitest";
import {
  TORONTO_LEADS_ESTIMATED_ROWS,
  TORONTO_LEADS_PAGE,
  TORONTO_LEADS_SOURCE,
  collectTorontoPermitLeads,
  torontoLeadsBatch,
  torontoLeadsUrl,
} from "@/lib/open-data/toronto-permits";
import { OPEN_DATA_JOBS } from "@/lib/open-data/run";
import { PERMIT_CITIES } from "@/lib/open-data/load";
import { permitCityBySlug } from "@/lib/open-data/permit-pages";
import { attributionForSource } from "@/lib/open-data/sources";

const TODAY = "2026-12-07";
type Rec = Record<string, string | null>;
const rec = (over: Rec): Rec => ({
  PERMIT_NUM: "26 100001 BLD", REVISION_NUM: "00", ISSUED_DATE: "2026-11-02", EST_CONST_COST: "250,000",
  BUILDER_NAME: "Tridel Builders Inc", PERMIT_TYPE: "New Building", STRUCTURE_TYPE: "Apartment Building", WORK: "New Building", ...over,
});

describe("Toronto building permits: builder named on the permit (CKAN, newest first)", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("asks for newest-issued first, blanks last, and never for address or description columns", () => {
    const u = new URL(torontoLeadsUrl(32_000));
    expect(u.hostname).toBe("ckan0.cf.opendata.inter.prod-toronto.ca");
    expect(u.searchParams.get("sort")).toBe("ISSUED_DATE desc nulls last, _id asc");
    expect(u.searchParams.get("offset")).toBe("32000");
    expect(u.searchParams.get("limit")).toBe(String(TORONTO_LEADS_PAGE));
    expect(u.searchParams.get("fields")).not.toMatch(/STREET|POSTAL|GEO_ID|DESCRIPTION|USE/);
  });

  it("one lead per permit (latest revision), $5K+, 24 months, business builder only", () => {
    const b = torontoLeadsBatch([
      rec({}),
      rec({ REVISION_NUM: "01", EST_CONST_COST: "300000" }), // later revision of the same permit wins
      rec({ PERMIT_NUM: "26 100002 BLD", BUILDER_NAME: "" }), // no builder
      rec({ PERMIT_NUM: "26 100003 BLD", BUILDER_NAME: "John Smith" }), // a person
      rec({ PERMIT_NUM: "26 100004 BLD", EST_CONST_COST: "DO NOT UPDATE OR DELETE THIS INFO FIELD" }),
      rec({ PERMIT_NUM: "26 100005 BLD", EST_CONST_COST: "4,999" }),
      rec({ PERMIT_NUM: "24 100006 BLD", ISSUED_DATE: "2024-06-01" }),
    ], TODAY);
    expect(b.leads).toHaveLength(1);
    expect(b.leads[0]).toMatchObject({ source: TORONTO_LEADS_SOURCE, source_key: "26 100001 BLD", city: "Toronto", province: "Ontario", value_cad: 300000, work_type: "New Building · Apartment Building" });
    expect(b.noBuilder).toBe(1);
    expect(b.skipped).toMatchObject({ "not-a-business": 1, "no-value": 1, "below-min-value": 1, "too-old": 1 });
  });

  it("stops paging once a page reaches permits older than the window", async () => {
    const calls: string[] = [];
    vi.stubGlobal("fetch", async (u: string) => {
      calls.push(u);
      const offset = Number(new URL(u).searchParams.get("offset"));
      const page = Array.from({ length: offset === 0 ? TORONTO_LEADS_PAGE : 10 }, (_, i) =>
        rec({ PERMIT_NUM: `P${offset + i}`, ISSUED_DATE: offset === 0 ? "2026-10-01" : "2024-01-01" }));
      return Response.json({ success: true, result: { records: page } });
    });
    const r = await collectTorontoPermitLeads(TODAY, { delayMs: 0 });
    expect(calls).toHaveLength(2);
    expect(r.requests).toBe(2);
    expect(r.leads).toHaveLength(TORONTO_LEADS_PAGE);
  });

  it("is a weekly job with a page and the Toronto credit line", () => {
    expect(OPEN_DATA_JOBS.find((j) => j.key === TORONTO_LEADS_SOURCE)?.group).toBe("weekly");
    expect(PERMIT_CITIES.has("Toronto")).toBe(true);
    expect(permitCityBySlug("toronto")).toMatchObject({ city: "Toronto", province: "Ontario" });
    expect(attributionForSource(TORONTO_LEADS_SOURCE)).toBe("Contains information licensed under the Open Government Licence – Toronto.");
    // Live dry run 2026-12-07: 480 leads kept.
    expect(TORONTO_LEADS_ESTIMATED_ROWS).toBeGreaterThanOrEqual(480);
    expect(TORONTO_LEADS_ESTIMATED_ROWS).toBeLessThanOrEqual(480 * 1.8);
  });
});
