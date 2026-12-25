import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

vi.mock("server-only", () => ({}));
vi.mock("@/i18n/server", async () => {
  const { getDictionary } = await import("@/i18n/dictionaries");
  return {
    getLang: () => "en",
    getT: (ns: string) => (getDictionary("en") as unknown as Record<string, unknown>)[ns],
  };
});
vi.mock("@/i18n/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>{children}</a>
  ),
}));

const REP = vi.hoisted(() => ({ value: null as unknown }));
vi.mock("@/lib/karma/data", () => ({ getOrgReputation: async () => REP.value }));

import { renderToStaticMarkup } from "react-dom/server";
import { BROAD_TRADES, BidCriteriaCard, activityTiles } from "@/components/dashboard/bid-criteria-card";
import { ReputationCard, reputationSteps } from "@/components/karma/reputation-card";
import { MarketPanel } from "@/components/leads/market-panel";
import { marketTiles } from "@/lib/leads/market-sub";
import { levelProgress } from "@/lib/karma/rules";
import leadsMessages from "@/i18n/messages/leads";
import type { SessionContext } from "@/lib/access/access";
import type { CompanyMatches } from "@/lib/alerts/match-server";
import type { MemberMarket } from "@/lib/leads/load";
import type { MarketCounts } from "@/lib/leads/match";

/**
 * The trade dashboard's first screen (Rishon, Dec 8, 2026: "hella empty",
 * "in your face"): a new free account reads its bid criteria, the tenders
 * that match them and one reputation step, not eight numbers, three of them 0.
 */

const ready = (trades: number, regions = 2): CompanyMatches => ({ state: "ready", country: "CA", matches: [], criteria: { trades, regions } });

