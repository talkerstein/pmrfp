import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

/**
 * /regions/<place> and /trades/<trade>: the page's robots tag and the sitemap
 * give one answer, and the cards sit under a heading that is true of them.
 *
 * Dec 31, 2026: the sitemap listed /regions/nunavut, a noindex page, because it
 * counted a supplier; /regions/us-alaska was indexed on one tender; and closed
 * tenders and past awards sat under "Open". Synthetic data only.
 */

const h = vi.hoisted(() => ({ rfps: [] as object[], trades: [] as object[], suppliers: [] as object[], thin: [] as string[], combos: [] as object[] }));

const regionRow = (slug: string, name: string, parent: string | null, country = "Canada") =>
  ({ id: slug, slug, name, province: null, country, parent_id: parent, active: true, sort_order: 0 });
const REGIONS = [
  regionRow("canada", "Canada", null),
  regionRow("ontario", "Ontario", "canada"),
  regionRow("greater-toronto-area", "Greater Toronto Area", "ontario"),
  regionRow("toronto", "Toronto", "greater-toronto-area"),
  regionRow("vaughan", "Vaughan", "greater-toronto-area"),
  regionRow("nunavut", "Nunavut", "canada"),
  regionRow("united-states", "United States", null, "USA"),
  regionRow("us-alaska", "Alaska", "united-states", "USA"),
];
const TRADES = [{ slug: "hvac", name: "HVAC", icon: null }, { slug: "roofing", name: "Roofing", icon: null }];

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn, revalidateTag: vi.fn(), cacheTag: vi.fn(), cacheLife: vi.fn() }));
vi.mock("next/navigation", async (original) => ({ ...(await original<object>()), useParams: () => ({}) }));
vi.mock("@/lib/d1/taxonomy-backend", () => ({ d1TaxonomyEnabled: () => true }));
vi.mock("@/lib/data/taxonomy", () => ({
  getTaxonomyRows: async () => REGIONS,
  getRegions: async () => REGIONS,
  getCategories: async () => TRADES,
  getPropertyTypes: async () => [],
}));
vi.mock("@/lib/data/rfps", async (original) => {
  const real = await original<typeof import("@/lib/data/rfps")>();
  const { buildRegionIndex } = await import("@/lib/regions/rollup");
  const names = (rows: { slug: string; name: string }[]) => new Map(rows.map((r) => [r.slug, r.name]));
  return {
    ...real,
    withPublicRfpPhotos: async (rows: object[]) => rows,
    // The real filter, so the page's own list is what the decision is checked against.
    listRfps: async (filters = {}) => real.filterAndSort(h.rfps as never[], filters, {
      regionBySlug: names(REGIONS), propBySlug: new Map(), tradeBySlug: names(TRADES), regionIndex: buildRegionIndex(REGIONS),
    }),
  };
});
vi.mock("@/lib/data/directory", async (original) => ({
  ...(await original<object>()),
  listVendors: async (f: { orgType?: string; category?: string } = {}) =>
    (f.orgType === "supplier" ? h.suppliers : h.trades).filter((v) =>
      !f.category || (v as { categories: string[] }).categories.includes(TRADES.find((t) => t.slug === f.category)!.name)),
}));
vi.mock("@/lib/links/data", async (original) => ({ ...(await original<object>()), getNoindexSlugs: async () => new Set(h.thin) }));
vi.mock("@/lib/data/trade-city", async (original) => ({
  ...(await original<object>()),
  listQualifyingCombos: async () => h.combos,
  listTradesForRegion: async () => [],
  listCitiesForTrade: async () => [],
}));
vi.mock("@/lib/major-projects/data", () => ({ getMajorProjects: async () => [] }));
vi.mock("@/lib/data/liquidity", () => ({ getRegionLiquidityBySlug: async () => null }));
vi.mock("@/lib/partners/vertical-solutions", () => ({ liveSolutionFor: async () => null }));
vi.mock("@/components/sponsors/sponsor-slot", () => ({ SponsorSlot: () => null }));
vi.mock("@/components/public/founding-region-notice", () => ({ FoundingRegionNotice: () => null }));

