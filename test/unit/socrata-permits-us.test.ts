import { describe, expect, it } from "vitest";
import {
  SOCRATA_CITIES,
  SOCRATA_MAX_REQUESTS,
  SOCRATA_PAGE,
  socrataCity,
  socrataPageUrl,
  socrataRawPermits,
  socrataWhere,
  contactLabel,
} from "@/lib/open-data/socrata-permits";
import { foldPermits } from "@/lib/open-data/permits";
import { isUsState } from "@/lib/geo";

const TODAY = "2026-12-07";

// US cities (Rishon, Dec 7 2026: "US phase 1"). The state goes where the
// province goes; the site already tells the US from Canada by it (isUsState).
describe("US permit cities on the Socrata connector", () => {
  it("Seattle: building permits, public domain, the contractor company column", () => {
    const c = socrataCity("seattle")!;
    expect(c).toMatchObject({ city: "Seattle", province: "Washington", enabled: true, licenceChecked: true, source: "permits-lead-seattle" });
    expect(c.resourceUrl).toBe("https://data.seattle.gov/resource/76t5-zqzr.json");
    expect(c.fields).toEqual({
      id: "permitnum",
      issued: "issueddate",
      value: "estprojectcost",
      contractor: "contractorcompanyname",
      workType: ["permittypemapped", "permittypedesc", "permitclass"],
    });
    expect(c.licence).toBe("Public domain");
    expect(c.attribution).toMatch(/City of Seattle/);
  });

  it("Austin: issued construction permits, US government work, the contractor company column", () => {
    const c = socrataCity("austin")!;
    expect(c).toMatchObject({ city: "Austin", province: "Texas", enabled: true, licenceChecked: true, source: "permits-lead-austin" });
    expect(c.resourceUrl).toBe("https://data.austintexas.gov/resource/3syk-w9eu.json");
    expect(c.fields).toEqual({
      id: "permit_number",
      issued: "issue_date",
      value: "total_job_valuation",
      contractor: "contractor_company_name",
      workType: ["work_class", "permit_class_mapped"],
    });
    expect(c.attribution).toMatch(/City of Austin/);
  });

  it("Chicago stays off until the City's terms of use are read (its terms page refuses automated readers)", () => {
    const c = socrataCity("chicago")!;
    expect(c).toMatchObject({ city: "Chicago", province: "Illinois", enabled: false, licenceChecked: false, source: "permits-lead-chicago" });
    expect(c.resourceUrl).toBe("https://data.cityofchicago.org/resource/ydr8-5enu.json");
  });

  it("no city runs before its licence is checked", () => {
    for (const c of SOCRATA_CITIES) if (c.enabled) expect(c.licenceChecked, c.key).toBe(true);
  });

  it("every US city is in a US state, every other in a Canadian province", () => {
    const us = new Set(["seattle", "austin", "chicago"]);
    for (const c of SOCRATA_CITIES) expect(isUsState(c.province), c.key).toBe(us.has(c.key));
  });

  it("never asks for address, owner, applicant, phone or location columns", () => {
    for (const c of SOCRATA_CITIES) {
      const select = new URL(socrataPageUrl(c, TODAY, 5000, 0)).searchParams.get("$select")!;
      expect(select, c.key).not.toMatch(/applicant|address|owner|description|latitude|longitude|location|phone|zip|_city|_state|full_name/i);
    }
  });

  it("Seattle and Austin pages fit under the request cap", () => {
    // Dec 7, 2026 counts on the server: Seattle 1,046, Austin 1,611.
    for (const [key, n] of [["seattle", 1_046], ["austin", 1_611]] as const) {
      const c = socrataCity(key)!;
      expect(Math.ceil((n * 3) / SOCRATA_PAGE) + 1).toBeLessThanOrEqual(c.maxRequests ?? SOCRATA_MAX_REQUESTS);
    }
  });
});

describe("Austin: one lead per master project", () => {
  const c = socrataCity("austin")!;
  const row = (over: Record<string, unknown>) => ({
    permit_number: "2026-000001 BP", issue_date: "2026-06-08T00:00:00.000", total_job_valuation: "830000000",
    contractor_company_name: "Harvey-Cleary Builders ***MAIN", work_class: "New", permit_class_mapped: "Commercial",
    masterpermitnum: "M100", ...over,
  });

  it("folds a master project's permits into one lead at its largest value, not their sum", () => {
    // Dec 7, 2026: one $830M project repeats its whole valuation on every building permit.
    const raws = socrataRawPermits(c, [
      row({}),
      row({ permit_number: "2026-000002 BP", issue_date: "2026-05-01T00:00:00.000" }),
      row({ permit_number: "2026-000003 BP", total_job_valuation: "1000" }),
      row({ permit_number: "2026-000009 BP", masterpermitnum: null, total_job_valuation: "50000", contractor_company_name: "Cody Pools, Inc. **MAIN" }),
    ]);
    expect(raws).toHaveLength(2);
    expect(raws[0]).toMatchObject({ id: "M100", value: 830_000_000, issued: "2026-05-01T00:00:00.000", contractor: "Harvey-Cleary Builders" });
    expect(raws[1]).toMatchObject({ id: "2026-000009 BP", contractor: "Cody Pools, Inc." });
    expect(new URL(socrataPageUrl(c, TODAY, 5000, 0)).searchParams.get("$select")).toContain("masterpermitnum");
  });

  it("drops the City's account tags from company names", () => {
    const names = ["Window World **MAIN GC", "Joeris General Contractors***MAIN", "Davinci Pools**do Not Use", "Hank Heyns Company *Main", "Bartlett Cocke General Contractors (MAIN)"];
    expect(socrataRawPermits(c, names.map((n, i) => row({ masterpermitnum: null, permit_number: `P${i}`, contractor_company_name: n }))).map((r) => r.contractor))
      .toEqual(["Window World", "Joeris General Contractors", "Davinci Pools", "Hank Heyns Company", "Bartlett Cocke General Contractors"]);
  });
});

