import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { Locale } from "@/i18n/config";

/**
 * /trades/<trade>/<place>: every number and claim on the page comes from the
 * rows it shows or from the sources PMRFP reads for that place. Synthetic data.
 */
const h = vi.hoisted(() => ({ lang: "en", combo: null as object | null, rfps: [] as object[], vendors: [] as object[], dates: null as Map<string, string> | null }));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn, revalidateTag: vi.fn(), cacheTag: vi.fn(), cacheLife: vi.fn() }));
vi.mock("next/navigation", async (original) => ({ ...(await original<object>()), useParams: () => ({}) }));
vi.mock("@/i18n/server", async (original) => {
  const { getDictionary } = await import("@/i18n/dictionaries");
  const lang = () => h.lang as Locale;
  return {
    ...(await original<object>()),
    setLangFrom: async () => lang(),
    getLang: lang,
    getT: (ns: keyof ReturnType<typeof getDictionary>) => getDictionary(lang())[ns],
  };
});
vi.mock("@/lib/data/trade-city", async (original) => ({
  ...(await original<object>()),
  getQualifyingCombo: async () => h.combo,
  listAllRfpsCached: async () => h.rfps,
  listCitiesForTrade: async () => [],
  listTradesForRegion: async () => [],
}));
vi.mock("@/lib/data/taxonomy", async (original) => ({
  ...(await original<object>()),
  getRegions: async () => [{ slug: "toronto", name: "Toronto", province: "Ontario", country: "Canada" }],
}));
vi.mock("@/lib/data/rfps", async (original) => ({ ...(await original<object>()), withPublicRfpPhotos: async (rows: object[]) => rows }));
vi.mock("@/lib/data/directory", async (original) => ({ ...(await original<object>()), listVendors: async () => h.vendors }));
vi.mock("@/lib/data/case-studies", async (original) => ({ ...(await original<object>()), listCaseStudies: async () => [] }));
vi.mock("@/lib/data/projects", async (original) => ({ ...(await original<object>()), heroUrlsBySlug: async () => new Map() }));
vi.mock("@/lib/data/monthly-winners-load", () => ({ torontoToday: () => "2026-12-31" }));
vi.mock("@/lib/feeds/freshness", async (original) => ({ ...(await original<object>()), publicFeedDates: async () => h.dates }));
vi.mock("@/components/public/open-data-blocks", () => ({ OpenDataTradeBlocks: () => null }));
vi.mock("@/components/growth/bid-alert-box", () => ({ BidAlertBox: () => null }));
vi.mock("@/components/ads/ad-slot", () => ({ AdSlot: () => null }));
vi.mock("@/components/sponsors/sponsor-slot", () => ({ SponsorSlot: () => null }));

import TradeCityPage, { generateMetadata } from "@/app/[lang]/(marketing)/trades/[category]/[city]/page";
import { clientMessages, getDictionary } from "@/i18n/dictionaries";
import { I18nProvider } from "@/i18n/provider";
import { awardFacts, creditsOf, hasPriceBenchmark, placeOf, sourcesRead } from "@/lib/data/trade-place-facts";
import type { RfpListItem } from "@/lib/data/types";
import { TENDER_FEEDS } from "@/lib/feeds/tender-feeds";
import { portalLabel } from "@/lib/seo/portal-label";
import { PUBLIC_TENDER_SOURCES } from "@/lib/tenders/sources";

const LANGS = ["en", "fr", "es"] as const;
const TORONTO = { slug: "toronto", name: "Toronto", province: "Ontario", country: "Canada" };
const TEXAS = { slug: "us-texas", name: "Texas", province: null, country: "USA" };
const ROOFING = { slug: "roofing", name: "Roofing", icon: null };

const row = (slug: string, over: Partial<RfpListItem> = {}): RfpListItem => ({
  slug, title: `Title ${slug}`, summary: null, categories: ["Roofing"], regionName: "Toronto", propertyTypeName: null, city: "Toronto", province: "Ontario",
  deadline: "2099-01-01", isDemo: false, photoUrls: [], status: "open", sourceType: "public_source", ...over,
});
const open = (i: number) => row(`roof-${i}-tor-doc${i}`);
const award = (i: number, amount: number | null, deadline: string | null = "2026-03-10") =>
  row(`award-${i}-tora-doc${i}`, {
    deadline, status: "closed",
    summary: `Awarded March 10, 2026 to Fixture Roofing Ltd (Toronto) — ${amount === null ? "value not disclosed" : `$${amount.toLocaleString("en-CA")} CAD`}.`,
  });

