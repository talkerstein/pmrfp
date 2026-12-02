import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { adminLeadLink, leadEmail, leadFacts, qualifyLead, type LeadRecord } from "@/lib/registration/lead";
import { personNameSchema, validPersonName } from "@/lib/registration/person-name";

// Synthetic fixtures only (spec 10.2 / 10.3): fictional people, example.com domains.
const TRADE_ID = "6f1c2b9e-1d2a-4c3b-8e4f-5a6b7c8d9e01";
const SUPPLIER_ID = "6f1c2b9e-1d2a-4c3b-8e4f-5a6b7c8d9e02";
const BASE = "https://pmrfp.example";

function trade(over: Partial<LeadRecord> = {}): LeadRecord {
  return {
    userId: TRADE_ID, email: "alex@example.com", emailVerified: true, fullName: "Alex Morgan",
    role: "trade", buyerKind: null, company: "Example Electrical",
    categories: [{ slug: "electrical", name: "Electrical" }], regions: [{ slug: "york-region", name: "York Region" }],
    city: "Vaughan", province: "ON", country: "Canada", website: null, phone: null,
    listingStatus: "approved", source: "Google (organic)", marketingConsent: false, method: "email",
    onboardingCompleted: true, ...over,
  };
}

function supplier(over: Partial<LeadRecord> = {}): LeadRecord {
  return trade({
    userId: SUPPLIER_ID, email: "jordan@example.com", fullName: "Jordan Lee", role: "supplier", company: "Example Supply Co.",
    categories: [{ slug: "plumbing", name: "Plumbing" }, { slug: "hvac", name: "HVAC" }], regions: [{ slug: "ontario", name: "Ontario" }],
    city: null, province: "ON", source: "Referral", method: "google", ...over,
  });
}

describe("person name", () => {
  it("keeps real names, including accents, apostrophes and non-Latin scripts", () => {
    for (const name of ["Alex Morgan", "Zoë D'Arcy-Lévesque", "Nguyễn Văn An", "李明", "Ana María de la Cruz"]) {
      expect(validPersonName(name)).toBe(name);
    }
  });
  it("collapses spaces and never accepts an email, a web address, digits only or control characters", () => {
    expect(validPersonName("  Alex   Morgan ")).toBe("Alex Morgan");
    for (const bad of ["", " ", "A", "alex@example.com", "https://example.com", "www.example.com", "12345", "Alex\u0000Morgan", "x".repeat(121)]) {
      expect(validPersonName(bad)).toBeNull();
    }
    expect(personNameSchema.safeParse("").error?.issues[0]?.message).toBe("Your name is required");
  });
});

describe("qualifyLead", () => {
  it("qualifies a verified, complete trade and supplier", () => {
    expect(qualifyLead(trade())).toEqual({ stage: "qualified", missing: [] });
    expect(qualifyLead(supplier())).toEqual({ stage: "qualified", missing: [] });
  });
  it("keeps a complete but unverified account pending, and a verified but incomplete one pending", () => {
    expect(qualifyLead(trade({ emailVerified: false }))).toEqual({ stage: "pending", missing: ["verified_email"] });
    expect(qualifyLead(trade({ emailVerified: null }))).toMatchObject({ stage: "pending", missing: ["verified_email"] });
    expect(qualifyLead(trade({ fullName: "", categories: [], regions: [] })).missing).toEqual(["name", "category", "region"]);
  });
  it("never treats an email address typed as a name as a name", () => {
    expect(qualifyLead(trade({ fullName: "alex@example.com" })).missing).toEqual(["name"]);
  });
  it("sends a listing held or rejected by the spam check to review, not qualified", () => {
    expect(qualifyLead(trade({ listingStatus: "pending_review" })).stage).toBe("review");
    expect(qualifyLead(supplier({ listingStatus: "rejected" })).stage).toBe("review");
  });
  it("lets a landlord qualify without a company name, but not without a province", () => {
    const landlord = trade({ role: "property_manager", buyerKind: "landlord", company: null, categories: [], regions: [] });
    expect(qualifyLead(landlord).stage).toBe("qualified");
    expect(qualifyLead({ ...landlord, province: null }).missing).toEqual(["province"]);
    expect(qualifyLead({ ...landlord, buyerKind: null }).missing).toEqual(["company"]);
  });
  it("does not treat browsing accounts or job seekers as business leads", () => {
    expect(qualifyLead(trade({ role: "visitor" })).stage).toBe("not_applicable");
    expect(qualifyLead(trade({ role: "talent" })).stage).toBe("not_applicable");
  });
});

