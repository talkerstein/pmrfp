import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * /api/major-projects/<project>/viewer: who gets the Trade Pro fields, and who
 * is offered Trade Pro. It is for trade and supplier accounts that don't
 * already pay for it; nobody else gets a button that leads nowhere.
 */
const h = vi.hoisted(() => ({ session: null as object | null, trials: true }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/access/access", () => ({ getSession: async () => h.session }));
vi.mock("@/lib/data/trade-city", () => ({ listAllRfpsCached: async () => [] }));
vi.mock("@/lib/data/taxonomy", () => ({ getCategories: async () => [] }));
vi.mock("@/lib/entitlement/server", () => ({ trialsOpen: async () => h.trials }));
vi.mock("@/lib/major-projects/data", () => ({
  getMajorProject: async () => ({ id: "p1", slug: "harbour-tower", name: "Harbour Tower", province: "Ontario", city: "Toronto", tradesNeeded: [], sources: [] }),
  getProjectProFields: async () => ({ generalContractor: "Fixture Builders", bidListUrl: null, bidRoute: "Call the office" }),
}));

import { GET } from "@/app/api/major-projects/[slug]/viewer/route";

const ask = async () => (await GET(new Request("https://example.invalid/"), { params: Promise.resolve({ slug: "harbour-tower" }) })).json();
const account = (role: string, org: string | null, over: object = {}) => ({
  userId: "u", hasTradeAccess: false, paid: false, trial: { status: "none" },
  profile: { primary_role: role, onboarding_completed: true, status: "active" },
  organization: org && { organization_type: org, status: "active", profile_status: "approved", risk_flagged: false },
  ...over,
});

beforeEach(() => { h.session = null; h.trials = true; });

describe("the project page's answer for whoever is looking", () => {
  it("signed out: nothing at all", async () => {
    expect(await ask()).toEqual({ signedIn: false });
  });

  it("a free trade company can start its trial, and does not get the Trade Pro fields", async () => {
    h.session = account("trade", "trade_company");
    expect(await ask()).toMatchObject({ signedIn: true, pro: null, offer: { mode: "trial" } });
    h.trials = false;
    expect((await ask()).offer).toMatchObject({ mode: "paid", href: expect.stringContaining("/dashboard/billing") });
  });

  it("a paying member gets the fields and is not asked to buy again", async () => {
    h.session = account("trade", "trade_company", { paid: true, hasTradeAccess: true });
    const a = await ask();
    expect(a.pro.generalContractor).toBe("Fixture Builders");
    expect(a.offer).toBeNull();
  });

  it("a company on a trial is still offered the plan", async () => {
    h.session = account("trade", "trade_company", { hasTradeAccess: true, trial: { status: "active", startedAt: "2026-12-30T00:00:00Z", endsAt: "2027-01-13T00:00:00Z", daysLeft: 12 } });
    expect((await ask()).offer).toMatchObject({ mode: "paid" });
  });

  it("a just-looking account is sent to list its company first, trial or not", async () => {
    for (const trials of [true, false]) {
      h.trials = trials;
      h.session = account("visitor", null);
      expect(await ask()).toMatchObject({ signedIn: true, pro: null, offer: { mode: "paid", href: "/account/list-business" } });
    }
  });

  it("a property manager and a public buyer get no Trade Pro button", async () => {
    for (const [role, org] of [["property_manager", "property_manager"], ["public_buyer", "public_buyer"]] as const) {
      h.session = account(role, org);
      const a = await ask();
      expect(a.signedIn, role).toBe(true);
      expect(a.pro, role).toBeNull();
      expect(a.offer, role).toBeNull();
    }
  });
});
