import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

/** /admin/search-pages: which place pages are in search, and why the others aren't. Synthetic data only. */

const h = vi.hoisted(() => ({ role: "admin", status: "active", roles: [] as string[], reads: 0, fail: false, combos: [] as object[], regions: [] as object[] }));

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  notFound: () => { throw new Error("404"); },
  redirect: () => { throw new Error("redirected"); },
  useParams: () => ({}),
}));
vi.mock("@/i18n/server", () => ({ setLangFrom: async () => "en", getLang: () => "en", getT: () => ({}) }));
vi.mock("@/lib/access/access", () => ({
  requireRole: async (roles: string[]) => {
    h.roles = roles;
    if (!roles.includes(h.role)) throw new Error("redirected");
    return { userId: "u1", profile: { primary_role: h.role, status: h.status } };
  },
}));
vi.mock("@/lib/d1/staging-config", async (original) => ({ ...(await original<object>()), isVpsLiveCustomerAuth: () => true }));
vi.mock("@/lib/data/trade-city", () => ({
  listQualifyingCombos: async () => { h.reads++; if (h.fail) throw new Error("board down"); return h.combos; },
}));
vi.mock("@/lib/data/region-pages", () => ({ listRegionPages: async () => { h.reads++; return h.regions; } }));

import AdminSearchPagesPage from "@/app/[lang]/admin/search-pages/page";
import type { RegionPage } from "@/lib/data/region-pages";
import type { TradeCityCombo } from "@/lib/data/trade-city";
import type { IndexDecision } from "@/lib/seo/place-pages";
import { REASON_TEXT, REPORT_ROWS, searchPagesReport } from "@/lib/seo/search-pages-report";

const place = (slug: string, name: string, country = "Canada") => ({ slug, name, province: null, country });
const TORONTO = place("toronto", "Toronto");
const VAUGHAN = place("vaughan", "Vaughan");
const TEXAS = place("us-texas", "Texas", "USA");
const combo = (region: ReturnType<typeof place>, index: IndexDecision, trade = "HVAC"): TradeCityCombo =>
  ({ category: { slug: trade.toLowerCase(), name: trade, icon: null }, region, vendorCount: 2, open: [], past: [], index });
const regionPage = (region: ReturnType<typeof place>, indexable: boolean): RegionPage =>
  ({ region, companies: 1, listings: indexable ? 4 : 1, index: { indexable, reason: indexable ? "own-tenders" : "too-little" } });

const KEPT: IndexDecision = { indexable: true, reason: "own-companies" };
const TWIN: IndexDecision = { indexable: false, reason: "same-list-as-another-place", sameAs: "toronto" };
const open = async () => renderToStaticMarkup(await AdminSearchPagesPage({ params: Promise.resolve({}) }));

beforeEach(() => {
  Object.assign(h, {
    role: "admin", status: "active", reads: 0, fail: false,
    combos: [combo(TORONTO, KEPT), combo(VAUGHAN, TWIN), combo(TEXAS, { indexable: false, reason: "province-companies-only" })],
    regions: [regionPage(TORONTO, true), regionPage(VAUGHAN, false), regionPage(TEXAS, false)],
  });
});

describe("the report", () => {
  it("counts each country apart, with the reason in plain words and the page that has the same content", () => {
    const ca = searchPagesReport(h.combos as TradeCityCombo[], h.regions as RegionPage[], "CA");
    expect([ca.tradePlaces.total, ca.tradePlaces.inSearch]).toEqual([2, 1]);
    expect(ca.tradePlaces.heldBack).toEqual([{
      path: "/trades/hvac/vaughan", trade: "HVAC", place: "Vaughan", companies: 2, open: 0, past: 0,
      why: REASON_TEXT["same-list-as-another-place"], same: { path: "/trades/hvac/toronto", place: "Toronto" },
    }]);
    expect(ca.reasons.map((r) => [r.reason, r.indexable, r.pages])).toEqual([["own-companies", true, 1], ["same-list-as-another-place", false, 1]]);
    expect([ca.regions.total, ca.regions.inSearch, ca.regions.heldBack.map((p) => p.region.slug)]).toEqual([2, 1, ["vaughan"]]);

    const us = searchPagesReport(h.combos as TradeCityCombo[], h.regions as RegionPage[], "US");
    expect([us.tradePlaces.total, us.tradePlaces.inSearch, us.tradePlaces.heldBack[0].same]).toEqual([1, 0, null]);
    expect(us.regions.heldBack.map((p) => p.region.slug)).toEqual(["us-texas"]);
  });

  it("does not call tenders a page's own when a smaller place may list the same ones", () => {
    // A province that adds one company to its city's tenders is listed for this reason too.
    expect(REASON_TEXT["own-tenders"]).toBe("At least 3 tenders or past contracts, and not just a copy of a smaller place's page");
  });
});

describe("the admin page", () => {
  it("shows both countries, the reasons and the links", async () => {
    const html = await open();
    expect(html.indexOf(">Canada</h2>")).toBeGreaterThan(-1);
    expect(html.indexOf(">United States</h2>")).toBeGreaterThan(html.indexOf(">Canada</h2>"));
    expect(html).toContain("HVAC in Vaughan");
    expect(html).toContain("has the same companies and tenders");
    for (const href of ["/trades/hvac/vaughan", "/trades/hvac/toronto", "/regions/vaughan", "/regions/us-texas"]) expect(html).toContain(`href="${href}"`);
    expect(html).not.toContain("Showing the first");
  });

  it("cuts a long table and says so", async () => {
    h.combos = Array.from({ length: REPORT_ROWS + 7 }, (_, i) => combo(place(`city-${i}`, `City ${i}`), TWIN));
    const html = await open();
    expect(html.match(/HVAC in City/g)).toHaveLength(REPORT_ROWS);
    expect(html).toContain("Showing the first 500 of 507.");
  });

  it("is for active admins and super admins, and reads nothing for anyone else", async () => {
    await open();
    expect(h.roles).toEqual(["admin", "super_admin"]);
    for (const [role, status] of [["trade", "active"], ["property_manager", "active"], ["admin", "suspended"]]) {
      Object.assign(h, { role, status, reads: 0 });
      await expect(open(), `${role} ${status}`).rejects.toThrow(/redirected|404/);
      expect(h.reads).toBe(0);
    }
  });

  it("says so when the board can't be read, instead of showing zeros", async () => {
    h.fail = true;
    const html = await open();
    expect(html).toContain("could not be read right now");
    expect(html).not.toContain("in the sitemap</div>");
  });
});
