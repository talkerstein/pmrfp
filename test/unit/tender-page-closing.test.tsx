import { isValidElement } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ExpressInterestDialog } from "@/components/forms/express-interest-dialog";
import { SaveButton } from "@/components/dashboard/save-button";
import type { RfpDetail, RfpListItem } from "@/lib/data/types";

/** What the tender page, its description and its share image say about a closing date, and what they still offer once it has passed. */
const h = vi.hoisted(() => ({
  tender: {} as unknown, full: null as unknown, member: false, feeds: null as Map<string, string> | null,
  og: [] as { subline?: string; eyebrow?: string }[],
}));
vi.mock("server-only", () => ({}));
// The page's language lives in React's per-request cache, which a plain test has no request for.
vi.mock("@/i18n/server", async () => {
  const { getDictionary } = await import("@/i18n/dictionaries");
  let lang: "en" | "fr" | "es" = "en";
  return {
    setLangFrom: async (params: Promise<{ lang: "en" | "fr" | "es" }>) => (lang = (await params).lang),
    getLang: () => lang,
    getT: (ns: "board") => getDictionary(lang)[ns],
  };
});
vi.mock("@/lib/og/template", () => ({ OG_SIZE: {}, OG_CONTENT_TYPE: "image/png", renderOgImage: (o: { subline?: string }) => { h.og.push(o); return o; } }));
vi.mock("@/lib/access/access", async (original) => ({
  ...(await original<typeof import("@/lib/access/access")>()),
  getSession: async () => h.member ? {
    userId: "u1", paid: true, paymentFailed: false, hasTradeAccess: true, hasIntelAccess: false,
    trial: { status: "none", startedAt: null, endsAt: null, daysLeft: 0 },
    profile: { primary_role: "trade", onboarding_completed: true, status: "active" },
    organization: { id: "o1", name: "Fixture Roofing", slug: "fixture-roofing", organization_type: "trade_company", status: "active", profile_status: "approved", province: "Ontario", country: "Canada" },
  } : null,
  hasActiveTradeAccess: async () => h.member,
}));
vi.mock("@/lib/d1/staging-config", async (original) => ({ ...(await original<typeof import("@/lib/d1/staging-config")>()), isVpsLiveCustomerAuth: () => true }));
vi.mock("@/lib/d1/http-binding", () => ({ vpsAppDatabase: () => ({ prepare: () => ({ bind: () => ({ all: async () => ({ results: [] }), first: async () => null }) }) }) }));
vi.mock("@/lib/data/rfps", () => ({ getRfpTeaser: async () => h.tender, getFullRfp: async () => h.full, getPublicTenderNoticeUrl: async () => null }));
vi.mock("@/lib/feeds/freshness", async (original) => ({ ...(await original<typeof import("@/lib/feeds/freshness")>()), publicFeedDates: async () => h.feeds }));
vi.mock("@/lib/d1/saved-page", () => ({ loadSavedRfps: async () => [] }));
vi.mock("@/lib/d1/vps-rfp-interest", () => ({ countVpsTradeInterests: async () => 0, readVpsRfpRespondState: async () => null }));
vi.mock("@/lib/data/price-benchmarks-load", async (original) => ({ ...(await original<typeof import("@/lib/data/price-benchmarks-load")>()), benchmarkForListing: async () => null, loadBenchmarkData: async () => null }));
vi.mock("@/lib/bid-check/data", () => ({ getBidCheckBySlug: async () => null }));
vi.mock("@/lib/rfp-detail/changes", async (original) => ({ ...(await original<typeof import("@/lib/rfp-detail/changes")>()), loadRfpChanges: async () => [] }));
vi.mock("@/lib/data/rfp-counts", () => ({ getOpenRfpCounts: async () => ({ totalOpen: 0, regionMatchCount: 0 }) }));
vi.mock("@/lib/data/trade-city", async (original) => ({ ...(await original<typeof import("@/lib/data/trade-city")>()), listAllRfpsCached: async () => [] }));
vi.mock("@/lib/data/taxonomy", async (original) => ({ ...(await original<typeof import("@/lib/data/taxonomy")>()), getCategories: async () => [], getRegions: async () => [] }));
vi.mock("@/lib/buyers/load", async (original) => ({ ...(await original<typeof import("@/lib/buyers/load")>()), loadBuyers: async () => ({ pages: [], categories: [] }) }));
vi.mock("@/lib/sponsors/data", async (original) => ({ ...(await original<typeof import("@/lib/sponsors/data")>()), getSponsorSnapshot: async () => [] }));
vi.mock("@/lib/insights/load", async (original) => ({ ...(await original<typeof import("@/lib/insights/load")>()), positioningForListing: async () => null }));
vi.mock("@/lib/data/award-intel", async (original) => ({ ...(await original<typeof import("@/lib/data/award-intel")>()), getAwardIndex: async () => [] }));
vi.mock("@/lib/open-data/load", async (original) => ({ ...(await original<typeof import("@/lib/open-data/load")>()), loadOpenDataAwardRows: async () => [] }));

