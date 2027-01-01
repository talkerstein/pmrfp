import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { RfpListItem } from "@/lib/data/types";
import auth from "@/i18n/messages/auth";
import gcHub from "@/i18n/messages/gcHub";
import pm from "@/i18n/messages/pm";
import shared from "@/i18n/messages/shared";

/** "Emailed the same day" is only said while same-day job emails are on, and a winner's open work stays in its own country. */
const h = vi.hoisted(() => ({ rfps: [] as unknown[], awards: [] as unknown[] }));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn, revalidatePath: vi.fn(), revalidateTag: vi.fn() }));
vi.mock("next/navigation", async (original) => ({ ...(await original<object>()), notFound: () => { throw new Error("notFound"); }, redirect: () => { throw new Error("redirect"); } }));
vi.mock("@/components/public/record-footer", () => ({ RecordFooter: () => null }));
vi.mock("@/components/v3/simple", () => ({
  SH2: ({ children }: { children?: React.ReactNode }) => <h2>{children}</h2>,
  SimplePage: ({ children }: { children?: React.ReactNode }) => <main>{children}</main>,
}));
vi.mock("@/components/karma/level-badge", () => ({ LevelBadge: () => null }));
vi.mock("@/components/karma/level-stairs", () => ({ FeaturedContributors: () => null }));
vi.mock("@/components/benchmarks/price-benchmark-card", () => ({ PriceBenchmarkCard: () => null }));
vi.mock("@/components/growth/digest-signup-block", () => ({ DigestSignupBlock: () => null }));
vi.mock("@/components/growth/bid-alert-box", () => ({ BidAlertBox: () => null }));
vi.mock("@/lib/data/rfps", () => ({ listRfps: async () => h.rfps }));
vi.mock("@/lib/data/winners", async (original) => ({
  ...(await original<object>()),
  winnerProfiles: () => [{ slug: "acme", name: "Acme", awards: h.awards, categories: ["Roofing"], totalValue: 0, latest: "2026-01-01" }],
}));
vi.mock("@/lib/gc/data", () => ({ listPackagesForAwardSlugs: async () => [] }));
vi.mock("@/lib/gc/official", async (original) => ({ ...(await original<object>()), officialNotices: async () => new Map() }));
vi.mock("@/lib/karma/data", () => ({ packageLevels: async () => new Map() }));
vi.mock("@/lib/data/price-benchmarks-load", () => ({ benchmarkForWinner: async () => null, benchmarkPath: () => "/benchmarks", BENCHMARKS_PATH: "/benchmarks", loadBenchmarkData: async () => ({ categories: [], combos: [], rows: [], index: new Map() }) }));
vi.mock("@/lib/data/taxonomy", () => ({ getRegions: async () => [], getCategories: async () => [] }));
vi.mock("@/lib/claims/data", () => ({ getWinnerClaim: async () => null }));
vi.mock("@/lib/links/data", () => ({ getOrgLinkOrg: async () => null }));
vi.mock("@/lib/visitor-geo.server", () => ({ getVisitorCountry: async () => ({ country: "CA", province: "Ontario" }) }));
vi.mock("@/i18n/link", () => ({ default: ({ children, href }: { children?: React.ReactNode; href: string }) => <a href={href}>{children}</a> }));

const award = (slug: string) => ({ slug, title: slug, amount: null, date: "2026-01-01", issuer: "Town", source: "Town", attribution: "", regionName: null, categories: ["Roofing"] });
const listing = (slug: string, over: Partial<RfpListItem> = {}) => ({
  slug, title: `Title of ${slug}`, summary: "", categories: ["Roofing"], regionName: null, propertyTypeName: null, city: null, province: null,
  deadline: "2099-01-01", isDemo: false, photoUrls: [], status: "open", sourceType: "public_source", publishedAt: null, createdAt: null, ...over,
});

const winner = async () => renderToStaticMarkup(await (await import("@/app/[lang]/(v3)/contract-winners/[slug]/page")).default({ params: Promise.resolve({ lang: "en", slug: "acme" }) as never }));
const hub = async () => renderToStaticMarkup(await (await import("@/app/[lang]/(v3)/gc-hub/page")).default({ params: Promise.resolve({ lang: "en" }) as never, searchParams: Promise.resolve({}) as never }));
const cta = async () => renderToStaticMarkup((await import("@/components/public/gc-package-cta")).GcPackageCta({ awardSlug: null }));

beforeEach(() => { h.rfps = []; h.awards = [award("roof-nsa-w1")]; });
afterEach(() => vi.unstubAllEnvs());

describe("same-day job emails", () => {
  it.each([["the winner page", winner], ["the GC hub", hub], ["the box on an award notice", cta]] as const)("%s: promised only while they are on", async (_where, page) => {
    vi.stubEnv("PM_JOB_ALERTS_ENABLED", "");
    const off = await page();
    expect(off).not.toContain("same day");
    expect(off).toContain("next morning email");
    vi.stubEnv("PM_JOB_ALERTS_ENABLED", "1");
    const on = await page();
    expect(on).toContain("same day");
    expect(on).not.toContain("next morning email");
  });

  it("the other wording promises the morning email to Trade Pro members only, in every language", () => {
    for (const l of ["en", "fr", "es"] as const) {
      for (const s of [gcHub[l].packages.introBoard, gcHub[l].gc.lastStepBoard, gcHub[l].profile.gcBodyBoard, shared[l].gcCta.bodyBoard, pm[l].newRfp.gcDescriptionBoard]) {
        expect(s).not.toMatch(/same day|jour même|mismo día|—/);
        expect(s).toMatch(/Trade Pro/);
      }
      expect(auth[l].joinProof.steps[1].body).not.toMatch(/same day|jour même|mismo día/);
    }
  });
});

describe("tenders like these, open right now", () => {
  const CA = "roof-nsa-open-1";
  const US = "roof-us-1234567890abcdef1234567890abcdef";
  const shown = (html: string) => [CA, US, "pm-ca", "pm-us"].filter((s) => html.includes(`/rfps/${s}"`));
  beforeEach(() => {
    h.rfps = [listing(CA), listing(US), listing("pm-ca", { sourceType: "property_manager_direct", province: "Ontario" }), listing("pm-us", { sourceType: "property_manager_direct", province: "Texas" })];
  });

  it("the fixtures really are one notice per country", async () => {
    const { publicTenderCountry } = await import("@/lib/tenders/sources");
    expect([CA, US].map(publicTenderCountry)).toEqual(["CA", "US"]);
  });

  it("a Canadian winner: Canadian work only, counted and listed", async () => {
    const html = await winner();
    expect(shown(html)).toEqual([CA, "pm-ca"]);
    expect(html).toMatch(/<h3 class="hd">2 /);
  });

  it("a U.S. winner: U.S. work only", async () => {
    h.awards = [award("award-us-abcdefabcdefabcdefabcdefabcdefab")];
    const html = await winner();
    expect(shown(html)).toEqual([US, "pm-us"]);
    expect(html).toMatch(/<h3 class="hd">2 /);
  });
});
