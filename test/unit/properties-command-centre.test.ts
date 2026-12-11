import { describe, expect, it } from "vitest";
import {
  buildAttention, cleanPropertyInput, cleanTaskInput, cleanVendorInput, commandStats, knownVendors, nextDue, propertyCertificates,
  propertySummaries, suggestLinks,
  type CertificateRecord, type CommandInput, type ContractRecord, type PropertyRow, type TaskRow, type VendorRow,
} from "@/lib/properties/rules";
import { attentionText, whenText } from "@/components/properties/copy";
import { PM_NAV, pmNav } from "@/lib/site";
import { pickTabs } from "@/lib/pwa/tabs";
import messages from "@/i18n/messages/properties";

const TODAY = "2026-12-11";
const t = messages.en;

const property = (id: string, over: Partial<PropertyRow> = {}): PropertyRow => ({
  id, organization_id: "org", name: `Tower ${id}`, address: null, city: null, province: null, postal_code: null, country: "CA",
  property_type: null, units: null, notes: null, archived_at: null, created_at: "2026-01-01T00:00:00.000Z", updated_at: "2026-01-01T00:00:00.000Z", ...over,
});
const vendor = (id: string, property_id: string, over: Partial<VendorRow> = {}): VendorRow => ({
  id, property_id, vendor_name: `Vendor ${id}`, trade_slug: null, service: null, contact_name: null, contact_email: null, contact_phone: null,
  vendor_organization_id: null, notes: null, created_at: "2026-01-01T00:00:00.000Z", ...over,
});
const task = (id: string, property_id: string, over: Partial<TaskRow> = {}): TaskRow => ({
  id, property_id, title: `Task ${id}`, details: null, kind: "maintenance", priority: "normal", status: "open", due_on: null, repeat_months: 0,
  vendor_id: null, completed_at: null, created_at: "2026-01-01T00:00:00.000Z", ...over,
} as TaskRow);
const contract = (id: string, over: Partial<ContractRecord> = {}): ContractRecord => ({
  id, building_name: null, building_address: null, service_detail: `Contract ${id}`, vendor_name: null, vendor_email: null, trade_slug: null,
  start_date: null, end_date: null, auto_renews: false, notice_days: 60, retender_rfp_id: null, ...over,
});
const cert = (id: string, over: Partial<CertificateRecord> = {}): CertificateRecord => ({
  id, vendor_name: `Vendor ${id}`, contact_email: null, vendor_organization_id: null, cert_type: "general_liability", expires_on: null, ...over,
});
const empty = (over: Partial<CommandInput> = {}): CommandInput => ({
  today: TODAY, properties: [], vendors: [], tasks: [], links: [], contracts: [], certificates: [], rfps: [], comparisons: [], rosters: [], ...over,
});

describe("property form", () => {
  it("needs a name, and takes only real provinces, types and whole-number units", () => {
    expect(cleanPropertyInput({ name: "  " }, "CA")).toEqual({ ok: false, error: "name" });
    expect(cleanPropertyInput({ name: "Harbour", province: "Texas" }, "CA")).toEqual({ ok: false, error: "province" });
    expect(cleanPropertyInput({ name: "Harbour", province: "Texas" }, "US")).toMatchObject({ ok: true, value: { province: "Texas" } });
    expect(cleanPropertyInput({ name: "Harbour", property_type: "castle" }, "CA")).toEqual({ ok: false, error: "type" });
    expect(cleanPropertyInput({ name: "Harbour", units: "12.5" }, "CA")).toEqual({ ok: false, error: "units" });
    expect(cleanPropertyInput({ name: "  Harbour   Tower ", units: "1,200", postal_code: "m5v 2t6", property_type: "condo" }, "CA")).toEqual({
      ok: true,
      value: { name: "Harbour Tower", address: null, city: null, province: null, postal_code: "M5V 2T6", property_type: "condo", units: 1200, notes: null },
    });
  });

  it("checks a vendor's email and trade", () => {
    const trades = new Set(["plumbing"]);
    expect(cleanVendorInput({ vendor_name: "" }, trades)).toEqual({ ok: false, error: "vendorName" });
    expect(cleanVendorInput({ vendor_name: "Lift Co", contact_email: "not-an-email" }, trades)).toEqual({ ok: false, error: "email" });
    expect(cleanVendorInput({ vendor_name: "Lift Co", trade_slug: "wizardry" }, trades)).toEqual({ ok: false, error: "trade" });
    expect(cleanVendorInput({ vendor_name: "Lift Co", trade_slug: "plumbing", contact_email: "Ops@LiftCo.test" }, trades)).toMatchObject({
      ok: true, value: { vendor_name: "Lift Co", trade_slug: "plumbing", contact_email: "ops@liftco.test" },
    });
  });

  it("needs a due date to repeat, and only this property's vendors", () => {
    const vendors = new Set(["v1"]);
    expect(cleanTaskInput({ title: "Fire inspection", repeat_months: "12" }, vendors)).toEqual({ ok: false, error: "repeat" });
    expect(cleanTaskInput({ title: "Fire inspection", due_on: "2026-02-30" }, vendors)).toEqual({ ok: false, error: "due" });
    expect(cleanTaskInput({ title: "Fire inspection", vendor_id: "v9" }, vendors)).toEqual({ ok: false, error: "vendor" });
    expect(cleanTaskInput({ title: "Fire inspection", repeat_months: "2", due_on: "2026-12-20" }, vendors)).toEqual({ ok: false, error: "repeat" });
    expect(cleanTaskInput({ title: "Fire inspection", repeat_months: "12", due_on: "2026-12-20", vendor_id: "v1" }, vendors)).toEqual({
      ok: true,
      value: { title: "Fire inspection", details: null, kind: "maintenance", priority: "normal", due_on: "2026-12-20", repeat_months: 12, vendor_id: "v1" },
    });
  });

  it("schedules the next date of a repeating task only", () => {
    expect(nextDue("2026-12-20", 12)).toBe("2027-12-20");
    expect(nextDue("2026-12-20", 3)).toBe("2027-03-20");
    expect(nextDue("2026-12-20", 0)).toBeNull();
    expect(nextDue(null, 12)).toBeNull();
  });
});

