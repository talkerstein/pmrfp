import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * On the live site each of these is a trip to the database. The home once made
 * them one after another, which kept every visitor waiting about 0.7 seconds
 * (Dec 22, 2026). So: every read starts before the first one comes back.
 */
const h = vi.hoisted(() => {
  const log: string[] = [];
  const read = <T,>(name: string, value: T) => async (...args: unknown[]) => {
    const what = args.length && args[0] && typeof args[0] === "object" ? `${name} ${JSON.stringify(args[0])}` : name;
    log.push(`start ${what}`);
    await new Promise((r) => setTimeout(r, 15));
    log.push(`end ${what}`);
    return value;
  };
  return { log, read, session: null as null | { userId: string; profile: { primary_role: string } } };
});

vi.mock("server-only", () => ({}));
vi.mock("@/lib/access/access", async (original) => ({ ...(await original<typeof import("@/lib/access/access")>()), getSession: async () => h.session, isDemoMode: () => false }));
vi.mock("@/lib/visitor-geo.server", () => ({ getVisitorMarket: async () => "CA", getVisitorCountry: async () => ({ country: "CA", province: "Ontario" }) }));
vi.mock("@/lib/platform/feed", async (original) => ({
  ...(await original<typeof import("@/lib/platform/feed")>()),
  platformContext: async () => ({ country: "CA", session: h.session, prefs: null, saved: new Set(), savedItems: [], canSave: false, ...(await h.read("lists", { categories: [], regions: [] })()) }),
  openTenders: (country: string) => h.read(`board ${country}`, [])(),
}));
vi.mock("@/lib/data/directory", () => ({ listVendors: h.read("directory", []) }));
vi.mock("@/lib/data/trade-city", () => ({ listAllRfpsCached: async () => [] }));
vi.mock("@/lib/data/winners", () => ({ listWinners: async () => [] }));
vi.mock("@/lib/open-data/permit-pages", () => ({ loadPermitCityStats: h.read("permits", []) }));
vi.mock("@/lib/home-v2/major", () => ({ majorSummary: h.read("major", null) }));
vi.mock("@/lib/sponsors/data", () => ({ getSponsorSnapshot: h.read("sponsors", []) }));
vi.mock("@/lib/fx", () => ({ getUsdPerCad: h.read("rate", { usdPerCad: 0.7 }) }));

const startedBeforeFirstEnd = () => h.log.slice(0, h.log.findIndex((l) => l.startsWith("end"))).map((l) => l.slice(6)).sort();
const allReads = () => h.log.filter((l) => l.startsWith("start")).map((l) => l.slice(6)).sort();

let HomeV2Page: typeof import("@/app/[lang]/(home)/home-v2/page").default;
let PlatformHomePage: typeof import("@/app/[lang]/platform/page").default;
// Both pages are big. Loaded here, a busy computer can't run a test out of time while it loads one.
beforeAll(async () => {
  HomeV2Page = (await import("@/app/[lang]/(home)/home-v2/page")).default;
  PlatformHomePage = (await import("@/app/[lang]/platform/page")).default;
}, 180_000);

beforeEach(() => {
  h.log.length = 0;
  h.session = null;
});

describe("the home asks for everything at once", () => {
  it("new home: no read waits for another", async () => {
    await HomeV2Page({ params: Promise.resolve({ lang: "en" }) });
    expect(allReads()).toEqual(["board CA", 'directory {"country":"CA"}', 'directory {"orgType":"supplier","country":"CA"}', "lists", "major", "permits", "rate", "sponsors"]);
    expect(startedBeforeFirstEnd()).toEqual(allReads());
  });

  it("French and Spanish home: the lists, the board and the directory start together, once each", async () => {
    await PlatformHomePage({ params: Promise.resolve({ lang: "fr" }), searchParams: Promise.resolve({}) });
    expect(startedBeforeFirstEnd()).toEqual(["board CA", "directory", "lists"]);
    expect(allReads()).toEqual(["board CA", "directory", "lists", "permits"]);
  });

  it("members: the board starts with the lists, and nothing is read for the signed-out page", async () => {
    h.session = { userId: "u1", profile: { primary_role: "trade" } };
    await PlatformHomePage({ params: Promise.resolve({ lang: "en" }), searchParams: Promise.resolve({}) });
    expect(startedBeforeFirstEnd()).toEqual(["board CA", "lists"]);
    expect(allReads()).toEqual(["board CA", "lists"]);
  });
});

describe("recent work, handed the directory by the page", () => {
  it("shows work from listed companies only, and nothing without a directory", async () => {
    const { RecentWork } = await import("@/components/work/recent-work");
    const { IMPORTED_PORTFOLIOS } = await import("@/data/portfolio-imports");
    const listed = IMPORTED_PORTFOLIOS.slice(0, 2).map((p) => ({ slug: p.slug, name: `Listed ${p.slug}` }));
    const html = renderToStaticMarkup(<RecentWork vendors={listed} />);
    for (const v of listed) expect(html).toContain(v.name);
    for (const p of IMPORTED_PORTFOLIOS.slice(2)) expect(html).not.toContain(`/${p.slug}/`);
    expect(renderToStaticMarkup(<RecentWork vendors={[]} />)).toBe("");
  });
});
