import { isValidElement } from "react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { BadgeInstallCard } from "@/components/dashboard/badge-install-card";
import { ActivateButton } from "@/components/dashboard/billing-actions";
import { DashHero } from "@/components/dashboard/dash-hero";
import { PaymentFailedNotice } from "@/components/dashboard/plan-status";
import { WebsiteLinkCard } from "@/components/dashboard/website-link-card";
import { TrialStartForm, TrialStatus } from "@/components/leads/trial";
import type { RfpListItem } from "@/lib/data/types";

/**
 * On the live site each of these is a trip to the database, about a third of a
 * second. A signed-in member's dashboard and tender pages once made them one
 * after another and took 6 to 7 seconds (Dec 23, 2026). So: every read starts
 * before the first one comes back, unless it needs another's answer.
 */
const h = vi.hoisted(() => {
  const log: string[] = [];
  const read = <T,>(name: string, value: T) => async () => {
    log.push(`start ${name}`);
    await new Promise((r) => setTimeout(r, 15));
    log.push(`end ${name}`);
    return value;
  };
  const session = {
    userId: "u1", paid: false, paymentFailed: false, hasTradeAccess: false, hasIntelAccess: false,
    trial: { status: "none", startedAt: null, endsAt: null, daysLeft: 0 },
    profile: { primary_role: "trade", onboarding_completed: true, status: "active" },
    organization: { id: "o1", name: "Fixture Pest", slug: "fixture-pest", organization_type: "trade_company", status: "active", profile_status: "approved", province: "Quebec", country: "Canada" },
  };
  const deadline = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
  const tender = {
    slug: "fixture-pest-control-qc-aop2026-1", title: "Fixture pest control", summary: "Public tender from Fixture University, posted on SEAO.",
    categories: ["Pest Control"], regionName: "Quebec", propertyTypeName: null, city: null, province: "Quebec", deadline, isDemo: false,
    photoUrls: [], status: "open", sourceType: "public_source",
  } as unknown as RfpListItem;
  return { log, read, session, tender, member: session as typeof session | null };
});