describe("attention list", () => {
  it("is empty when the company has no records: nothing is made up", () => {
    expect(buildAttention(empty())).toEqual([]);
    expect(commandStats(empty(), [])).toEqual({ properties: 0, vendors: 0, renewals: 0, openTasks: 0, overdueTasks: 0, critical: 0 });
  });

  it("raises only what the records say, most urgent first", () => {
    const input = empty({
      properties: [property("p1"), property("p2", { archived_at: "2026-11-01T00:00:00.000Z" })],
      vendors: [
        vendor("v1", "p1", { vendor_name: "Lift Co", contact_email: "ops@liftco.test" }),
        vendor("v2", "p1", { vendor_name: "Snow Pros" }),
        vendor("v3", "p2", { vendor_name: "Archived Vendor" }),
      ],
      tasks: [
        task("t1", "p1", { title: "Boiler service", due_on: "2026-12-01" }),
        task("t2", "p1", { title: "Filter change", due_on: "2026-12-16" }),
        task("t3", "p1", { title: "Leak in unit 4", priority: "urgent" }),
        task("t4", "p1", { title: "Paint lobby", due_on: "2027-06-01" }),
        task("t5", "p1", { title: "Done already", due_on: "2026-11-01", status: "done" }),
        task("t6", "p2", { title: "Archived task", due_on: "2026-11-01" }),
      ],
      certificates: [
        cert("c1", { vendor_name: "Lift Co", contact_email: "ops@liftco.test", expires_on: "2026-12-30" }),
        cert("c2", { vendor_name: "Window Co", expires_on: "2026-11-30" }),
        cert("c3", { vendor_name: "Window Co", expires_on: "2027-11-30" }),
        cert("c4", { vendor_name: "Gone Co", expires_on: "2025-01-01" }),
      ],
      contracts: [
        contract("k1", { service_detail: "Landscaping", start_date: "2025-12-01", end_date: "2026-12-01" }),
        contract("k2", { service_detail: "Elevator", start_date: "2026-01-20", end_date: "2027-01-20" }),
        contract("k3", { service_detail: "Snow", start_date: "2025-12-01", end_date: "2026-12-01", retender_rfp_id: "r9" }),
        contract("k4", { service_detail: "Janitorial", start_date: "2026-06-01", end_date: "2027-06-01" }),
      ],
      rfps: [
        { id: "r1", title: "Roof repair", status: "published", deadline: "2026-12-14", exact_address: null, city: null, interests: 3 },
        { id: "r2", title: "Paving", status: "published", deadline: "2027-01-20", exact_address: null, city: null, interests: 0 },
      ],
      comparisons: [
        { id: "b1", title: "Roofing quotes", building_name: null, building_address: null, bids: 3, awarded_at: null, awarded_company: null },
        { id: "b2", title: "Awarded", building_name: null, building_address: null, bids: 3, awarded_at: "2026-12-01", awarded_company: "Roof Co" },
        { id: "b3", title: "One bid", building_name: null, building_address: null, bids: 1, awarded_at: null, awarded_company: null },
      ],
      links: [{ property_id: "p1", record_type: "contract", record_id: "k2" }],
    });
    const items = buildAttention(input);
    expect(items.map((i) => [i.kind, i.subject, i.severity, i.propertyIds])).toEqual([
      ["task_overdue", "Boiler service", "critical", ["p1"]],
      ["contract_ended", "Landscaping", "critical", []],
      ["task_due", "Filter change", "warning", ["p1"]],
      ["cert_expiring", "Lift Co", "warning", ["p1"]],
      ["contract_window", "Elevator", "warning", ["p1"]],
      ["task_urgent", "Leak in unit 4", "warning", ["p1"]],
      ["rfp_closing", "Roof repair", "info", []],
      ["no_roster", "", "info", ["p1"]],
      ["bids_to_compare", "Roofing quotes", "info", []],
      ["vendor_no_cert", "Snow Pros", "info", ["p1"]],
    ]);
    // c2 was replaced by c3, c4 is long expired and nobody uses it, k3 was re-tendered, k4 is not due, t4 is far off.
    expect(items.find((i) => i.kind === "rfp_closing")?.count).toBe(3);
    const stats = commandStats(input, items);
    expect(stats).toEqual({ properties: 1, vendors: 2, renewals: 1, openTasks: 4, overdueTasks: 1, critical: 2 });
    const [summary] = propertySummaries(input, items);
    expect(summary).toMatchObject({ id: "p1", vendors: 2, openTasks: 4, overdueTasks: 1, linked: 1, worst: "critical" });
  });

  it("puts a certificate on a property through its assigned vendor or an explicit link", () => {
    const vendors = [vendor("v1", "p1", { vendor_name: "Lift Co" })];
    const certs = [cert("c1", { vendor_name: "LIFT CO." }), cert("c2", { vendor_name: "Other" }), cert("c3", { vendor_name: "Linked" })];
    const links = [{ property_id: "p1", record_type: "certificate" as const, record_id: "c3" }];
    expect(propertyCertificates("p1", vendors, certs, links).map((c) => c.id)).toEqual(["c1", "c3"]);
  });
});