import sitemap from "@/app/sitemap";
import RegionPage, { generateMetadata as regionMetadata } from "@/app/[lang]/(marketing)/regions/[slug]/page";
import TradePage from "@/app/[lang]/(marketing)/trades/[category]/page";
import { hubListings } from "@/lib/data/hub-listings";
import { listRfps } from "@/lib/data/rfps";
import { listRegionPages } from "@/lib/data/region-pages";
import { buildTradeCityIndex } from "@/lib/data/trade-city";
import type { RfpListItem } from "@/lib/data/types";
import { ADMIN_NAV } from "@/lib/site";
import { getDictionary } from "@/i18n/dictionaries";

const BASE = "https://pmrfp.com";
let n = 0;
const tender = (title: string, regionName: string, province: string, over: Partial<RfpListItem> = {}): RfpListItem => ({
  slug: `listing-${++n}-cb-${n}`, title, summary: null, categories: ["HVAC"], regionName, propertyTypeName: null, city: null, province,
  deadline: "2099-01-01", isDemo: false, photoUrls: [], status: "open", sourceType: "public_source", ...over,
});
const closed = (title: string, regionName: string, province: string, deadline = "2026-09-01") =>
  tender(title, regionName, province, { status: "closed", deadline });
/** An award notice carries no closing date, so its status alone reads "open". */
const award = (title: string, regionName: string, province: string) =>
  tender(title, regionName, province, { slug: `award-${++n}-cba-cb-${n}`, deadline: null, summary: "Awarded September 1, 2026 to Fixture Mechanical Ltd — $1,000 CAD." });
const company = (slug: string, regions: string[], countries = ["CA"]) => ({
  slug, name: slug, city: null, province: null, shortDescription: null, logoUrl: null, verified: false, featured: false,
  categories: ["HVAC"], regions, countries,
});

async function inSitemap(): Promise<string[]> {
  return (await sitemap()).map((e) => e.url.slice(BASE.length));
}
async function robotsIndex(slug: string): Promise<boolean> {
  const meta = await regionMetadata({ params: Promise.resolve({ lang: "en", slug }) });
  return (meta.robots as { index?: boolean } | undefined)?.index !== false;
}
/** The page's sections, by heading. */
function section(html: string, heading: string): string {
  const start = html.indexOf(`>${heading}</h2>`);
  if (start < 0) return "";
  const end = html.indexOf("</h2>", start + heading.length + 6);
  return html.slice(start, end < 0 ? undefined : end);
}
const listedInMarkup = (html: string): string[] =>
  [...html.matchAll(/<script type="application\/ld\+json"[^>]*>(.*?)<\/script>/g)]
    .map((m) => JSON.parse(m[1]) as { "@type": string; itemListElement: { name: string }[] })
    .filter((j) => j["@type"] === "ItemList")
    .flatMap((j) => j.itemListElement.map((i) => i.name));

beforeEach(() => {
  process.env.NEXT_PUBLIC_SITE_URL = BASE;
  vi.spyOn(console, "warn").mockImplementation(() => {});
  Object.assign(h, { rfps: [], trades: [], suppliers: [], thin: [], combos: [] });
});