function show(rows: { open?: RfpListItem[]; past?: RfpListItem[]; region?: object; indexable?: boolean; vendors?: object[] }) {
  h.combo = {
    category: ROOFING, region: rows.region ?? TORONTO, vendorCount: rows.vendors?.length ?? 0,
    index: { indexable: rows.indexable ?? true, reason: "own-tenders" }, open: rows.open ?? [], past: rows.past ?? [],
  };
  h.rfps = [...(rows.open ?? []), ...(rows.past ?? [])];
  h.vendors = rows.vendors ?? [];
}
const params = () => Promise.resolve({ lang: h.lang, category: "roofing", city: "toronto" });
async function html(lang: Locale = "en") {
  h.lang = lang;
  return renderToStaticMarkup(<I18nProvider lang={lang} messages={clientMessages(lang)}>{await TradeCityPage({ params: params() })}</I18nProvider>);
}
async function meta(lang: Locale = "en") {
  h.lang = lang;
  return generateMetadata({ params: params() });
}
/** What a visitor reads: no tags, no structured data. */
const text = (s: string) =>
  s.replace(/<script[^>]*>.*?<\/script>/g, " ").replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ");
const markup = (s: string) =>
  [...s.matchAll(/<script type="application\/ld\+json"[^>]*>(.*?)<\/script>/g)].map((m) => JSON.parse(m[1]));

beforeEach(() => {
  Object.assign(h, { lang: "en", combo: null, rfps: [], vendors: [], dates: null });
});

describe("awardFacts", () => {
  it("gives a median from five usable values, and none from four", () => {
    expect(awardFacts([1, 2, 3, 4].map((i) => award(i, i * 10_000))).stats).toBeNull();
    const facts = awardFacts([1, 2, 3, 4, 5].map((i) => award(i, i * 10_000)));
    expect(facts.stats).toMatchObject({ n: 5, min: 10_000, median: 30_000, max: 50_000 });
  });

  it("counts a small published value as published but keeps it out of the median", () => {
    const facts = awardFacts([award(1, 999), award(2, null), ...[3, 4, 5, 6].map((i) => award(i, 20_000))]);
    expect(facts).toMatchObject({ total: 6, valued: 5, stats: null });
  });

  it("takes the middle of the two middle values when the count is even", () => {
    expect(awardFacts([1, 2, 3, 4, 5, 6].map((i) => award(i, i * 10_000))).stats?.median).toBe(35_000);
  });

  it("dates the median by the awards behind it, not by every row", () => {
    const facts = awardFacts([
      award(0, null, "2024-01-05"), award(9, 500, "2026-12-01"), award(8, 5_000, null),
      ...[1, 2, 3, 4].map((i) => award(i, 20_000, `2026-0${i}-15`)), award(5, 20_000, "2026-05-15"),
    ]);
    expect(facts.dates).toEqual({ from: "2024-01-05", to: "2026-12-01" });
    expect(facts.statsDates).toEqual({ from: "2026-01-15", to: "2026-05-15" });
  });
});

describe("the sources named for a place", () => {
  const portals = (country: "CA" | "US", province: string | null, dates: Map<string, string> | null = null) => sourcesRead({ country, province }, dates);

  it("finds the province of a city, and the state of a U.S. region that is one", () => {
    expect(placeOf(TORONTO)).toEqual({ country: "CA", province: "Ontario" });
    expect(placeOf(TEXAS)).toEqual({ country: "US", province: "Texas" });
    expect(placeOf({ slug: "united-states", name: "United States", province: null, country: "USA" })).toEqual({ country: "US", province: null });
  });

  it("never mixes the two countries or two provinces", () => {
    const ontario = portals("CA", "Ontario").map((p) => p.portal);
    expect(ontario).toEqual(expect.arrayContaining(["CanadaBuys", "the City of Toronto bid portal"]));
    expect(ontario).not.toContain("SAM.gov");
    expect(ontario).not.toContain("SEAO");
    const texas = portals("US", "Texas").map((p) => p.portal);
    expect(texas).toContain("SAM.gov");
    expect(texas).not.toContain("CanadaBuys");
  });

  it("names no source that is switched off", () => {
    const off = TENDER_FEEDS.filter((f) => f.state === "off");
    expect(off.length).toBeGreaterThan(0);
    for (const f of off) {
      const portal = PUBLIC_TENDER_SOURCES.find((s) => s.key === f.key)?.portal;
      if (portal) expect(portals(f.country, f.province).map((p) => p.portal), f.key).not.toContain(portal);
    }
  });

  it("gives a date only when it is known, and one per file when they differ", () => {
    const reads = (dates: Map<string, string> | null) => portals("CA", "Ontario", dates).find((p) => p.portal === "CanadaBuys")?.reads;
    expect(reads(null)).toEqual([{ what: "both", on: null }]);
    expect(reads(new Map([["canadabuys", "2026-12-31T15:00:00Z"]]))).toEqual([{ what: "open", on: "2026-12-31" }, { what: "past", on: null }]);
    expect(reads(new Map([["canadabuys", "2026-12-31T15:00:00Z"], ["awards", "2026-12-31T16:00:00Z"]]))).toEqual([{ what: "both", on: "2026-12-31" }]);
  });

  it("leaves the closed-tender archive's date out: the page shows none of its records", () => {
    const dates = new Map([["yukon", "2026-12-31T15:00:00Z"], ["yukon-closed", "2026-01-01T15:00:00Z"]]);
    expect(portals("CA", "Yukon", dates).find((p) => p.portal.startsWith("Yukon"))?.reads).toEqual([{ what: "open", on: "2026-12-31" }]);
  });

  it("has a French and a Spanish name for every portal we read that is a description", () => {
    for (const { key, portal } of PUBLIC_TENDER_SOURCES) {
      const feed = TENDER_FEEDS.find((f) => f.key === key);
      if (!feed || feed.state === "off") continue;
      for (const lang of ["fr", "es"] as const) {
        expect(portalLabel(portal, lang), `${key} ${lang}`).not.toMatch(/^the |website|bid (?:site|board|portal)|opportunities board/);
      }
    }
  });

  it("credits each licence once, and only for records on the page", () => {
    const credits = creditsOf([open(1), open(2), row("ours", { sourceType: "pm_posted" as RfpListItem["sourceType"] })]);
    expect(credits).toHaveLength(1);
    expect(credits[0]).toMatch(/Toronto/);
  });
});

