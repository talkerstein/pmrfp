import { describe, expect, it } from "vitest";
import { buildReport, type PermitBatch } from "@/lib/property-intel/report";

const NOW = new Date("2026-11-29T12:00:00Z");
let id = 0;
const row = (num: string, over: Record<string, unknown> = {}) => ({
  _id: ++id, PERMIT_NUM: num, REVISION_NUM: "00", PERMIT_TYPE: "Non-Residential Building Permit", WORK: "Interior Alterations",
  STREET_NUM: "2", STREET_NAME: "ST CLAIR", STREET_TYPE: "AVE", STREET_DIRECTION: "W", GEO_ID: "871395",
  APPLICATION_DATE: "2015-01-10", ISSUED_DATE: "2015-03-01", COMPLETED_DATE: null, STATUS: "Permit Issued",
  DESCRIPTION: "Interior alterations to office floor", EST_CONST_COST: "50000", BUILDER_NAME: null, ...over,
});
const report = (rows: Record<string, unknown>[]) =>
  buildReport({
    query: "2 St Clair Ave W",
    parsed: null,
    resolution: { status: "not_found" },
    sources: [{ id: "toronto-permits-active", ok: true, rows: rows.length, total: rows.length, truncated: false, ms: 1, calls: 1, error: null }],
    permitBatches: [{ source: "toronto-permits-active", match: "geo_id", rows } as PermitBatch],
    applicationRows: [],
    applicationFilter: {},
    now: NOW,
  });

describe("report findings stay readable on a tower with dozens of jobs", () => {
  it("says large declared values once: the count and the largest", () => {
    const r = report([
      row("19 215781 BLD", { EST_CONST_COST: "12000000" }),
      row("22 243228 BLD", { EST_CONST_COST: "1250000" }),
      row("24 129185 BLD", { EST_CONST_COST: "1000000" }),
      row("24 100000 BLD", { EST_CONST_COST: "999999" }),
    ]);
    const large = r.findings.filter((f) => f.code === "large_value");
    expect(large).toHaveLength(1);
    expect(large[0].params).toMatchObject({ n: 3, permit: "19 215781 BLD", value: 12_000_000 });
    expect(large[0].evidence).toHaveLength(3);
  });

  it("asks about a long-open job once, not once per revision, and caps the list", () => {
    const rows = [
      row("16 114763 BLD", { ISSUED_DATE: "2016-05-01" }),
      row("16 114763 BLD", { REVISION_NUM: "01", ISSUED_DATE: "2017-02-01" }),
      ...["17 1", "18 2", "19 3", "20 4", "21 5", "22 6"].map((k, i) => row(`${k}0000 BLD`.replace(" ", " 1"), { ISSUED_DATE: `${2017 + i}-06-01` })),
    ];
    const r = report(rows);
    const long = r.findings.filter((f) => f.code === "q_long_open");
    expect(long).toHaveLength(5);
    expect(long[0].params).toMatchObject({ permit: "16 114763 BLD", years: 10 });
    expect(long[0].evidence).toHaveLength(2);
    expect(new Set(long.map((f) => f.params.permit)).size).toBe(5);
    const more = r.findings.find((f) => f.code === "q_long_open_more");
    expect(more?.params).toEqual({ n: 2 });
  });

  it("does not call a 2-year-old open permit long-open, nor a closed one", () => {
    const r = report([row("24 1 BLD", { ISSUED_DATE: "2024-12-01" }), row("15 2 BLD", { STATUS: "Closed", COMPLETED_DATE: "2016-01-01" })]);
    expect(r.findings.some((f) => f.code === "q_long_open")).toBe(false);
  });

  it("flags dormant and pending-cancellation permits as questions, with their row as evidence", () => {
    const r = report([row("18 5 BLD", { STATUS: "Closed - Dormant" }), row("19 6 BLD", { STATUS: "Pending Cancellation" })]);
    // Pending cancellation is still open at the City, so "who will close it" is asked too.
    expect(r.findings.filter((f) => f.kind === "question").map((f) => f.code).sort()).toEqual(["q_dormant", "q_open_at_sale", "q_pending_cancellation"]);
    for (const f of r.findings) expect(f.evidence.length).toBeGreaterThan(0);
  });

  it("says the absence out loud when nothing is on file", () => {
    const r = report([]);
    expect(r.summary.permits).toBe(0);
    expect(r.findings.map((f) => f.code)).toEqual(["q_no_permits"]);
    expect(r.findings[0].evidence).toEqual(["toronto-permits-active:query"]);
  });
});