describe("a region page's robots tag and the sitemap agree", () => {
  it("only a supplier there: noindex and out, while the supplier's own profile stays in", async () => {
    h.suppliers = [company("fixture-supply", ["Nunavut"]), company("fixture-supply-two", ["Nunavut"])];
    const urls = await inSitemap();
    expect(await robotsIndex("nunavut")).toBe(false);
    expect(urls).not.toContain("/regions/nunavut");
    expect(urls).not.toContain("/trades/hvac");
    expect(urls).toContain("/directory/fixture-supply");
  });

  it("one tender there: noindex and out", async () => {
    h.rfps = [tender("Ice camp", "Alaska", "Alaska")];
    expect(await robotsIndex("us-alaska")).toBe(false);
    expect(await inSitemap()).not.toContain("/regions/us-alaska");
  });

  it("a parent whose listings all sit in its cities: index and in, with the cities themselves out", async () => {
    h.rfps = [tender("A", "Toronto", "Ontario"), tender("B", "Vaughan", "Ontario"), closed("C", "Toronto", "Ontario")];
    const urls = await inSitemap();
    for (const slug of ["greater-toronto-area", "ontario"]) {
      expect(await robotsIndex(slug), slug).toBe(true);
      expect(urls, slug).toContain(`/regions/${slug}`);
    }
    for (const slug of ["toronto", "vaughan"]) {
      expect(await robotsIndex(slug), slug).toBe(false);
      expect(urls, slug).not.toContain(`/regions/${slug}`);
    }
  });

  it("companies whose own profile is out of search don't count", async () => {
    h.trades = [company("solid", ["Vaughan"]), company("thin", ["Vaughan"])];
    expect(await robotsIndex("vaughan")).toBe(true);
    h.thin = ["thin"];
    expect(await robotsIndex("vaughan")).toBe(false);
    expect(await inSitemap()).not.toContain("/regions/vaughan");
  });

  it("gives one answer for every region, and counts exactly what the page lists", async () => {
    h.rfps = [
      tender("A", "Toronto", "Ontario"), tender("B", "Ontario", "Ontario", { city: "Vaughan" }), closed("C", "Vaughan", "Ontario"),
      award("D", "Toronto", "Ontario"), tender("E", "Alaska", "Alaska"), tender("F", "Canada", "Ontario"),
      tender("G", "Canada", "Ontario", { regionName: null, city: "Pickering" }),
    ];
    h.trades = [company("one", ["Toronto", "Nunavut"]), company("two", ["Nunavut"])];
    const urls = await inSitemap();
    for (const p of await listRegionPages()) {
      const { slug } = p.region;
      expect(p.listings, slug).toBe((await listRfps({ region: slug })).length);
      expect(urls.includes(`/regions/${slug}`), slug).toBe(await robotsIndex(slug));
    }
  });
});

describe("trade × place pages in the sitemap", () => {
  it("lists the ones with content of their own and leaves a held-back one out", async () => {
    h.combos = buildTradeCityIndex({
      rfps: [], categories: TRADES, regions: REGIONS,
      tree: REGIONS.map((r) => ({ slug: r.slug, name: r.name, parentSlug: r.parent_id })),
      vendors: new Map([["hvac|toronto", ["a", "b"]], ["hvac|vaughan", ["a", "b"]], ["roofing|toronto", ["a", "c"]]]),
    });
    expect(h.combos).toHaveLength(3);
    const urls = (await inSitemap()).filter((u) => /^\/(?:(?:fr|es)\/)?trades\/[^/]+\/[^/]+$/.test(u));
    expect(urls.filter((u) => u.startsWith("/trades/")).sort()).toEqual(["/trades/hvac/toronto", "/trades/roofing/toronto"]);
    expect(urls.some((u) => u.endsWith("/hvac/vaughan"))).toBe(false);
  });
});

