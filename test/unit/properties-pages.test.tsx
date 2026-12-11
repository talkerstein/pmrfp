import { beforeEach, describe, expect, it, vi } from "vitest";
import { writeFileSync } from "node:fs";

vi.mock("server-only", () => ({}));
vi.mock("@/i18n/server", async () => {
  const { getDictionary } = await import("@/i18n/dictionaries");
  return {
    getLang: () => "en",
    setLangFrom: async () => "en",
    getT: (ns: string) => (getDictionary("en") as unknown as Record<string, unknown>)[ns],
  };
});
vi.mock("@/i18n/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a>,
}));

const S = vi.hoisted(() => ({
  demo: false,
  ready: true,
  org: { id: "00000000-0000-4000-8000-0000000000b1", name: "Harbour PM", organization_type: "property_manager" } as Record<string, unknown> | null,
  data: null as unknown,
  workspace: null as unknown,
}));
vi.mock("@/lib/access/access", () => ({
  isDemoMode: () => S.demo,
  requireRole: async () => ({ userId: "00000000-0000-4000-8000-0000000000a1", profile: { primary_role: "property_manager" }, organization: S.org }),
  getSession: async () => null,
}));
vi.mock("@/lib/visitor-geo.server", () => ({ getAccountGeo: async () => null }));
vi.mock("@/lib/properties/store", () => ({
  propertiesAvailable: async () => S.ready,
  loadCommandCentre: async () => S.data,
  loadProperty: async () => S.workspace,
}));
vi.mock("@/lib/properties/actions", () => {
  const noop = async () => ({});
  return Object.fromEntries([
    "createPropertyAction", "updatePropertyAction", "archivePropertyAction", "deletePropertyAction", "addVendorAction", "assignKnownVendorAction",
    "assignTrustedTradeAction", "removeVendorAction", "addTaskAction", "toggleTaskAction", "deleteTaskAction", "linkRecordsAction", "unlinkRecordAction",
  ].map((name) => [name, noop]));
});
vi.mock("@/lib/trusted/data", () => ({
  getMyTrustedList: async () => ({ ready: true, list: null, savedIds: [], trades: [{ organizationId: "00000000-0000-4000-8000-0000000000c9", note: null, vendor: { name: "Trusted Plumbing", categories: ["Plumbing"] } }] }),
}));
vi.mock("@/lib/data/taxonomy", () => ({ getCategories: async () => [{ slug: "plumbing", name: "Plumbing", icon: "x" }] }));

import { renderToStaticMarkup } from "react-dom/server";
import PropertiesPage from "@/app/[lang]/pm-dashboard/properties/page";
import PropertyPage from "@/app/[lang]/pm-dashboard/properties/[id]/page";
import BoardReportPage from "@/app/[lang]/pm-dashboard/properties/report/page";
import type { CommandData, PropertyWorkspace } from "@/lib/properties/store";
import type { PropertyRow } from "@/lib/properties/rules";

const PID = "00000000-0000-4000-8000-0000000000d1";
const params = Promise.resolve({ lang: "en", id: PID });
const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

const property: PropertyRow = {
  id: PID, organization_id: "o", name: "Harbour Tower", address: "120 Harbour St.", city: "Toronto", province: "Ontario", postal_code: "M5J 2N8",
  country: "CA", property_type: "condo", units: 212, notes: null, archived_at: null, created_at: "2026-01-01T00:00:00.000Z", updated_at: "2026-01-01T00:00:00.000Z",
};
const records = {
  contracts: [{ id: "k1", building_name: "Harbour Tower", building_address: null, service_detail: "Landscaping", vendor_name: "Green Co", vendor_email: null,
    trade_slug: null, start_date: day(-335), end_date: day(30), auto_renews: false, notice_days: 60, retender_rfp_id: null }],
  certificates: [{ id: "c1", vendor_name: "Lift Co", contact_email: null, vendor_organization_id: null, cert_type: "general_liability", expires_on: day(12) }],
  rfps: [], comparisons: [{ id: "b1", title: "Roofing quotes", building_name: null, building_address: null, bids: 3, awarded_at: null, awarded_company: null }],
  rosters: [],
};
const filled = (): CommandData => ({
  properties: [property],
  vendors: [{ id: "v1", property_id: PID, vendor_name: "Lift Co", trade_slug: null, service: "Elevator maintenance", contact_name: null, contact_email: null,
    contact_phone: null, vendor_organization_id: null, notes: null, created_at: "2026-01-01T00:00:00.000Z" }],
  tasks: [{ id: "t1", property_id: PID, title: "Annual fire inspection", details: null, kind: "inspection", priority: "high", status: "open", due_on: day(20),
    repeat_months: 12, vendor_id: null, completed_at: null, created_at: "2026-01-01T00:00:00.000Z" }],
  links: [],
  ...records,
});
const html = async (el: Promise<React.ReactNode>) => renderToStaticMarkup(<>{await el}</>);
/** Only for a person looking at the pages: PROPERTIES_PREVIEW_DIR=<folder> saves the rendered markup there. */
const preview = (name: string, out: string) => {
  if (process.env.PROPERTIES_PREVIEW_DIR) writeFileSync(`${process.env.PROPERTIES_PREVIEW_DIR}/${name}`, out);
};

