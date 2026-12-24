import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { RfpListItem } from "@/lib/data/types";

/**
 * The live server signs members in through D1 and has no Supabase keys. Pages
 * that asked only "is Supabase configured?" took that for demo mode and showed
 * Trade Pro prices, the CSV and Award Intelligence winners to everyone, and the
 * board told strangers "Full details unlocked" (Nov 27 to Dec 23, 2026).
 */
const h = vi.hoisted(() => {
  const amounts = [41_111, 52_222, 63_333, 74_444, 85_555, 96_666, 107_777, 118_888];
  const awards = amounts.map((amount, i) => ({
    slug: `snow-contract-${i}-nsa-w${i}`, title: `Snow contract ${i}`,
    summary: `Awarded 2026-1${i % 2}-0${i + 1} to ${i < 3 ? "Other Plowing Inc" : "Fixture Plowing Ltd"} (Town) — $${amount.toLocaleString("en-US")} CAD. Past public contract issued by Town of Fixture.`,
    categories: ["Snow Removal"], regionName: null, propertyTypeName: null, city: null, province: "Nova Scotia",
    deadline: `2026-1${i % 2}-0${i + 1}`, isDemo: false, photoUrls: [], status: "closed", sourceType: "public_source",
    publishedAt: `2026-1${i % 2}-0${i + 1}T00:00:00Z`, createdAt: "2026-01-01T00:00:00Z",
  }));
  const open = {
    slug: "fixture-snow-nsa-open-1", title: "Snow removal at Fixture Hall", summary: "Public tender from Town of Fixture, posted on Nova Scotia tenders.",
    categories: ["Snow Removal"], regionName: null, propertyTypeName: null, city: null, province: "Nova Scotia",
    deadline: "2099-01-01", isDemo: false, photoUrls: [], status: "open", sourceType: "public_source",
    publishedAt: "2026-12-01T00:00:00Z", createdAt: "2026-12-01T00:00:00Z",
  };
  return { board: [open, ...awards] as unknown as RfpListItem[], member: null as null | { hasTradeAccess: boolean; hasIntelAccess: boolean } };
});

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn, revalidatePath: vi.fn(), revalidateTag: vi.fn() }));
vi.mock("next/navigation", async (original) => ({ ...(await original<typeof import("next/navigation")>()), notFound: () => { throw new Error("notFound"); }, redirect: () => { throw new Error("redirect"); } }));
vi.mock("@/lib/access/access", async (original) => ({
  ...(await original<typeof import("@/lib/access/access")>()),
  getSession: async () => h.member,
  hasActiveTradeAccess: async () => h.member?.hasTradeAccess ?? false,
}));
vi.mock("@/lib/visitor-geo.server", () => ({ getVisitorCountry: async () => ({ country: "CA", province: "Nova Scotia" }), getVisitorMarket: async () => "CA" }));
vi.mock("@/lib/data/trade-city", async (original) => ({ ...(await original<typeof import("@/lib/data/trade-city")>()), listAllRfpsCached: async () => h.board }));
vi.mock("@/lib/data/rfps", async (original) => ({ ...(await original<typeof import("@/lib/data/rfps")>()), listRfps: async () => h.board, withPublicRfpPhotos: async (rows: RfpListItem[]) => rows }));
vi.mock("@/lib/data/rfp-counts", () => ({ getOpenRfpCounts: async () => ({ totalOpen: 1, regionMatchCount: 0 }) }));
vi.mock("@/lib/data/taxonomy", async (original) => ({
  ...(await original<typeof import("@/lib/data/taxonomy")>()),
  getCategories: async () => [{ id: "c1", slug: "snow-removal", name: "Snow Removal" }], getRegions: async () => [], getPropertyTypes: async () => [],
}));
vi.mock("@/lib/data/monthly-winners-load", async (original) => ({ ...(await original<typeof import("@/lib/data/monthly-winners-load")>()), torontoToday: () => "2026-12-23" }));
vi.mock("@/components/trial/gate-kit", () => ({ gateKit: async () => ({ offer: () => null, btn: () => <button>unlock</button> }) }));
vi.mock("@/components/v3/simple", () => ({
  SH2: ({ children }: { children?: React.ReactNode }) => <h2>{children}</h2>,
  SimplePage: ({ children }: { children?: React.ReactNode }) => <main>{children}</main>,
}));
// Async or client pieces around the numbers; none of them carries a price.
vi.mock("@/components/growth/digest-signup-block", () => ({ DigestSignupBlock: () => null }));
vi.mock("@/components/growth/bid-alert-box", () => ({ BidAlertBox: () => null }));
vi.mock("@/components/public/record-footer", () => ({ RecordFooter: () => null }));
vi.mock("@/components/sponsors/sponsor-slot", () => ({ SponsorSlot: () => null }));
vi.mock("@/components/ads/ad-slot", () => ({ AdSlot: () => null }));
vi.mock("@/components/public/refer-banner", () => ({ ReferBanner: () => null }));
vi.mock("@/components/public/email-capture", () => ({ EmailCapture: () => null }));
vi.mock("@/components/v3-pages/digest", () => ({ DigestBand: () => null }));
vi.mock("@/components/v3-pages/price", () => ({ PriceLine: () => null }));
vi.mock("@/components/v3-pages/submit-select", () => ({ SubmitSelect: ({ children }: { children?: React.ReactNode }) => <select>{children}</select> }));