describe("page order", () => {
  const src = readFileSync(join(process.cwd(), "src/app/[lang]/dashboard/page.tsx"), "utf8");
  const at = (tag: string) => src.indexOf(tag);

  it("bid criteria, then matching tenders, then reputation, then the wider market", () => {
    const order = ["<DashHero", "<BidCriteriaCard", "<MatchesSection", "<ReputationCard", "<MarketPanel", "<ProfileCompletionCard"].map(at);
    expect(order.every((i) => i > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it("the matches still come from the alert email's rule, and nothing else", () => {
    expect(src).toContain("loadCompanyMatches(session, country)");
    expect(src.match(/<MatchesSection/g)).toHaveLength(1);
  });

  it("the hero's saved and interest tiles go through activityTiles", () => {
    expect(src).toContain("...activityTiles(activity");
    expect(src).not.toContain("activity.saved != null");
  });
});

describe("hero tiles", () => {
  const labels = { saved: "Saved RFPs", interests: "Interests submitted" };
  it("a new account does not open on two zeros", () => {
    expect(activityTiles({ saved: 0, interests: 0 }, labels, "en")).toEqual([]);
    expect(activityTiles({ saved: null, interests: null }, labels, "en")).toEqual([]);
  });
  it("real activity shows", () => {
    expect(activityTiles({ saved: 3, interests: 0 }, labels, "en")).toEqual([{ label: "Saved RFPs", value: "3", href: "/dashboard/saved-rfps" }]);
    expect(activityTiles({ saved: 1, interests: 2 }, labels, "en")).toHaveLength(2);
  });
});

describe("market count tiles", () => {
  const counts = (o: Partial<MarketCounts>): MarketCounts => ({ openBids: 0, projects: 0, permits: 0, applications: 0, winners: 0, packages: 0, total: 0, ...o });
  it("a tile that would read 0 is left out", () => {
    const tiles = marketTiles(leadsMessages.en, counts({ openBids: 437, projects: 317, winners: 170 }), "CA");
    expect(tiles.map((x) => x.label)).toEqual(["Open bids", "Projects & permits", "Contractors who won work"]);
    expect(marketTiles(leadsMessages.en, counts({}), "CA")).toEqual([]);
  });
  it("projects and permits are Canada only", () => {
    expect(marketTiles(leadsMessages.en, counts({ openBids: 5, projects: 9 }), "US").map((x) => x.label)).toEqual(["Open bids"]);
  });

  it("the leads a free member doesn't see: a free trial, or Billing for a plan that is off until it's paid", () => {
    const market = {
      profile: {}, counts: counts({ openBids: 40, total: 40 }), leads: [], tradeNames: ["Roofing"],
      scope: { place: "Ontario", provinces: 1 }, missing: { trades: false, areas: false },
    } as unknown as MemberMarket;
    const teaser = (paymentFailed: boolean) => {
      const session = {
        paid: false, paymentFailed, hasTradeAccess: false, trial: { status: "none" },
        organization: { organization_type: "trade_company", status: "active", profile_status: "approved" },
      } as unknown as SessionContext;
      const html = renderToStaticMarkup(<MarketPanel market={market} session={session} country="CA" />);
      return { trial: html.includes('data-action="start-trial"'), billing: html.includes('href="/dashboard/billing') };
    };
    expect(teaser(false)).toEqual({ trial: true, billing: false });
    expect(teaser(true)).toEqual({ trial: false, billing: true });
  });
});

describe("bid criteria card", () => {
  it("nothing saved: the first step, one button to the trades and regions form", () => {
    const html = renderToStaticMarkup(<BidCriteriaCard result={{ state: "needs_profile", missing: { trades: true, regions: true } }} />);
    expect(html).toContain("Set your bid criteria");
    expect(html).toContain('href="/dashboard/company#services"');
    expect(html.match(/<a /g)).toHaveLength(1);
  });

  it("saved: one line and an edit link", () => {
    const html = renderToStaticMarkup(<BidCriteriaCard result={ready(2, 3)} />);
    expect(html).toContain("2 trades · 3 regions");
    expect(html).toContain(">Edit<");
    expect(html).not.toContain("almost every tender matches");
  });

  it("every trade ticked: says the list is too wide to use, with one button", () => {
    const html = renderToStaticMarkup(<BidCriteriaCard result={ready(45, 60)} />);
    expect(html).toContain("You picked 45 trades, so almost every tender matches.");
    expect(html).toContain("Narrow my criteria");
    expect(renderToStaticMarkup(<BidCriteriaCard result={ready(BROAD_TRADES - 1)} />)).not.toContain("Narrow my criteria");
  });

  it("matches unreadable: nothing", () => {
    expect(renderToStaticMarkup(<BidCriteriaCard result={{ state: "unavailable" }} />)).toBe("");
  });
});

describe("reputation checklist", () => {
  it("to-do steps first, in order; a step is done only with points on the ledger", () => {
    const fresh = reputationSteps({}, "trade", "/dashboard/company");
    expect(fresh.map((s) => s.key)).toEqual(["profile_approved", "vendor_verified", "project_verified_review", "forum", "gc"]);
    expect(fresh.every((s) => !s.done)).toBe(true);
    const some = reputationSteps({ profile_approved: 20, forum_answer_upvote: 5 }, "trade", "/dashboard/company");
    expect(some.map((s) => [s.key, s.done])).toEqual([
      ["vendor_verified", false], ["project_verified_review", false], ["gc", false], ["profile_approved", true], ["forum", true],
    ]);
    expect(reputationSteps({}, "pm", null).map((s) => s.key)).toEqual(["profile_approved", "vendor_verified", "rfp", "forum"]);
  });

  it("a new account sees one button, on its next step, and no empty ledger", async () => {
    REP.value = { ready: true, score: 0, raw: 0, decay: 1, lastEarnedAt: null, level: 1, progress: levelProgress(0), ledger: [], byKind: {} };
    const html = renderToStaticMarkup(await ReputationCard({ orgId: "org", audience: "trade", profileHref: "/dashboard/company" }) as React.ReactElement);
    expect(html.match(/data-next="1"/g)).toHaveLength(1);
    expect(html).toMatch(/href="\/dashboard\/company"[^>]*data-next="1"[^>]*>Finish my profile</);
    expect(html).toContain("+20 points");
    expect(html).toContain("from +5 points");
    expect(html).not.toContain("No points yet");
    expect(html).not.toContain("How you earned it");
  });

  it("an approved company's next step moves on, and its finished step is ticked", async () => {
    REP.value = { ready: true, score: 20, raw: 20, decay: 1, lastEarnedAt: null, level: 1, progress: levelProgress(20), byKind: { profile_approved: 20 },
      ledger: [{ id: "1", kind: "profile_approved", points: 20, counted: 20, reason: null, createdAt: "2026-12-01T00:00:00Z", reversed: false, capped: null }] };
    const html = renderToStaticMarkup(await ReputationCard({ orgId: "org", audience: "trade", profileHref: "/dashboard/company" }) as React.ReactElement);
    expect(html).toMatch(/href="\/contact"[^>]*data-next="1"[^>]*>Ask to be verified</);
    expect(html).toMatch(/data-step="profile_approved" data-done="1"/);
    expect(html).toContain("How you earned it");
  });
});
