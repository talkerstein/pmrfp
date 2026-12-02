import { describe, expect, it, vi } from "vitest";
import { buildPostAgainPrefill, canPostAgain, type PostAgainSource } from "@/lib/pm-jobs/post-again";
import { readVpsOwnRfpForCopy } from "@/lib/d1/vps-rfp-copy";
import { sqliteD1 } from "./fixtures/sqlite-d1";
import pm from "@/i18n/messages/pm";

vi.mock("@/lib/d1/http-binding", () => ({ vpsAppDatabase: vi.fn() }));

const choices = {
  categories: [{ slug: "roofing" }, { slug: "hvac" }],
  regions: [{ slug: "toronto" }, { slug: "ottawa" }],
  propertyTypes: [{ slug: "condo" }],
};
const source: PostAgainSource = {
  title: "  Flat roof replacement, 40 King St  ",
  summary: "Replace the main roof membrane.",
  scope: "Tear off and replace 12,000 sq ft of modified bitumen.",
  requirements: "WSIB clearance. $5M liability.",
  submission_instructions: "Email a fixed price.",
  city: "Toronto",
  province: "Ontario",
  budget_min: "80000",
  budget_max: 120000,
  contact_name: "Dana Whitfield",
  contact_email: "dana@harbourpm.ca",
  contact_phone: "416-555-0100",
  contact_visibility: "public_contact",
  region_slug: "toronto",
  property_type_slug: "condo",
  categories: ["roofing", "roofing", "retired-trade"],
};
const NOTICE = pm.en.newRfp.againNotice;

describe("post again: the copy", () => {
  it("copies the job and leaves every date out", () => {
    const d = buildPostAgainPrefill(source, choices, NOTICE);
    expect(d).toEqual({
      title: "Flat roof replacement, 40 King St",
      summary: "Replace the main roof membrane.",
      scope: "Tear off and replace 12,000 sq ft of modified bitumen.",
      requirements: "WSIB clearance. $5M liability.",
      submissionInstructions: "Email a fixed price.",
      categories: ["roofing"],
      propertyType: "condo",
      regionSlug: "toronto",
      city: "Toronto",
      province: "Ontario",
      budgetMin: 80000,
      budgetMax: 120000,
      contactName: "Dana Whitfield",
      contactEmail: "dana@harbourpm.ca",
      contactPhone: "416-555-0100",
      contactVisibility: "public_contact",
      retenderNotice: expect.stringContaining("Flat roof replacement, 40 King St"),
    });
    // No timing of any kind, and nothing that would tie it to a contract or template.
    for (const key of ["deadline", "contractId", "templateSlug", "fromWriter", "desiredStartDate", "siteVisitDate", "questionDeadline"]) {
      expect(d).not.toHaveProperty(key);
    }
  });

  it("drops choices the form no longer offers and empty fields", () => {
    const d = buildPostAgainPrefill(
      { ...source, requirements: "  ", submission_instructions: null, city: null, province: "", budget_min: null, budget_max: 0,
        contact_name: null, contact_email: null, contact_phone: null, contact_visibility: "made_up",
        region_slug: "retired-region", property_type_slug: "retired-type", categories: ["retired-trade"] },
      choices, NOTICE);
    expect(d.categories).toEqual([]);
    for (const key of ["requirements", "submissionInstructions", "city", "province", "budgetMin", "budgetMax", "propertyType", "regionSlug",
      "contactName", "contactEmail", "contactPhone", "contactVisibility"]) {
      expect(d).not.toHaveProperty(key);
    }
    expect(d.title).toBe("Flat roof replacement, 40 King St");
  });

  it("keeps a very long title inside the form's limit", () => {
    expect(buildPostAgainPrefill({ ...source, title: "x".repeat(400) }, choices, NOTICE).title).toHaveLength(200);
  });

  it("is offered on plain RFPs, not sub-trade packages", () => {
    expect(canPostAgain({ source_type: "property_manager_direct" })).toBe(true);
    expect(canPostAgain({ source_type: null })).toBe(true);
    expect(canPostAgain({})).toBe(true);
    expect(canPostAgain({ source_type: "gc_package" })).toBe(false);
  });
});