const TORONTO = {
  slug: "fixture-roof-tor-1", title: "Fixture roof replacement", summary: "Public tender from Fixture Division.", categories: ["Roofing"],
  regionName: "Toronto", propertyTypeName: null, city: "Toronto", province: "Ontario", deadline: "2027-01-20", isDemo: false,
  photoUrls: [], status: "open", sourceType: "public_source",
} as unknown as RfpListItem;
const PRIVATE = { ...TORONTO, slug: "fixture-private-job", summary: "Fixture private job.", sourceType: "pm_job" } as unknown as RfpListItem;
const closedOn = (r: RfpListItem, deadline: string) => ({ ...r, deadline, status: "closed" }) as RfpListItem;
const full = (r: RfpListItem) => ({
  ...r, id: "00000000-0000-4000-8000-000000000001", status: "open", scope: "FULL SCOPE TEXT", requirements: "FULL REQUIREMENTS TEXT", budgetMin: null, budgetMax: null, budgetPublic: false,
  desiredStartDate: null, siteVisitDate: null, submissionInstructions: "HOW TO SUBMIT TEXT", contactVisibility: "public_contact", contactName: "Fixture Contact", contactEmail: null, contactPhone: null,
  sourceUrl: r.sourceType === "public_source" ? "https://notice.example.test/1" : null, sourceNotes: null,
}) as unknown as RfpDetail;

let page: typeof import("@/app/[lang]/(v3)/rfps/[slug]/page");
let OG: typeof import("@/app/[lang]/(v3)/rfps/[slug]/opengraph-image").default;
beforeAll(async () => {
  page = await import("@/app/[lang]/(v3)/rfps/[slug]/page");
  OG = (await import("@/app/[lang]/(v3)/rfps/[slug]/opengraph-image")).default;
}, 180_000);
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-31T17:00:00Z"));
  Object.assign(h, { tender: TORONTO, full: null, member: false, feeds: null, og: [] });
});
afterEach(() => vi.useRealTimers());

type Props = Record<string, unknown> & { children?: unknown };
/** Every element the page itself returned, in order (components are not opened). */
function elements(node: unknown): { type: unknown; props: Props }[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!isValidElement(node)) return [];
  const props = node.props as Props;
  return [{ type: node.type, props }, ...elements(props.children)];
}
function text(node: unknown): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(text).join("");
  if (!isValidElement(node)) return "";
  const { children, body } = node.props as Props; // `body`: the page's own scope / requirements / submission blocks
  return `${text(body)}${text(children)} `;
}
const args = (lang: string) => ({ params: Promise.resolve({ lang, slug: "fixture" }), searchParams: Promise.resolve({}) });
async function view(lang = "en") {
  const tree = await page.default(args(lang));
  const all = elements(tree);
  const facts = all.flatMap((e) => (e.props.facts as { k: string; v: unknown }[] | undefined) ?? []);
  const links = all.filter((e) => e.type === "a").map((e) => ({ href: String(e.props.href), label: text(e.props.children).trim() }));
  return { all, links, facts, text: `${text(tree)} ${facts.map((f) => `${f.k}: ${text(f.v)}`).join(" | ")}`.replace(/\s+/g, " "), has: (type: unknown) => all.some((e) => e.type === type) };
}
const description = async (lang = "en") => String((await page.generateMetadata(args(lang))).description);
const shareLine = async (lang = "en") => {
  await OG({ params: Promise.resolve({ lang, slug: "fixture" }) });
  return h.og.at(-1)!.subline;
};

