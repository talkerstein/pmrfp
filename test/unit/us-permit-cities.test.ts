import { describe, expect, it } from "vitest";
import { ARCGIS_CITIES, arcgisCity, rawPermits, whereClause } from "@/lib/open-data/arcgis-permits";
import { SOCRATA_CITIES, socrataCity, socrataRawPermits, socrataWhere } from "@/lib/open-data/socrata-permits";
import { foldPermits } from "@/lib/open-data/permits";
import { isUsState } from "@/lib/geo";
import { creditFor } from "@/lib/data-credits";

const TODAY = "2026-12-07";

// US phase 2 (Rishon, Dec 7 2026: "more US cities"). Hunted Dec 8 with a
// robots-first brief; only cities whose licence puts no condition on reuse
// beyond credit (or a stop-if-asked clause) are on.
const ARC = ["miami", "columbus", "minneapolis", "las-vegas", "raleigh", "miami-dade"];
const SOC = ["cincinnati", "baton-rouge", "new-york"];

describe("US phase 2 permit cities", () => {
  it("are on, licence read, in a U.S. state, each with its own source key", () => {
    for (const key of ARC) {
      const c = arcgisCity(key)!;
      expect(c, key).toBeDefined();
      expect(c).toMatchObject({ enabled: true, licenceChecked: true, source: `permits-lead-${key}` });
      expect(isUsState(c.province), key).toBe(true);
    }
    for (const key of SOC) {
      const c = socrataCity(key)!;
      expect(c, key).toBeDefined();
      expect(c).toMatchObject({ enabled: true, licenceChecked: true, source: `permits-lead-${key}` });
      expect(isUsState(c.province), key).toBe(true);
    }
  });

  it("every Canadian ArcGIS city stays in a province", () => {
    for (const c of ARCGIS_CITIES) expect(isUsState(c.province), c.key).toBe(ARC.includes(c.key));
  });

  it("each credit is translated, and Miami's names its CC BY 4.0 licence and publisher", () => {
    for (const c of [...ARC.map((k) => arcgisCity(k)!), ...SOC.map((k) => socrataCity(k)!)]) {
      const credit = creditFor(c.attribution);
      expect(credit, c.key).not.toBeNull();
      expect(credit!.fr, c.key).not.toBe(credit!.en);
    }
    expect(arcgisCity("miami")!.attribution).toMatch(/City of Miami.*Innovation and Technology.*CC BY 4\.0/);
  });

  it("reads only the last 90 days, so each run is about new work", () => {
    expect(whereClause(arcgisCity("columbus")!, TODAY, 5_000))
      .toBe("G3_VALUE_TTL >= 5000 AND ISSUED_DT >= timestamp '2026-09-08 00:00:00'");
    expect(socrataWhere(socrataCity("baton-rouge")!, TODAY, 5_000))
      .toBe("projectvalue >= 5000 AND issueddate >= '2026-09-08T00:00:00' AND contractorname IS NOT NULL");
  });

  it("compares a text value as a number (Miami's TotalCost, Cincinnati's estprojectcostdec)", () => {
    expect(whereClause(arcgisCity("miami")!, TODAY, 5_000))
      .toBe("CAST(TotalCost AS FLOAT) >= 5000 AND IssuedDate >= timestamp '2026-09-08 00:00:00'");
    expect(socrataWhere(socrataCity("cincinnati")!, TODAY, 5_000)).toMatch(/^estprojectcostdec::number >= 5000 AND /);
  });

  it("keeps the Canadian ArcGIS cities on their full 24-month window", () => {
    expect(whereClause(arcgisCity("kitchener")!, TODAY, 5_000)).toBe("CONSTRUCTION_VALUE >= 5000 AND ISSUE_DATE >= timestamp '2024-12-07 00:00:00'");
  });

  it("Cincinnati drops the quotes around a company name; Baton Rouge drops the person after ' - '", () => {
    const cin = socrataRawPermits(socrataCity("cincinnati")!, [
      { permitnum: "B2026-1", issueddate: "2026-12-01T00:00:00.000", estprojectcostdec: "250000", companyname: "\"Messer Construction Co.\"", permittypemapped: "Building", workclassmapped: "Alteration" },
    ]);
    expect(cin[0].contractor).toBe("Messer Construction Co.");
    const br = socrataRawPermits(socrataCity("baton-rouge")!, [
      { permitnumber: "BR-1", issueddate: "2026-12-01T00:00:00.000", projectvalue: "90000", contractorname: "Acme Roofing LLC - [person]", permittype: "Commercial", designation: "Alteration" },
    ]);
    expect(br[0].contractor).toBe("Acme Roofing LLC");
  });

  it("Las Vegas repeats a permit on several rows: one lead per permit", () => {
    const c = arcgisCity("las-vegas")!;
    const row = { APNO: "26-01234", ISSDTTM: Date.parse("2026-12-01T00:00:00Z"), DECLVLTN: 120000, APPLICANT: "Desert Builders LLC", APTYPE: "Com", WORKTYPE: "Tenant Improvement" };
    const leads = foldPermits(rawPermits(c, [{ attributes: row }, { attributes: { ...row } }, { attributes: { ...row } }]), TODAY).leads;
    expect(leads).toHaveLength(1);
    expect(leads[0]).toMatchObject({ city: "Las Vegas", province: "Nevada", contractor: "Desert Builders LLC" });
  });

  it("never shows a homeowner who pulled their own permit (Minneapolis and Las Vegas name the applicant)", () => {
    const c = arcgisCity("minneapolis")!;
    const base = { issueDate: Date.parse("2026-12-01T00:00:00Z"), permit_Value: 40000, permitType: "Res", workType: "Remodel", occupancyType: "1-2 Family" };
    const leads = foldPermits(rawPermits(c, [
      { attributes: { ...base, permitNumber: "BLD1", applicantName: "Jane Q Public" } },
      { attributes: { ...base, permitNumber: "BLD2", applicantName: "Owner" } },
      { attributes: { ...base, permitNumber: "BLD3", applicantName: "Northside Remodeling Inc" } },
    ]), TODAY).leads;
    expect(leads.map((l) => l.contractor)).toEqual(["Northside Remodeling Inc"]);
  });

  it("no new US city on Socrata changed a Canadian one", () => {
    for (const c of SOCRATA_CITIES) if (!["seattle", "austin", "chicago", ...SOC].includes(c.key)) expect(isUsState(c.province), c.key).toBe(false);
  });
});