const U1 = "11111111-1111-4111-8111-111111111111";
const U2 = "22222222-2222-4222-8222-222222222222";
const R1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const R2 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2";
const R3 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3";
const SCHEMA = `
  CREATE TABLE _customer_app_authority(id INTEGER PRIMARY KEY,mode TEXT);
  CREATE TABLE regions(id TEXT PRIMARY KEY,slug TEXT);
  CREATE TABLE property_types(id TEXT PRIMARY KEY,slug TEXT);
  CREATE TABLE trade_categories(id TEXT PRIMARY KEY,slug TEXT);
  CREATE TABLE rfp_categories(id TEXT PRIMARY KEY,rfp_id TEXT,category_id TEXT);
  CREATE TABLE rfp_posts(id TEXT PRIMARY KEY,title TEXT,summary TEXT,scope TEXT,requirements TEXT,submission_instructions TEXT,city TEXT,
    province TEXT,budget_min REAL,budget_max REAL,contact_name TEXT,contact_email TEXT,contact_phone TEXT,contact_visibility TEXT,
    region_id TEXT,property_type_id TEXT,posted_by_user_id TEXT,source_type TEXT,status TEXT,deadline TEXT,desired_start_date TEXT,
    site_visit_date TEXT,question_deadline TEXT,published_at TEXT,closed_at TEXT);
  INSERT INTO _customer_app_authority VALUES(1,'native-v1');
  INSERT INTO regions VALUES('reg','toronto');
  INSERT INTO property_types VALUES('pt','condo');
  INSERT INTO trade_categories VALUES('c1','roofing'),('c2','hvac');
  INSERT INTO rfp_posts VALUES('${R1}','Flat roof replacement','Summary','Scope','Reqs','How to respond','Toronto','Ontario',80000,120000,
    'Dana','dana@harbourpm.ca',NULL,'pmrfp_mediated','reg','pt','${U1}','property_manager_direct','closed','2026-06-30','2026-08-01',
    '2026-06-10T14:00:00Z','2026-06-20','2026-06-01T00:00:00Z','2026-07-01T00:00:00Z');
  INSERT INTO rfp_posts(id,title,summary,scope,posted_by_user_id,source_type,status,deadline) VALUES
    ('${R2}','Bare RFP','S','Sc','${U1}','property_manager_direct','published','2026-12-30'),
    ('${R3}','Drywall package','S','Sc','${U1}','gc_package','published','2026-12-30');
  INSERT INTO rfp_categories VALUES('x1','${R1}','c1'),('x2','${R1}','c2');
`;

describe("post again: reading the manager's own RFP", () => {
  it("returns the job without any of its dates, and only to its poster", async () => {
    const { db } = sqliteD1(SCHEMA);
    const row = await readVpsOwnRfpForCopy(U1, R1, db);
    expect(row).toMatchObject({ title: "Flat roof replacement", region_slug: "toronto", property_type_slug: "condo", budget_min: 80000,
      contact_name: "Dana", contact_visibility: "pmrfp_mediated" });
    expect([...(row?.categories ?? [])].sort()).toEqual(["hvac", "roofing"]);
    for (const key of ["deadline", "desired_start_date", "site_visit_date", "question_deadline", "published_at", "closed_at", "status", "id"]) {
      expect(row).not.toHaveProperty(key);
    }
    expect(await readVpsOwnRfpForCopy(U2, R1, db)).toBeNull();
  });

  it("handles an RFP with no trades, region or property type", async () => {
    const { db } = sqliteD1(SCHEMA);
    expect(await readVpsOwnRfpForCopy(U1, R2, db)).toMatchObject({ title: "Bare RFP", region_slug: null, property_type_slug: null, categories: [] });
  });

  it("refuses sub-trade packages and malformed ids, and writes nothing", async () => {
    const { sqlite, db } = sqliteD1(SCHEMA);
    expect(await readVpsOwnRfpForCopy(U1, R3, db)).toBeNull();
    expect(await readVpsOwnRfpForCopy(U1, "1 OR 1=1", db)).toBeNull();
    expect(await readVpsOwnRfpForCopy("nobody", R1, db)).toBeNull();
    await readVpsOwnRfpForCopy(U1, R1, db);
    expect(sqlite.prepare("SELECT count(*) AS n FROM rfp_posts").get()).toEqual({ n: 3 });
  });

  it("reads nothing unless this app is the one in charge of the data", async () => {
    const { sqlite, db } = sqliteD1(SCHEMA);
    sqlite.exec("UPDATE _customer_app_authority SET mode='supabase'");
    expect(await readVpsOwnRfpForCopy(U1, R1, db)).toBeNull();
  });
});

describe("post again copy", () => {
  it("has every string in English, French and Spanish", () => {
    for (const lang of ["en", "fr", "es"] as const) {
      expect(pm[lang].rfps.postAgain).toBeTruthy();
      expect(pm[lang].rfps.postAgainTitle).toBeTruthy();
      expect(pm[lang].newRfp.againDescription).toBeTruthy();
      expect(pm[lang].newRfp.againNotice).toContain("{title}");
    }
    expect(pm.fr.rfps.postAgain).not.toBe(pm.en.rfps.postAgain);
    expect(pm.es.rfps.postAgain).not.toBe(pm.en.rfps.postAgain);
  });
});