const EARLY = {
  en: /No longer in the buyer's feed\. Look for the official notice on ([^{}.]+)\./g,
  fr: /N'est plus dans les données de l'acheteur\. Cherchez l'avis officiel sur ([^{}.]+)\./g,
  es: /Ya no aparece en los datos del comprador\. Busque el aviso oficial en ([^{}.]+)\./g,
};

const PORTAL = { en: "the City of Toronto bid portal", fr: "le portail d'appels d'offres de la Ville de Toronto", es: "el portal de licitaciones de la Ciudad de Toronto" };

describe("a tender pulled before its closing date", () => {
  it.each([["en", "2027"], ["fr", "2027"], ["es", "2027"]] as const)("%s: never says it closed on a day still to come", async (lang, year) => {
    h.tender = closedOn(TORONTO, "2027-01-20");
    const shown = await view(lang);
    expect(shown.text).not.toContain(year);
    const named = [...shown.text.matchAll(EARLY[lang])].map((m) => m[1]);
    expect(named).toEqual([PORTAL[lang], PORTAL[lang]]); // the heading and the side column
    expect(await description(lang)).not.toContain(year);
    expect(await shareLine(lang)).toBeUndefined();
  });

  it("one whose closing date has passed still gives the date everywhere", async () => {
    h.tender = closedOn(TORONTO, "2026-12-30");
    const shown = await view();
    expect(shown.text).toContain("This one closed on December 30, 2026.");
    expect(shown.text).not.toMatch(EARLY.en);
    expect(await description()).toContain("Closed December 30, 2026.");
  });
});

describe("an open public tender", () => {
  it.each([
    ["en", "Check the notice for the exact time.", "If anything here differs from the official notice, the official notice governs."],
    ["fr", "Vérifiez l'heure exacte dans l'avis.", "c'est l'avis officiel qui prévaut."],
    ["es", "Verifique la hora exacta en el aviso.", "prevalece el aviso oficial."],
  ])("%s: sends the reader to the notice for the hour, and says which one governs", async (lang, hour, governs) => {
    const shown = await view(lang);
    expect(shown.text).toContain(hour);
    expect(shown.text).toContain(governs);
  });

  it("says nothing about the hour once closed, on an ongoing list, or on a private job", async () => {
    for (const tender of [closedOn(TORONTO, "2026-12-30"), { ...TORONTO, deadline: null }, PRIVATE]) {
      h.tender = tender;
      expect((await view()).text).not.toContain("exact time");
    }
  });

  it("counts its last day where the job is", async () => {
    vi.setSystemTime(new Date("2027-01-01T05:30:00Z")); // 12:30 am in Toronto, 9:30 pm on December 31 in Vancouver
    h.tender = { ...TORONTO, regionName: "Vancouver", city: "Vancouver", province: "British Columbia", deadline: "2026-12-31" };
    expect((await view()).text).toContain("Closes today");
    vi.setSystemTime(new Date("2026-12-31T05:30:00Z")); // still December 30 in Vancouver
    expect((await view()).text).toContain("Closes tomorrow");
  });

  it("gives the day its feed was last read, only when known", async () => {
    expect((await view()).text).not.toContain("Last read");
    h.feeds = new Map([["some-other-feed", "2026-12-31T12:00:00Z"]]);
    expect((await view()).text).not.toContain("Last read");
    h.feeds = new Map([["toronto", "2026-12-31T12:00:00Z"]]);
    expect((await view()).text).toMatch(/Last read from [^{}]+: December 31, 2026\./);
    expect((await view("fr")).text).toMatch(/Dernière lecture sur [^{}]+ : 31 décembre 2026\./);
    expect((await view("es")).text).toMatch(/Última lectura en [^{}]+: 31 de diciembre de 2026\./);
    h.tender = { ...PRIVATE, slug: TORONTO.slug };
    expect((await view()).text).not.toContain("Last read");
  });
});

