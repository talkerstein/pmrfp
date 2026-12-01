import { describe, expect, it } from "vitest";
import { isOpenStage, stageOf } from "@/lib/property-intel/lifecycle";
import { tradeSignals } from "@/lib/property-intel/trades";
import { dedupePermits, projectKeyOf, scrubText, toApplication, toPermit } from "@/lib/property-intel/normalize";

describe("lifecycle: the City's status is kept, the stage only groups", () => {
  it("maps statuses seen live on 2026-11-29", () => {
    expect(stageOf("Permit Issued")).toBe("issued");
    expect(stageOf("Inspection")).toBe("inspection");
    expect(stageOf("Not Started")).toBe("application");
    expect(stageOf("Closed")).toBe("closed");
    expect(stageOf("Closed - Dormant")).toBe("dormant");
    expect(stageOf("Pending Cancellation")).toBe("pending_cancellation");
    expect(stageOf("  under   review ")).toBe("under_review");
  });
  it("never guesses an unseen status", () => {
    expect(stageOf("Open")).toBe("unknown");
    expect(stageOf("Something New")).toBe("unknown");
    expect(stageOf(null)).toBe("unknown");
    expect(isOpenStage("unknown")).toBe(true);
    expect(isOpenStage("closed")).toBe(false);
  });
});

describe("trade signals: explicit vs inferred, with reasons", () => {
  it("takes the trade from the City's structured permit type first", () => {
    const t = tradeSignals({ permitType: "Plumbing(PS)", work: "Building Permit Related(PS)", description: "Plumbing - new washroom" });
    expect(t[0]).toEqual({ slug: "plumbing", basis: "explicit", reason: "PERMIT_TYPE: Plumbing(PS)" });
    expect(t.filter((x) => x.slug === "plumbing")).toHaveLength(1);
  });
  it("respects negation", () => {
    const t = tradeSignals({ permitType: "Small Residential Projects", work: "Interior Alterations", description: "Interior alterations, no exterior alterations, no new windows" });
    expect(t.map((x) => x.slug)).not.toContain("glass-and-windows");
  });
  it("does not tag a pool as landscaping (no pool trade exists)", () => {
    const t = tradeSignals({ permitType: "New Houses", work: "New Building", description: "new house with outdoor swimming pool" });
    expect(t.map((x) => x.slug)).not.toContain("landscaping");
  });
  it("does not turn the materials of a building being demolished into trade work", () => {
    const t = tradeSignals({ permitType: "Demolition Folder (DM)", work: "Demolition", description: "Proposal to demolish 2 storey brick house." });
    expect(t).toEqual([{ slug: "demolition", basis: "explicit", reason: "PERMIT_TYPE: Demolition Folder (DM)" }]);
  });
});

const base = {
  _id: 1, PERMIT_NUM: "26 234799 BLD", REVISION_NUM: "00", PERMIT_TYPE: "New Houses", WORK: "New Building", STREET_NUM: "5",
  STREET_NAME: "STRATHEDEN", STREET_TYPE: "RD", STREET_DIRECTION: " ", GEO_ID: "565995", APPLICATION_DATE: "2026-09-09",
  ISSUED_DATE: "2026-09-24", COMPLETED_DATE: null, STATUS: "Permit Issued", DESCRIPTION: "New house", EST_CONST_COST: "2500000",
  BUILDER_NAME: null,
};

describe("normalize: one City row -> one record, nothing invented", () => {
  it("reads the placeholder the City puts in the cost field as no value", () => {
    expect(toPermit({ ...base, EST_CONST_COST: "DO NOT UPDATE OR DELETE THIS INFO FIELD" }, "toronto-permits-active", "geo_id")?.estCostCad).toBeNull();
    expect(toPermit({ ...base, EST_CONST_COST: "0" }, "toronto-permits-active", "geo_id")?.estCostCad).toBeNull();
    expect(toPermit(base, "toronto-permits-active", "geo_id")?.estCostCad).toBe(2_500_000);
  });
  it("shows a business builder and withholds a person", () => {
    const biz = toPermit({ ...base, BUILDER_NAME: "EXAMPLE CONSTRUCTION LTD" }, "toronto-permits-active", "geo_id");
    expect(biz?.builder).toBe("Example Construction Ltd");
    expect(biz?.builderWithheld).toBe(false);
    const person = toPermit({ ...base, BUILDER_NAME: "JANE Q SAMPLE" }, "toronto-permits-active", "geo_id");
    expect(person?.builder).toBeNull();
    expect(person?.builderWithheld).toBe(true);
    expect(JSON.stringify(person)).not.toContain("JANE");
  });
  it("removes e-mail addresses and phone numbers from free text", () => {
    expect(scrubText("call 416-555-0199 or jo@example.com for access")).toBe("call [phone removed] or [email removed] for access");
    expect(scrubText("x".repeat(700))?.length).toBe(600);
  });
  it("groups a job's permits by the City application number", () => {
    expect(projectKeyOf("26 234799 BLD")).toBe("26 234799");
    expect(projectKeyOf("26 234799 HVA")).toBe("26 234799");
    expect(projectKeyOf("odd format")).toBe("odd format");
  });
  it("keeps one record per permit + revision; the cleared copy wins and both routes are kept", () => {
    const a = toPermit(base, "toronto-permits-active", "geo_id")!;
    const s = toPermit(base, "toronto-permits-active", "street_address")!;
    const c = toPermit({ ...base, _id: 9, STATUS: "Closed", COMPLETED_DATE: "2026-11-28" }, "toronto-permits-cleared", "street_address")!;
    const out = dedupePermits([a, s, c]);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ source: "toronto-permits-cleared", stage: "closed", alsoIn: "toronto-permits-active", match: "geo_id" });
    expect(out[0].matchedBy).toEqual(["geo_id", "street_address"]);
  });
  it("never links out of the City's own application site", () => {
    const app = toApplication({ _id: 3, "APPLICATION#": "25 1 STE 07 SA", APPLICATION_TYPE: "SA", STATUS: "Under Review ", APPLICATION_URL: "https://evil.example/x" });
    expect(app?.url).toBeNull();
    expect(app?.open).toBe(true);
    const city = toApplication({ _id: 4, "APPLICATION#": "15 2 STE 31 SA", APPLICATION_TYPE: "SA", STATUS: "Closed", APPLICATION_URL: "http://app.toronto.ca/AIC/index.do?folderRsn=x" });
    expect(city?.url).toContain("app.toronto.ca");
    expect(city?.open).toBe(false);
  });
});