vi.mock("server-only", () => ({}));
vi.mock("@/lib/access/access", async (original) => ({
  ...(await original<typeof import("@/lib/access/access")>()),
  requireRole: async () => h.session, isDemoMode: () => false,
  getSession: () => h.read("member", h.member)(), hasActiveTradeAccess: async () => false,
}));
vi.mock("@/lib/d1/staging-config", async (original) => ({ ...(await original<typeof import("@/lib/d1/staging-config")>()), isVpsLiveCustomerAuth: () => true }));
vi.mock("@/lib/visitor-geo.server", () => ({ getVisitorCountry: async () => ({ country: "CA", province: "Quebec" }), getVisitorMarket: async () => "CA" }));
vi.mock("@/lib/d1/http-binding", () => ({ vpsAppDatabase: () => ({ prepare: () => ({ bind: () => ({ all: h.read("company trades", { results: [{ slug: "pest-control" }] }) }) }) }) }));
vi.mock("@/lib/data/rfps", async (original) => ({
  ...(await original<typeof import("@/lib/data/rfps")>()),
  listRfps: h.read("board", []), getRfpTeaser: h.read("tender", h.tender), getFullRfp: h.read("full tender", null), getPublicTenderNoticeUrl: h.read("notice", "https://notice.example.test/1"),
}));
vi.mock("@/lib/alerts/match-server", () => ({ loadCompanyMatches: h.read("matches", { state: "needs_profile", missing: { trades: true, regions: true } }) }));
vi.mock("@/lib/projects/server", async (original) => ({ ...(await original<typeof import("@/lib/projects/server")>()), projectsReady: h.read("photos ready", true), listMyProjects: h.read("my projects", []) }));
vi.mock("@/lib/projects/manage", async (original) => ({ ...(await original<typeof import("@/lib/projects/manage")>()), portfolioReady: async () => true }));
vi.mock("@/lib/leads/load", () => ({ getMemberMarket: h.read("market", { profile: {}, counts: {} }) }));
vi.mock("@/lib/insights/dashboard", () => ({ dashboardInsights: h.read("insights", null) }));
vi.mock("@/lib/entitlement/missed-bids-server", () => ({ loadMissedBids: h.read("missed bids", null) }));
vi.mock("@/lib/entitlement/usage-server", () => ({ loadTrialUsage: h.read("usage", null) }));
vi.mock("@/lib/d1/saved-page", () => ({ loadSavedRfps: h.read("saved", [{ slug: "fixture-pest-control-qc-aop2026-1" }]) }));
vi.mock("@/lib/bid-room/store", async (original) => ({
  ...(await original<typeof import("@/lib/bid-room/store")>()),
  listRooms: h.read("bid rooms", new Map([["fixture-pest-control-qc-aop2026-1", { job: {} }], ["fixture-not-saved", { job: {} }]])),
}));
vi.mock("@/lib/d1/vps-rfp-interest", () => ({ countVpsTradeInterests: h.read("interests", 0), readVpsRfpRespondState: h.read("respond", null) }));
vi.mock("@/lib/data/price-benchmarks-load", async (original) => ({
  ...(await original<typeof import("@/lib/data/price-benchmarks-load")>()),
  benchmarksForTrades: h.read("benchmarks", []), benchmarkForListing: async () => null, loadBenchmarkData: async () => null,
}));
vi.mock("@/lib/bid-check/data", () => ({ getBidCheckBySlug: h.read("checklist", null) }));
vi.mock("@/lib/rfp-detail/changes", async (original) => ({ ...(await original<typeof import("@/lib/rfp-detail/changes")>()), loadRfpChanges: h.read("changes", []) }));
// Shared snapshots: memory or the page cache on the live site, not a trip per visit.
vi.mock("@/lib/data/rfp-counts", () => ({ getOpenRfpCounts: async () => ({ totalOpen: 0, regionMatchCount: 0 }) }));
vi.mock("@/lib/data/trade-city", async (original) => ({ ...(await original<typeof import("@/lib/data/trade-city")>()), listAllRfpsCached: async () => [] }));
vi.mock("@/lib/data/taxonomy", async (original) => ({ ...(await original<typeof import("@/lib/data/taxonomy")>()), getCategories: async () => [], getRegions: async () => [] }));
vi.mock("@/lib/buyers/load", async (original) => ({ ...(await original<typeof import("@/lib/buyers/load")>()), loadBuyers: async () => ({ pages: [], categories: [] }) }));
vi.mock("@/lib/sponsors/data", async (original) => ({ ...(await original<typeof import("@/lib/sponsors/data")>()), getSponsorSnapshot: async () => [] }));
vi.mock("@/lib/insights/load", async (original) => ({ ...(await original<typeof import("@/lib/insights/load")>()), positioningForListing: async () => null }));
vi.mock("@/lib/data/award-intel", async (original) => ({ ...(await original<typeof import("@/lib/data/award-intel")>()), getAwardIndex: async () => [] }));
vi.mock("@/lib/open-data/load", async (original) => ({ ...(await original<typeof import("@/lib/open-data/load")>()), loadOpenDataAwardRows: async () => [] }));

/** Reads in waves: a wave is everything that started before any read of the wave had come back. */
function waves(): string[][] {
  const out: string[][] = [[]];
  let ended = false;
  for (const line of h.log) {
    if (line.startsWith("end ")) { ended = true; continue; }
    if (ended) { out.push([]); ended = false; }
    out.at(-1)!.push(line.slice(6));
  }
  return out.map((w) => w.sort());
}

let DashboardPage: typeof import("@/app/[lang]/dashboard/page").default;
let TenderPage: typeof import("@/app/[lang]/(v3)/rfps/[slug]/page").default;
// Both pages are big. Loaded here, a busy computer can't run a test out of time while it loads one.
beforeAll(async () => {
  DashboardPage = (await import("@/app/[lang]/dashboard/page")).default;
  TenderPage = (await import("@/app/[lang]/(v3)/rfps/[slug]/page")).default;
}, 180_000);

beforeEach(() => {
  h.log.length = 0;
  h.member = h.session;
});

const openTender = () => TenderPage({ params: Promise.resolve({ lang: "en", slug: h.tender.slug }), searchParams: Promise.resolve({}) });