describe("open work and past work never share a heading", () => {
  const rows = () => [
    tender("Open roof unit", "Toronto", "Ontario"), closed("Closed old", "Toronto", "Ontario", "2026-03-01"),
    closed("Closed new", "Toronto", "Ontario", "2026-09-01"), award("Awarded chiller", "Toronto", "Ontario"),
  ];

  it("splits by what can still be bid on, newest past work first, six cards at most", () => {
    const { open, recent } = hubListings(rows());
    expect(open.map((r) => r.title)).toEqual(["Open roof unit"]);
    expect(recent.map((r) => r.title)).toEqual(["Closed new", "Closed old", "Awarded chiller"]);
    const many = Array.from({ length: 9 }, (_, i) => [tender(`o${i}`, "Toronto", "Ontario"), closed(`c${i}`, "Toronto", "Ontario")]).flat();
    expect([hubListings(many).open.length, hubListings(many).recent.length]).toEqual([6, 6]);
  });

  it("on the region page", async () => {
    h.rfps = rows();
    const html = renderToStaticMarkup(await RegionPage({ params: Promise.resolve({ lang: "en", slug: "toronto" }) }));
    const open = section(html, "Open opportunities in Toronto");
    const recent = section(html, "Recent RFPs in Toronto");
    expect(open).toContain("Open roof unit");
    for (const t of ["Closed old", "Closed new", "Awarded chiller"]) {
      expect(open, t).not.toContain(t);
      expect(recent, t).toContain(t);
    }
    expect(recent).not.toContain("Open roof unit");
    expect(html).not.toContain("Nothing is open right now");
  });

  it("on a region page with nothing open: no Open heading at all", async () => {
    h.rfps = [closed("Closed new", "Toronto", "Ontario")];
    const html = renderToStaticMarkup(await RegionPage({ params: Promise.resolve({ lang: "en", slug: "toronto" }) }));
    expect(html).not.toContain("Open opportunities in");
    expect(html).toContain("Nothing is open right now");
    expect(section(html, "Recent RFPs in Toronto")).toContain("Closed new");
  });

  it("on the trade page", async () => {
    h.rfps = rows();
    const html = renderToStaticMarkup(await TradePage({ params: Promise.resolve({ lang: "en", category: "hvac" }) }));
    const open = section(html, "Open HVAC opportunities");
    const recent = section(html, "Recent HVAC RFPs and contracts");
    expect(open).toContain("Open roof unit");
    for (const t of ["Closed old", "Closed new", "Awarded chiller"]) {
      expect(open, t).not.toContain(t);
      expect(recent, t).toContain(t);
    }
  });
});

describe("the company markup lists the companies on the page", () => {
  const many = (prefix: string, countries: string[]) =>
    Array.from({ length: 8 }, (_, i) => company(`${prefix}-${i}`, ["Toronto"], countries));

  it("region page: the six shown", async () => {
    h.trades = many("ca-co", ["CA"]);
    const html = renderToStaticMarkup(await RegionPage({ params: Promise.resolve({ lang: "en", slug: "toronto" }) }));
    const listed = listedInMarkup(html);
    expect(listed).toEqual(["ca-co-0", "ca-co-1", "ca-co-2", "ca-co-3", "ca-co-4", "ca-co-5"]);
    for (const name of listed) expect(section(html, "Vendors serving Toronto")).toContain(name);
  });

  it("trade page: the Canadian companies its HTML shows, never mixed with U.S. ones", async () => {
    h.trades = [...many("us-co", ["US"]), ...many("ca-co", ["CA"])];
    const html = renderToStaticMarkup(await TradePage({ params: Promise.resolve({ lang: "en", category: "hvac" }) }));
    const listed = listedInMarkup(html);
    expect(listed).toEqual(["ca-co-0", "ca-co-1", "ca-co-2", "ca-co-3", "ca-co-4", "ca-co-5"]);
    for (const name of listed) expect(section(html, "HVAC companies in the directory")).toContain(name);
  });

  it("no companies, no list", async () => {
    const html = renderToStaticMarkup(await RegionPage({ params: Promise.resolve({ lang: "en", slug: "nunavut" }) }));
    expect(listedInMarkup(html)).toEqual([]);
    expect(html).not.toContain('"ItemList"');
  });
});

it("both FAQs say where the listings come from: mostly public tenders, in every language", () => {
  for (const [lang, says] of [["en", "mostly public tenders from official notices"], ["fr", "surtout des appels d'offres publics"], ["es", "sobre todo licitaciones públicas"]] as const) {
    const { region, trade } = getDictionary(lang).seo;
    for (const { a } of [region.faqs[0], trade.faqs[0]]) {
      expect(a, lang).toContain(says);
      expect(a, lang).not.toMatch(/builders|constructeurs|constructores/);
    }
  }
});

it("the admin menu links to the report", () => {
  expect(ADMIN_NAV.map((i) => i.href)).toContain("/admin/search-pages");
});