const place = { lang: "en", trade: "snow-removal", province: "nova-scotia" };
const page = {
  benchmark: async (sp: Record<string, string> = {}) => renderToStaticMarkup(await (await import("@/app/[lang]/(v3)/benchmarks/[trade]/[province]/page")).default({ params: Promise.resolve(place), searchParams: Promise.resolve(sp) })),
  index: async (sp: Record<string, string> = {}) => renderToStaticMarkup(await (await import("@/app/[lang]/(v3)/benchmarks/page")).default({ params: Promise.resolve({ lang: "en" }), searchParams: Promise.resolve(sp) })),
  insights: async (sp: Record<string, string> = {}) => renderToStaticMarkup(await (await import("@/app/[lang]/(v3)/insights/[trade]/[province]/page")).default({ params: Promise.resolve(place), searchParams: Promise.resolve(sp) })),
  board: async () => renderToStaticMarkup(await (await import("@/app/[lang]/(v3)/rfps/page")).default({ params: Promise.resolve({ lang: "en" }), searchParams: Promise.resolve({ country: "ca" }) })),
  csv: async () => (await import("@/app/api/benchmarks/csv/route")).GET(new Request("https://pmrfp.com/api/benchmarks/csv?trade=snow-removal&province=nova-scotia")),
};

const KEYS = ["PMRFP_VPS_LIVE_AUTH", "NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY"] as const;
const before = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));
beforeAll(() => {
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
});
beforeEach(() => {
  process.env.PMRFP_VPS_LIVE_AUTH = "enabled";
  h.member = null;
});
afterAll(() => {
  for (const k of KEYS) if (before[k] === undefined) delete process.env[k]; else process.env[k] = before[k];
});

/** Every priced award in the fixture, as the pages print it. */
const PRICE = /41,111|52,222|63,333|74,444|85,555|96,666|107,777|118,888|\$(?:6|7|8)\dK/;
const pro = { hasTradeAccess: true, hasIntelAccess: false };
const free = { hasTradeAccess: false, hasIntelAccess: false };

describe("paid numbers on the live server", () => {
  it.each([["signed out", null], ["a free member", free]] as const)("%s: no range or median on a price page", async (_who, member) => {
    h.member = member;
    const html = await page.benchmark();
    expect(html).not.toMatch(/sold for between|25th percentile<\/td>/);
    expect(html).not.toContain('data-stat="range"');
    expect(html).not.toContain("/api/benchmarks/csv");
    expect(html).toContain("unlock");
  });

  it("signed out: not one price in the page, and ?view= opens nothing", async () => {
    expect(await page.benchmark()).not.toMatch(PRICE);
    expect(await page.benchmark({ view: "full" })).not.toMatch(PRICE);
  });

  it("Trade Pro: the range, the median and the file", async () => {
    h.member = pro;
    const html = await page.benchmark();
    expect(html).toContain('data-stat="range"');
    expect(html).toMatch(PRICE);
    expect(html).toContain("/api/benchmarks/csv");
  });

  it("the price list keeps its medians for Trade Pro", async () => {
    expect(await page.index()).not.toMatch(PRICE);
    h.member = pro;
    expect(await page.index()).toMatch(PRICE);
  });

  it("the file is for Trade Pro only", async () => {
    expect((await page.csv()).status).toBe(403);
    h.member = free;
    expect((await page.csv()).status).toBe(403);
    h.member = pro;
    const ok = await page.csv();
    expect(ok.status).toBe(200);
    expect(await ok.text()).toContain("41111");
  });

  it("market pages: the price band is Trade Pro, the usual winner is Award Intelligence", async () => {
    const BAND = "ran $60,555 CAD to $99,444 CAD"; // the middle half of the eight prices
    const out = await page.insights();
    expect(out).toContain("data-insight-locked");
    expect(out).not.toContain(BAND);
    expect(out).not.toContain("Fixture Plowing Ltd");
    h.member = pro;
    const paid = await page.insights();
    expect(paid).toContain(BAND);
    expect(paid).not.toContain("Fixture Plowing Ltd");
    h.member = { hasTradeAccess: true, hasIntelAccess: true };
    expect(await page.insights()).toContain("Fixture Plowing Ltd");
  });

  it("the board says what is locked, and only says 'unlocked' to Trade Pro", async () => {
    for (const member of [null, free]) {
      h.member = member;
      const html = await page.board();
      expect(html).toContain("Snow removal at Fixture Hall");
      expect(html).not.toContain("Full details unlocked");
      expect(html).toContain("vp-lockline");
    }
    h.member = pro;
    const html = await page.board();
    expect(html).toContain("Full details unlocked");
    expect(html).not.toContain("vp-lockline");
  });
});

describe("a local copy with no accounts (demo mode)", () => {
  it("still shows everything, so the pages can be worked on", async () => {
    delete process.env.PMRFP_VPS_LIVE_AUTH;
    expect(await page.benchmark()).toMatch(PRICE);
    expect(await page.benchmark({ view: "locked" })).not.toContain('data-stat="range"');
  });
});