describe("a paid member on a closed listing", () => {
  const show = (tender: RfpListItem) => { h.member = true; h.tender = tender; h.full = full(tender); return view(); };

  it("public tender: reads it all, and the link is the official notice, not a place to bid", async () => {
    const open = await show(TORONTO);
    const bidLabel = open.links.filter((l) => l.href === "https://notice.example.test/1").map((l) => l.label);
    const closed = await show(closedOn(TORONTO, "2026-12-30"));
    for (const kept of ["FULL SCOPE TEXT", "FULL REQUIREMENTS TEXT", "HOW TO SUBMIT TEXT", "Fixture Contact", "This one closed on December 30, 2026."]) expect(closed.text).toContain(kept);
    expect(closed.has(SaveButton)).toBe(true);
    const labels = closed.links.filter((l) => l.href === "https://notice.example.test/1").map((l) => l.label);
    expect(labels).toContain("Official notice ↗");
    expect(labels).toHaveLength(2);
    // The open page's side button asks for a bid; that label is gone.
    const action = bidLabel.filter((l) => !labels.includes(l));
    expect(action.length).toBeGreaterThan(0);
    for (const l of action) expect(closed.text).not.toContain(l);
  });

  it("private job: a closed note in place of the respond button", async () => {
    const open = await show(PRIVATE);
    expect(open.has(ExpressInterestDialog)).toBe(true);
    const closed = await show(closedOn(PRIVATE, "2026-12-30"));
    expect(closed.has(ExpressInterestDialog)).toBe(false);
    expect(closed.text).toContain("This RFP is closed.");
    for (const kept of ["FULL SCOPE TEXT", "HOW TO SUBMIT TEXT", "Fixture Contact"]) expect(closed.text).toContain(kept);
    expect(closed.has(SaveButton)).toBe(true);
  });
});

describe("the share image", () => {
  const AWARD = { ...TORONTO, slug: "fixture-roof-cba-cb-1", status: "closed", deadline: "2026-12-10" };
  it.each([
    ["en", "Closes January 20, 2027", "Closed December 30, 2026", "Awarded December 10, 2026"],
    ["fr", "Clôture le 20 janvier 2027", "Fermé le 30 décembre 2026", "Octroyé le 10 décembre 2026"],
    ["es", "Cierra el 20 de enero de 2027", "Cerró el 30 de diciembre de 2026", "Adjudicado el 10 de diciembre de 2026"],
  ])("%s: closes, closed or awarded, as the listing is", async (lang, closes, closed, awarded) => {
    expect(await shareLine(lang)).toBe(closes);
    h.tender = closedOn(TORONTO, "2026-12-30");
    expect(await shareLine(lang)).toBe(closed);
    h.tender = AWARD;
    expect(await shareLine(lang)).toBe(awarded);
  });
});

describe("the board's recent awards line", () => {
  it("promises only what the emails do", async () => {
    const { getDictionary } = await import("@/i18n/dictionaries");
    const body = (lang: "en" | "fr" | "es") => getDictionary(lang).board.recent.body;
    expect(body("en")).toContain("Trade Pro match emails also show recent awards near you.");
    for (const lang of ["en", "fr", "es"] as const) expect(body(lang)).not.toMatch(/alerted the day|le jour même|el mismo día/);
  });
});