// Rishon, Dec 8 2026: "NYC OK", "Miami dade perfect". NYC: the open-data law says use is
// unrestricted; Miami-Dade: no licence, only an "as is" note, carried in the credit.
describe("New York City and Miami-Dade County permits", () => {
  it("are on, licence read, in their state", () => {
    expect(socrataCity("new-york")).toMatchObject({ enabled: true, licenceChecked: true, source: "permits-lead-new-york", city: "New York", province: "New York" });
    expect(arcgisCity("miami-dade")).toMatchObject({ enabled: true, licenceChecked: true, source: "permits-lead-miami-dade", city: "Miami-Dade County", province: "Florida" });
  });

  it("NYC reads only first permits for real work, not renewals, sheds, scaffolds or fences", () => {
    expect(socrataWhere(socrataCity("new-york")!, TODAY, 5_000)).toBe(
      "estimated_job_costs::number >= 5000 AND issued_date >= '2026-09-08T00:00:00' AND applicant_business_name IS NOT NULL" +
        " AND (filing_reason = 'Initial Permit' AND work_type NOT IN ('Sidewalk Shed', 'Supported Scaffold', 'Construction Fence', 'Protection and Mechanical Methods', 'Curb Cut'))",
    );
  });

  it("Miami-Dade compares its text value as a number over the last 90 days, and skips typed-in values over $250M", () => {
    // Dec 8 dry run: $3.05B and two $580M rows (one a landscaping firm) were typos.
    expect(whereClause(arcgisCity("miami-dade")!, TODAY, 5_000))
      .toBe("CAST(EstimatedValue AS FLOAT) >= 5000 AND CAST(EstimatedValue AS FLOAT) <= 250000000 AND PermitIssuedDate >= timestamp '2026-09-08 00:00:00'" +
        // Trade sub-permits repeat the whole project's value (a fence firm at $114M): main permits only.
        " AND (MasterPermitNumber = '0000000000')");
    expect(whereClause(arcgisCity("columbus")!, TODAY, 5_000)).not.toMatch(/<=/);
  });

  it("NYC waits longer between retries: its portal answered 503 to most reads on Dec 8", () => {
    expect(socrataCity("new-york")).toMatchObject({ retries: 4, retryDelayMs: 20_000 });
  });

  it("Miami-Dade un-escapes commas and never shows an owner-builder", () => {
    const c = arcgisCity("miami-dade")!;
    const base = { PermitIssuedDate: "2026-12-01", EstimatedValue: "167430", PermitType: "BLDG", ResidentialCommercial: "C", ApplicationTypeDescription: "REPAIR" };
    const leads = foldPermits(rawPermits(c, [
      { attributes: { ...base, PermitNumber: "1", ContractorName: "BISCAYNE BUILDERS\, INC" } },
      { attributes: { ...base, PermitNumber: "2", ContractorName: "OWNER" } },
    ]), TODAY).leads;
    expect(leads.map((l) => l.contractor)).toEqual(["Biscayne Builders, Inc"]);
    expect(leads[0]).toMatchObject({ city: "Miami-Dade County", province: "Florida", issued_on: "2026-12-01" });
  });

  it("each credit is translated, and Miami-Dade's carries the County's as-is note", () => {
    for (const a of [socrataCity("new-york")!.attribution, arcgisCity("miami-dade")!.attribution]) {
      const credit = creditFor(a);
      expect(credit).not.toBeNull();
      expect(credit!.fr).not.toBe(credit!.en);
    }
    expect(arcgisCity("miami-dade")!.attribution).toMatch(/Miami-Dade County.*"as is"/);
  });
});