describe("a member's pages ask for everything at once", () => {
  it("dashboard: only the reads that need another's answer wait for it", async () => {
    const page = await DashboardPage({ params: Promise.resolve({ lang: "en" }) });
    const [first, ...rest] = waves();
    expect(first).toEqual(["bid rooms", "board", "company trades", "interests", "market", "matches", "missed bids", "photos ready", "saved"]);
    // Trades name the benchmarks, the market feeds the insights, and projects are asked for once photos are on.
    expect(rest.flat().sort()).toEqual(["benchmarks", "insights", "my projects"]);
    // One job is saved and has a room, one has a room and no bookmark: My bids lists two, and so says the tile.
    const hero = (page.props.children as { props?: { stats?: object[] } }[]).find((c) => c?.props?.stats);
    expect(hero?.props?.stats).toContainEqual({ label: "My bids", value: "2", href: "/dashboard/saved-rfps" });
  });

  it("tender page: the tender with the member, then the rest of the page together", async () => {
    await openTender();
    expect(waves()).toEqual([["member", "tender"], ["changes", "checklist", "notice", "saved"]]);
  });

  it("tender page, signed out: nothing of a member's is read", async () => {
    h.member = null;
    await openTender();
    expect(waves()).toEqual([["member", "tender"], ["changes", "checklist"]]);
  });
});

/** Is this component anywhere in what a page returned? */
function contains(node: unknown, type: unknown): boolean {
  if (Array.isArray(node)) return node.some((n) => contains(n, type));
  if (!isValidElement(node)) return false;
  return node.type === type || contains((node.props as { children?: unknown }).children, type);
}

/** Every address the page's own elements link to. */
function links(node: unknown): string[] {
  if (Array.isArray(node)) return node.flatMap(links);
  if (!isValidElement(node)) return [];
  const { href, children } = node.props as { href?: string; children?: unknown };
  return [...(href ? [href] : []), ...links(children)];
}

it("the member home says when the last payment failed, and doesn't sell the plan again next to it", async () => {
  const shown = async () => {
    h.log.length = 0;
    const page = await DashboardPage({ params: Promise.resolve({ lang: "en" }) });
    const parts = page.props.children as { type?: unknown; props?: { stats?: { label: string }[]; paid?: boolean; paymentFailed?: boolean } }[];
    return {
      linkCardKnows: parts.find((c) => c?.type === WebsiteLinkCard)!.props!.paymentFailed,
      notice: contains(page, PaymentFailedNotice),
      calledFree: parts.find((c) => c?.type === DashHero)!.props!.stats!.some((s) => s.label === "Subscription"),
      yourTrialEnded: !parts.find((c) => c?.type === TrialStatus)!.props!.paid,
      bidsYouMissed: h.log.includes("start missed bids"),
      prices: contains(page, ActivateButton),
    };
  };
  expect(await shown()).toEqual({ linkCardKnows: false, notice: false, calledFree: true, yourTrialEnded: true, bidsYouMissed: true, prices: true });
  h.session.paymentFailed = true;
  try {
    expect(await shown()).toEqual({ linkCardKnows: true, notice: true, calledFree: false, yourTrialEnded: false, bidsYouMissed: false, prices: false });
  } finally {
    h.session.paymentFailed = false;
  }
});

it("the member home of a company that is off the site offers nothing that cannot work", async () => {
  const offers = async () => {
    const page = await DashboardPage({ params: Promise.resolve({ lang: "en" }) });
    const hero = (page.props.children as { type?: unknown; props?: { secondary?: { href: string } } }[]).find((c) => c?.type === DashHero);
    return [
      hero?.props?.secondary?.href, ...[BadgeInstallCard, WebsiteLinkCard, TrialStartForm].map((card) => contains(page, card)),
      links(page).includes("/dashboard/projects/new"),
    ];
  };
  expect(await offers()).toEqual(["/directory/fixture-pest", true, true, true, true]);
  h.session.organization.status = "suspended"; // hidden when its plan ended: no public page, and a trial or a photo is refused
  try {
    expect(await offers()).toEqual([undefined, false, false, false, false]);
  } finally {
    h.session.organization.status = "active";
  }
});
