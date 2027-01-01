import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import type { RfpListItem } from "@/lib/data/types";
import v3Pages from "@/i18n/messages/v3Pages";

/** The email boxes on /rfps sign people up for the weekly email, with the board's own filters filled in. */
type Seen = Record<string, unknown>;
const h = vi.hoisted(() => ({ board: [] as unknown[], access: false, session: null as object | null, long: [] as Record<string, unknown>[], short: [] as Record<string, unknown>[] }));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn, revalidatePath: vi.fn(), revalidateTag: vi.fn() }));
vi.mock("@/lib/access/access", async (original) => ({ ...(await original<object>()), getSession: async () => h.session, hasActiveTradeAccess: async () => h.access }));
vi.mock("@/lib/visitor-geo.server", () => ({ getVisitorCountry: async () => ({ country: "CA", province: "Ontario" }), getVisitorMarket: async () => "CA" }));
vi.mock("@/lib/data/trade-city", async (original) => ({ ...(await original<object>()), listAllRfpsCached: async () => h.board }));
vi.mock("@/lib/data/rfps", async (original) => ({ ...(await original<object>()), listRfps: async () => h.board, withPublicRfpPhotos: async (rows: RfpListItem[]) => rows }));
vi.mock("@/lib/data/rfp-counts", () => ({ getOpenRfpCounts: async () => ({ totalOpen: 1, regionMatchCount: 0 }) }));
vi.mock("@/lib/data/taxonomy", async (original) => ({
  ...(await original<object>()),
  getCategories: async () => [{ id: "c1", slug: "snow-removal", name: "Snow Removal" }],
  getRegions: async () => [
    { slug: "nova-scotia", name: "Nova Scotia", province: "Nova Scotia", country: "Canada" },
    { slug: "us-texas", name: "Texas", province: "Texas", country: "USA" },
    { slug: "united-states", name: "United States", province: null, country: "USA" },
    { slug: "canada", name: "Canada", province: null, country: "Canada" },
  ],
  getPropertyTypes: async () => [],
}));
vi.mock("@/components/growth/digest-signup-block", () => ({ DigestSignupBlock: (p: Seen) => { h.long.push(p); return <i data-box="long" />; } }));
vi.mock("@/components/growth/bid-alert-box", () => ({ BidAlertBox: (p: Seen) => { h.short.push(p); return <i data-box="short" />; } }));
vi.mock("@/components/sponsors/sponsor-slot", () => ({ SponsorSlot: () => null }));
vi.mock("@/components/ads/ad-slot", () => ({ AdSlot: () => null }));
vi.mock("@/components/public/refer-banner", () => ({ ReferBanner: () => null }));
vi.mock("@/components/v3-pages/price", () => ({ PriceLine: () => null }));
vi.mock("@/components/v3-pages/submit-select", () => ({ SubmitSelect: ({ children }: { children?: React.ReactNode }) => <select>{children}</select> }));

const open = {
  slug: "fixture-snow-nsa-open-1", title: "Snow removal at Fixture Hall", summary: "Public tender from Town of Fixture, posted on Nova Scotia tenders.",
  categories: ["Snow Removal"], regionName: null, propertyTypeName: null, city: null, province: "Nova Scotia",
  deadline: "2099-01-01", isDemo: false, photoUrls: [], status: "open", sourceType: "public_source",
  publishedAt: "2026-12-01T00:00:00Z", createdAt: "2026-12-01T00:00:00Z",
};
const board = async (sp: Record<string, string>) =>
  renderToStaticMarkup(await (await import("@/app/[lang]/(v3)/rfps/page")).default({ params: Promise.resolve({ lang: "en" }),searchParams: Promise.resolve(sp) }));

beforeEach(() => { Object.assign(h, { board: [open], access: false, session: null, long: [], short: [] }); });
afterEach(() => vi.unstubAllEnvs());

describe("the two boxes on the board", () => {
  it("carry the trade and the province picked on the page", async () => {
    await board({ category: "snow-removal", region: "nova-scotia" });
    expect(h.long).toHaveLength(1);
    expect(h.long[0]).toMatchObject({ source: "board", country: "CA", province: "Nova Scotia", trades: ["snow-removal"] });
    expect(h.short[0]).toMatchObject({ source: "board", country: "CA", province: "Nova Scotia", trades: ["snow-removal"] });
  });

  it("a U.S. view asks for a state, never a province", async () => {
    await board({ country: "us" });
    expect(h.long[0]).toMatchObject({ country: "US", province: undefined });
    expect(h.short[0]).toMatchObject({ country: "US", province: undefined });
    h.long = [];
    await board({ region: "us-texas" });
    expect(h.long[0]).toMatchObject({ country: "US", province: "Texas" });
  });

  it("both countries showing: the long form starts from the visitor's own country, the short one uses it", async () => {
    await board({ country: "all" });
    expect(h.long[0].country).toBeUndefined();
    expect(h.short[0].country).toBe("CA");
  });

  it.each([["united-states", "US"], ["canada", "CA"]])("a whole country picked as the area (%s): that country, not the visitor's", async (region, country) => {
    await board({ region });
    expect(h.long[0]).toMatchObject({ country, province: undefined });
    expect(h.short[0]).toMatchObject({ country, province: undefined });
  });

  it("the one-field box knows when the visitor is signed in, so it doesn't tell a member to create an account", async () => {
    await board({});
    expect(h.short[0].signedIn).toBe(false);
    h.short = [];
    h.session = { userId: "me" };
    await board({});
    expect(h.short[0].signedIn).toBe(true);
  });

  it("a Trade Pro member isn't offered the one-field box", async () => {
    h.access = true;
    await board({});
    expect(h.short).toEqual([]);
  });

  it("nothing on the page saves to the old regional waitlist", () => {
    expect(readFileSync("src/app/[lang]/(v3)/rfps/page.tsx", "utf8")).not.toMatch(/waitlist|EmailCapture|DigestBand/i);
  });
});

describe("nothing fits the filters", () => {
  it("the button goes to the sign-up box under it, and the sentence says the same", async () => {
    h.board = [];
    const html = await board({ category: "snow-removal" });
    const t = v3Pages.en.board.empty;
    expect(html).toContain(t.body);
    expect(html).toMatch(new RegExp(`<a href="#weekly-email"[^>]*>${t.email}</a>`));
    expect(html).toMatch(/<div id="weekly-email"[^>]*><i data-box="long"><\/i><\/div>/);
    expect(h.long).toHaveLength(1);
  });

  it("no promise to write when the next one is posted, or that every source is checked", () => {
    for (const l of ["en", "fr", "es"] as const) {
      expect(Object.values(v3Pages[l].board.empty).join(" ")).not.toMatch(/when one posts|send the next one|every source|chaque source|prochain qui correspond|cada fuente|próxima que coincida/i);
    }
  });
});