describe("the price benchmark link", () => {
  const five = [1, 2, 3, 4, 5].map((i) => award(i, i * 10_000, "2026-06-10"));
  it("follows that page's own rule, in this trade and province only", () => {
    expect(hasPriceBenchmark(five, "Roofing", "Ontario", [TORONTO], "2026-12-31")).toBe(true);
    expect(hasPriceBenchmark(five.slice(1), "Roofing", "Ontario", [TORONTO], "2026-12-31")).toBe(false);
    expect(hasPriceBenchmark(five, "Roofing", "Quebec", [TORONTO], "2026-12-31")).toBe(false);
    expect(hasPriceBenchmark(five, "Paving", "Ontario", [TORONTO], "2026-12-31")).toBe(false);
  });
  it("shows on the page", async () => {
    show({ past: five });
    expect(await html()).toContain('href="/benchmarks/roofing/ontario"');
    show({ past: five.slice(1) });
    expect(await html()).not.toContain("/benchmarks/");
  });
});

describe("the page's robots tag", () => {
  it("is noindex with its own canonical when the place repeats another page's list", async () => {
    for (const rows of [{ open: [open(1)] }, { vendors: [{}, {}] }]) {
      show({ ...rows, indexable: false });
      const held = await meta();
      expect(held.robots).toMatchObject({ index: false, follow: true });
      expect(String(held.alternates?.canonical)).toMatch(/\/trades\/roofing\/toronto$/);
      show({ ...rows, indexable: true });
      expect((await meta()).robots).toBeUndefined();
      expect((await meta()).alternates).toEqual(held.alternates);
    }
  });
});