describe("estimates match the live dry runs (a run keeping over twice its estimate fails)", () => {
  it.each([
    // Dec 7, 2026, $5K+, since 2024-12-07: Seattle 1,046 on the server, 808 kept (238 not a business);
    // Austin 1,611 permits, 790 projects kept after grouping by master permit ($6.3B).
    ["seattle", 808],
    ["austin", 790],
  ] as const)("%s", (key, kept) => {
    const c = socrataCity(key)!;
    expect(c.estimatedRows).toBeGreaterThanOrEqual(kept);
    expect(c.estimatedRows).toBeLessThanOrEqual(kept * 1.8);
  });
});

describe("Chicago: the contractor is one of up to 15 numbered contacts", () => {
  const c = socrataCity("chicago")!;

  it("filters on the server to permits with a contractor contact that is not the owner", () => {
    const where = socrataWhere(c, TODAY, 5000);
    expect(where).toMatch(/^reported_cost >= 5000 AND issue_date >= '2024-12-07T00:00:00' AND \(/);
    expect(where).toContain("(contact_1_type like '%CONTRACTOR%' AND contact_1_type not like 'OWNER%')");
    expect(where).toContain("(contact_15_type like '%CONTRACTOR%' AND contact_15_type not like 'OWNER%')");
    expect(where).not.toContain("contact_16_");
  });

  it("asks for each contact's type and name only, never its city, state or zip", () => {
    const select = new URL(socrataPageUrl(c, TODAY, 5000, 0)).searchParams.get("$select")!.split(",");
    expect(select).toContain("contact_1_type");
    expect(select).toContain("contact_15_name");
    expect(select.filter((f) => f.startsWith("contact_"))).toHaveLength(30);
    expect(select.join(",")).not.toMatch(/_city|_state|_zipcode/);
  });

  it("picks the general contractor first, else the first trade contractor; never the owner", () => {
    const [gc, trade, owner, none] = socrataRawPermits(c, [
      {
        permit_: "100001", issue_date: "2026-11-02T00:00:00.000", reported_cost: "250000", permit_type: "PERMIT - RENOVATION/ALTERATION",
        contact_1_type: "OWNER", contact_1_name: "[person]",
        contact_2_type: "CONTRACTOR-ELECTRICAL", contact_2_name: "Bright Electric Inc",
        contact_3_type: "CONTRACTOR-GENERAL CONTRACTOR", contact_3_name: "Lakeside Builders LLC",
      },
      {
        permit_: "100002", issue_date: "2026-11-03T00:00:00.000", reported_cost: "40000", permit_type: "PERMIT – EXPRESS PERMIT PROGRAM",
        contact_1_type: "ARCHITECT", contact_1_name: "Design Co",
        contact_2_type: "MASON CONTRACTOR", contact_2_name: "Brick Works Corp",
        contact_3_type: "PLUMBING CONTRACTOR", contact_3_name: "Pipe Pros Inc",
      },
      {
        permit_: "100003", issue_date: "2026-11-04T00:00:00.000", reported_cost: "90000", permit_type: "PERMIT - NEW CONSTRUCTION",
        contact_1_type: "OWNER AS GENERAL CONTRACTOR", contact_1_name: "[person]",
      },
      { permit_: "100004", issue_date: "2026-11-04T00:00:00.000", reported_cost: "90000", permit_type: "PERMIT - SIGNS" },
    ]);
    expect(gc).toMatchObject({ id: "100001", contractor: "Lakeside Builders LLC", workType: "Renovation/Alteration · General contractor", province: "Illinois" });
    expect(trade).toMatchObject({ contractor: "Brick Works Corp", workType: "Express Permit Program · Mason contractor" });
    expect(owner.contractor).toBeNull();
    expect(none.contractor).toBeNull();
    const batch = foldPermits([gc, trade, owner, none], TODAY);
    expect(batch.leads.map((l) => l.contractor)).toEqual(["Lakeside Builders LLC", "Brick Works Corp"]);
  });

  it("names the contractor's trade in plain words", () => {
    expect(contactLabel("CONTRACTOR-GENERAL CONTRACTOR")).toBe("General contractor");
    expect(contactLabel("GENERAL CONTRACTOR")).toBe("General contractor");
    expect(contactLabel("CONTRACTOR-ELECTRICAL")).toBe("Electrical contractor");
    expect(contactLabel("ELECTRICAL CONTRACTOR")).toBe("Electrical contractor");
    expect(contactLabel("MASONRY CONTRACTOR")).toBe("Masonry contractor");
    expect(contactLabel("CONTRACTOR-ELEVATOR")).toBe("Elevator contractor");
  });
});