beforeEach(() => {
  S.demo = false;
  S.ready = true;
  S.org = { id: "00000000-0000-4000-8000-0000000000b1", name: "Harbour PM", organization_type: "property_manager" };
  S.data = { properties: [], vendors: [], tasks: [], links: [], contracts: [], certificates: [], rfps: [], comparisons: [], rosters: [] };
  S.workspace = null;
});

describe("Command Centre page", () => {
  it("shows no buildings or numbers in demo mode", async () => {
    S.demo = true;
    const out = await html(PropertiesPage({ params, searchParams: Promise.resolve({}) }));
    expect(out).toContain("Sign in as a property manager to set up your properties.");
    expect(out).not.toContain("Properties managed");
    expect(out).not.toContain("Harbour Tower");
  });

  it("says it is being switched on before Dev's tables exist", async () => {
    S.ready = false;
    const out = await html(PropertiesPage({ params, searchParams: Promise.resolve({}) }));
    expect(out).toContain("Almost ready");
    expect(out).toContain("keep working as before");
  });

  it("asks for the company first", async () => {
    S.org = null;
    const out = await html(PropertiesPage({ params, searchParams: Promise.resolve({}) }));
    expect(out).toContain("Add your company first");
    expect(out).toContain('href="/onboarding"');
  });

  it("a new company sees what to do next, and every count is a real zero", async () => {
    const out = await html(PropertiesPage({ params, searchParams: Promise.resolve({}) }));
    expect(out).toContain("Add your first property");
    expect(out).toContain("Nothing needs you right now");
    expect(out).toContain('href="/pm-dashboard/properties/new"');
    expect(out).not.toContain("Board report"); // nothing to report on yet
  });

  it("lists the company's own buildings and what needs doing", async () => {
    S.data = filled();
    const out = await html(PropertiesPage({ params, searchParams: Promise.resolve({ m: "deleted" }) }));
    preview("command-centre.html", out);
    expect(out).toContain("Harbour Tower");
    expect(out).toContain("Lift Co: insurance certificate expires in 12 days");
    expect(out).toContain("Landscaping: renewal notice window is open, ends in 30 days");
    expect(out).toContain("Roofing quotes: bids ready to compare");
    expect(out).toContain("Not linked to a property yet");
    expect(out).toContain("Property deleted.");
    expect(out).toContain('href="/pm-dashboard/properties/report"');
  });
});

describe("property workspace", () => {
  it("says so when the property is not the company's", async () => {
    const out = await html(PropertyPage({ params, searchParams: Promise.resolve({}) }));
    expect(out).toContain("Property not found");
  });

  it("shows the building's vendors, tasks, records to link and history", async () => {
    S.workspace = {
      ...filled(), property, canAdmin: true,
      activity: [{ id: "a1", property_id: PID, user_id: "u", user_name: "Dana Smith", action: "vendor_assigned", subject: "Lift Co", record_type: null, created_at: "2026-12-01T12:00:00.000Z" }],
    } satisfies PropertyWorkspace;
    const out = await html(PropertyPage({ params, searchParams: Promise.resolve({ m: "vendorAssigned" }) }));
    preview("workspace.html", out);
    expect(out).toContain("Vendor assigned.");
    expect(out).toContain("Annual fire inspection");
    expect(out).toContain("Every year");
    expect(out).toContain("These look like they belong to Harbour Tower");
    expect(out).toContain('value="contract:k1"');
    expect(out).toContain("Insurance expires");
    expect(out).toContain("Trusted Plumbing");
    expect(out).toContain("Dana Smith");
    expect(out).toContain("assigned Lift Co");
  });

  it("an archived property takes no changes from the page", async () => {
    S.workspace = { ...filled(), property: { ...property, archived_at: "2026-12-01T00:00:00.000Z" }, canAdmin: false, activity: [] } satisfies PropertyWorkspace;
    const out = await html(PropertyPage({ params, searchParams: Promise.resolve({}) }));
    expect(out).toContain("This property is archived.");
    expect(out).not.toContain("Add a task");
    expect(out).not.toContain("Assign a vendor");
    expect(out).not.toContain(">Restore<"); // members cannot restore
  });
});

describe("board report", () => {
  it("prints real sections and says None. for empty ones", async () => {
    S.data = filled();
    const out = await html(BoardReportPage({ params, searchParams: Promise.resolve({ property: PID }) }));
    expect(out).toContain("Board report: Harbour Tower");
    expect(out).toContain("Harbour PM");
    expect(out).toContain("Annual fire inspection");
    expect(out).toContain("None.");
  });
});