describe("linking the existing tools", () => {
  it("suggests the company's records that name the same building, never ones already linked", () => {
    const p = property("p1", { name: "Harbour Tower", address: "120 Harbour St." });
    const records = {
      contracts: [contract("k1", { building_name: "harbour tower" }), contract("k2", { building_address: "120 HARBOUR ST" }), contract("k3", { building_name: "Other" })],
      certificates: [cert("c1")],
      rfps: [{ id: "r1", title: "Roof", status: "published", deadline: null, exact_address: "120 Harbour St", city: null, interests: 0 }],
      comparisons: [{ id: "b1", title: "Quotes", building_name: "Harbour Tower", building_address: null, bids: 0, awarded_at: null, awarded_company: null }],
      rosters: [{ id: "x1", building_name: "Harbour  Tower", address: null }],
    };
    const links = [{ property_id: "p1", record_type: "contract" as const, record_id: "k2" }];
    expect(suggestLinks(p, records, links).map((s) => `${s.record_type}:${s.record_id}`)).toEqual(["contract:k1", "comparison:b1", "roster:x1", "rfp:r1"]);
  });

  it("offers vendors from contracts and certificates that are not assigned yet", () => {
    const vendors = [vendor("v1", "p1", { vendor_name: "Lift Co", contact_email: "ops@liftco.test" })];
    const records = {
      contracts: [contract("k1", { vendor_name: "Lift Co", vendor_email: "ops@liftco.test" }), contract("k2", { vendor_name: "Snow Pros", vendor_email: "snow@pros.test" })],
      certificates: [cert("c1", { vendor_name: "Snow Pros" }), cert("c2", { vendor_name: "Glass Co" })],
      rfps: [], comparisons: [], rosters: [],
    };
    expect(knownVendors("p1", vendors, records).map((v) => v.vendor_name)).toEqual(["Glass Co", "Snow Pros"]);
  });
});

describe("Command Centre wording", () => {
  it("says when in plain words", () => {
    expect([0, 1, -1, 5, -3, null].map((d) => whenText(d, t.when))).toEqual(["today", "tomorrow", "yesterday", "in 5 days", "3 days ago", ""]);
  });

  it("writes each attention line from the item alone", () => {
    const base = { key: "k", propertyIds: [] as string[], date: null, href: "/x" };
    expect(attentionText({ ...base, kind: "task_overdue", severity: "critical", subject: "Boiler", days: -10, count: null }, t))
      .toEqual({ text: "Boiler: overdue by 10 days", detail: null, cta: "Open task" });
    expect(attentionText({ ...base, kind: "rfp_closing", severity: "info", subject: "Roof", days: 1, count: 1 }, t))
      .toEqual({ text: "Roof: RFP closes tomorrow", detail: "1 company interested", cta: "See who's interested" });
    expect(attentionText({ ...base, kind: "no_roster", severity: "info", subject: "", days: null, count: 2 }, t))
      .toEqual({ text: "No after-hours roster", detail: "2 properties", cta: "Build a roster" });
  });

  it("has every string in French and Spanish", () => {
    const keys = (o: unknown, prefix = ""): string[] =>
      typeof o === "object" && o !== null ? Object.entries(o).flatMap(([k, v]) => keys(v, `${prefix}${k}.`)) : [prefix];
    expect(keys(messages.fr)).toEqual(keys(messages.en));
    expect(keys(messages.es)).toEqual(keys(messages.en));
  });
});

describe("menu", () => {
  it("adds Properties after Home only when switched on, and leaves the phone tabs alone", () => {
    expect(pmNav(false)).toBe(PM_NAV);
    const on = pmNav(true);
    expect(on.map((i) => i.href).slice(0, 3)).toEqual(["/pm-dashboard", "/pm-dashboard/properties", "/pm-dashboard/rfps"]);
    expect(on).toHaveLength(PM_NAV.length + 1);
    expect(pickTabs(on).map((i) => i.href)).toEqual(pickTabs(PM_NAV).map((i) => i.href));
  });
});