describe("what the page says", () => {
  it("counts past contracts and published values correctly, N = 1 and M = 0 included", async () => {
    const say = async (past: RfpListItem[]) => { show({ past }); return { page: text(await html()), meta: String((await meta()).description) }; };
    const one = await say([award(1, 5_000)]);
    expect(one.page).toContain("PMRFP has 1 past contract on record here, with a published value.");
    expect(one.meta).toContain("1 past contract with a published value");
    const oneBlank = await say([award(1, null)]);
    expect(oneBlank.page).toContain("1 past contract on record here, with no published value.");
    const none = await say([award(1, null), award(2, null)]);
    expect(none.page).toContain("2 past contracts on record here, none with a published value.");
    expect(none.meta).toContain("2 past contracts, none with a published value");
    const some = await say([award(1, null), award(2, 5_000), award(3, 6_000)]);
    expect(some.page).toContain("3 past contracts on record here, 2 with a published value.");
    expect(some.meta).toContain("3 past contracts, 2 with a published value");
  });

  it("shows a median only with its basis: how many awards, when, and multi-year values", async () => {
    show({ past: [1, 2, 3, 4].map((i) => award(i, 20_000)) });
    for (const s of [text(await html()), String((await meta()).description)]) expect(s).not.toMatch(/median/i);

    show({ past: [1, 2, 3, 4, 5].map((i) => award(i, i * 10_000, `2026-0${i}-15`)) });
    const page = text(await html());
    expect(page).toContain("The median covers the 5 past contracts with a published value of $1,000 or more. Award dates: January 2026 to May 2026. Multi-year contracts are counted at their full value.");
    expect(String((await meta()).description)).toContain("(median $30,000)");
  });

  it("says what it searched when nothing is open", async () => {
    show({ past: [award(1, 5_000)] });
    expect(text(await html())).toContain("We found no open roofing tenders in Toronto in the sources we read.");
  });

  it("names the sources with the date of the last read, the limits, the credit and the error link", async () => {
    h.dates = new Map([["toronto", "2026-12-31T15:00:00Z"], ["toronto-awards", "2026-12-30T15:00:00Z"]]);
    show({ open: [open(1)], past: [award(1, 5_000)] });
    const raw = await html();
    const page = text(raw);
    expect(page).toContain("Sources we read for work in Ontario");
    expect(page).toMatch(/The City of Toronto bid portal : open tenders, last read Dec 31, 2026; past contracts, last read Dec 30, 2026/);
    expect(page).toMatch(/CanadaBuys : open tenders and past contracts(?!,)/);
    expect(page).toContain("Other buyers may have roofing tenders that are not listed here. The official notice governs");
    expect(raw.match(/data-credit/g)).toHaveLength(1);
    expect(raw).toContain("data-record-footer");
  });

  it("lists in the markup exactly the tenders on the page, and links to the rest in this place", async () => {
    show({ open: Array.from({ length: 15 }, (_, i) => open(i)) });
    const raw = await html();
    const listed = markup(raw).find((m) => m["@type"] === "ItemList").itemListElement.map((i: { name: string }) => i.name);
    const body = raw.replace(/<script[^>]*>.*?<\/script>/g, "");
    expect(listed).toHaveLength(12);
    for (let i = 0; i < 15; i++) expect(body.includes(`Title roof-${i}-tor-`), String(i)).toBe(listed.includes(`Title roof-${i}-tor-doc${i}`));
    expect(raw.match(/href="\/rfps\?category=roofing&amp;region=toronto"/g)).toHaveLength(2);
    expect(raw).not.toMatch(/href="\/rfps\?category=roofing"/);
  });

  it("shows the award date on a phone too", async () => {
    show({ past: [award(1, 5_000, "2026-03-10")] });
    expect(await html()).toMatch(/sm:hidden">Awarded 2026-03-10</);
  });

  it("promises local companies only when some are listed", async () => {
    const answer = async () => JSON.stringify(markup(await html()).find((m) => m["@type"] === "FAQPage"));
    show({ open: [open(1)] });
    expect(await answer()).not.toContain("companies serving Toronto see it");
    show({
      open: [open(1)],
      vendors: [{ slug: "fixture", name: "Fixture", city: null, province: null, shortDescription: null, logoUrl: null, verified: false, featured: false, categories: [], regions: [], countries: ["CA"] }],
    });
    expect(await answer()).toContain("companies serving Toronto see it");
  });

  it("prices Trade Pro in the country's own dollars everywhere on the page", async () => {
    for (const lang of LANGS) {
      show({ open: [open(1)] });
      const ca = await html(lang);
      expect(ca.match(/249(?: \$)? CAD/g)?.length, lang).toBeGreaterThanOrEqual(3);
      expect(ca, lang).not.toContain("USD");
      show({ region: TEXAS, open: [open(1)] });
      const us = await html(lang);
      expect(us.match(/249(?: \$)? USD/g)?.length, lang).toBeGreaterThanOrEqual(3);
      expect(us, lang).not.toMatch(/249(?: \$)? CAD/);
    }
  });

  it("carries no daily-update claim and no unfilled placeholder in any language", async () => {
    h.dates = new Map([["toronto", "2026-12-31T15:00:00Z"]]);
    for (const region of [TORONTO, TEXAS]) {
      show({ region, open: Array.from({ length: 13 }, (_, i) => open(i)), past: Array.from({ length: 16 }, (_, i) => award(i, (i + 1) * 1_000)) });
      for (const lang of LANGS) {
        const s = `${await html(lang)} ${(await meta(lang)).description}`;
        expect(s, lang).not.toMatch(/every morning|chaque matin|cada mañana/i);
        expect(s, lang).not.toMatch(/\{[a-zA-Z]+\}/);
      }
    }
  });
});

describe("the strings", () => {
  const keys = (o: unknown, at = ""): string[] =>
    typeof o === "object" && o ? Object.entries(o).flatMap(([k, v]) => keys(v, `${at}.${k}`)) : [at];

  it("have the same shape in the three languages", () => {
    const en = keys(getDictionary("en").seo.tradeCity).sort();
    for (const lang of ["fr", "es"] as const) expect(keys(getDictionary(lang).seo.tradeCity).sort(), lang).toEqual(en);
  });

  it("French: \"appel d'offres\", and no promise that every tender reads free", () => {
    const fr = JSON.stringify(getDictionary("fr").seo.tradeCity);
    expect(fr).not.toMatch(/appels? d'offre(?!s)/i);
    expect(fr).not.toMatch(/se consulte gratuitement/);
  });
});