describe("lead email", () => {
  it("synthetic trade lead: name, company, trade, market, verified, exact link", () => {
    const email = leadEmail(trade(), qualifyLead(trade()), BASE);
    expect(email.subject).toBe("[PMRFP] New qualified trade lead | Electrical | Vaughan, ON");
    expect(email.link).toBe(`${BASE}/admin/users/${TRADE_ID}`);
    expect(email.text).toContain("Alex Morgan — Example Electrical");
    expect(email.text).toContain("Trades: Electrical");
    expect(email.text).toContain("Service regions: York Region");
    expect(email.text).toContain("Email: alex@example.com (verified)");
    expect(email.text).toContain("Objective: Not collected yet");
    expect(email.text).toContain(`Open this lead: ${BASE}/admin/users/${TRADE_ID}`);
    expect(email.text).not.toContain("(not given)");
  });

  it("synthetic supplier lead: product categories and sales markets, not installer wording", () => {
    const email = leadEmail(supplier(), qualifyLead(supplier()), BASE);
    expect(email.subject).toBe("[PMRFP] New qualified supplier | Plumbing +1 | ON");
    expect(email.text).toContain("Product categories: Plumbing, HVAC");
    expect(email.text).toContain("Sales markets: Ontario");
    expect(email.text).toContain("Sign-up method: Google");
    expect(email.text).not.toContain("Trades:");
  });

  it("a pending account says so in the subject, lists what is missing and links to the pending list without an id", () => {
    const lead = trade({ userId: "", emailVerified: false, fullName: null, company: null, categories: [], regions: [], onboardingCompleted: false, listingStatus: null, city: null, province: null, country: null });
    const email = leadEmail(lead, qualifyLead(lead), BASE);
    expect(email.subject).toBe("[PMRFP] Registration pending | Trade contractor | Email not verified");
    expect(email.text).toContain("Name: Not provided");
    expect(email.text).toContain("Missing: email not verified; person's name; account setup not finished; company name; trade or product category; service region");
    expect(email.link).toBe(`${BASE}/admin/users?stage=pending`);
    expect(email.cta).toBe("Open pending registration");
  });

  it("escapes what people typed and keeps the subject on one line", () => {
    const hostile = trade({
      fullName: "Eve <script>alert(1)</script>",
      company: "Acme\r\nBcc: victim@example.com",
      website: "javascript:alert(1)",
      categories: [{ slug: "x", name: "<img src=x onerror=alert(1)>" }],
    });
    const email = leadEmail(hostile, qualifyLead(hostile), BASE);
    expect(email.subject).not.toMatch(/[\r\n]/);
    expect(email.bodyHtml).not.toContain("<script>");
    expect(email.bodyHtml).not.toContain("<img");
    expect(email.bodyHtml).toContain("&lt;script&gt;");
    expect(email.bodyHtml).not.toContain('href="javascript');
    expect(email.text).not.toMatch(/Acme\r?\nBcc/);
  });

  it("caps very long Unicode names without breaking characters", () => {
    const long = trade({ fullName: "Ł".repeat(119), company: "🏗️".repeat(300) });
    const facts = leadFacts(long, qualifyLead(long));
    const company = facts.rows.find(([k]) => k === "Company")![1];
    expect(Array.from(company).length).toBeLessThanOrEqual(200);
    expect(company.endsWith("…")).toBe(true);
    expect(company.includes(String.fromCharCode(0xfffd))).toBe(false);
  });

  it("HTML and text carry the same facts", () => {
    const email = leadEmail(supplier(), qualifyLead(supplier()), BASE);
    for (const line of email.text.split("\n").filter((l) => l.includes(": ") && !l.startsWith("Open"))) {
      const [, value] = line.split(/: (.*)/);
      expect(email.bodyHtml).toContain(value.replace(/&/g, "&amp;").replace(/'/g, "&#39;"));
    }
  });
});

describe("adminLeadLink", () => {
  it("links to the exact record only for a real id", () => {
    expect(adminLeadLink("https://pmrfp.example/", TRADE_ID.toUpperCase())).toBe(`https://pmrfp.example/admin/users/${TRADE_ID}`);
    expect(adminLeadLink(BASE, "../../evil")).toBe(`${BASE}/admin/users?stage=pending`);
    expect(adminLeadLink(BASE, null)).toBe(`${BASE}/admin/users?stage=pending`);
  });
});
