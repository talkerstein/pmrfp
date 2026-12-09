import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";

vi.mock("server-only", () => ({}));

let LANG: "en" | "fr" | "es" = "en";
vi.mock("@/i18n/server", async () => {
  const { getDictionary } = await import("@/i18n/dictionaries");
  return {
    getLang: () => LANG,
    getT: (ns: string) => (getDictionary(LANG) as unknown as Record<string, unknown>)[ns],
  };
});
vi.mock("@/i18n/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>{children}</a>
  ),
}));
const COOKIES = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (COOKIES.has(name) ? { name, value: COOKIES.get(name)! } : undefined) }),
}));

import { renderToStaticMarkup } from "react-dom/server";
import { MatchReasons, MatchesSection, matchTile } from "@/components/dashboard/matches-section";
import { MatchesUpgradeCard } from "@/components/dashboard/matches-upgrade-card";
import type { CompanyMatches, MatchedTender } from "@/lib/alerts/match-server";
import type { SessionContext } from "@/lib/access/access";
import type { RfpListItem } from "@/lib/data/types";
import { nudgeCookieName, writeNudgeMemory } from "@/lib/growth/nudge";

const item = (slug: string, over: Partial<RfpListItem> = {}): RfpListItem => ({
  slug,
  title: `Roof replacement ${slug}`,
  summary: null,
  categories: ["Roofing"],
  regionName: "Toronto",
  propertyTypeName: null,
  city: null,
  province: "Ontario",
  deadline: "2099-12-12T17:00:00Z",
  isDemo: false,
  photoUrls: [],
  status: "open",
  sourceType: null,
  ...over,
});
const match = (slug: string, over: Partial<MatchedTender> = {}): MatchedTender => ({ item: item(slug), trades: ["Roofing"], region: "Toronto", ...over });
const ready = (n: number, country: "CA" | "US" = "CA"): CompanyMatches => ({
  state: "ready",
  country,
  matches: Array.from({ length: n }, (_, i) => match(`t${i}`)),
  criteria: { trades: 1, regions: 1 },
});

const session = (over: Record<string, unknown> = {}) =>
  ({ organization: { organization_type: "trade_company" }, hasTradeAccess: false, paid: false, trial: null, ...over }) as unknown as SessionContext;

/** Renders a server component tree whose top levels are async (MatchesUpgradeCard → Nudge → NudgeFrame). */
async function html(node: ReactElement | null | Promise<ReactElement | null>): Promise<string> {
  let el = (await node) as ReactElement<Record<string, unknown>> | null;
  while (el && typeof el.type === "function" && el.type.constructor.name === "AsyncFunction") {
    el = await (el.type as (p: unknown) => Promise<ReactElement<Record<string, unknown>> | null>)(el.props);
  }
  return el ? renderToStaticMarkup(el) : "";
}

const MONTHLY = process.env.STRIPE_PRICE_TRADE_PRO_MONTHLY;
beforeEach(() => {
  LANG = "en";
  COOKIES.clear();
  delete process.env.STRIPE_PRICE_TRADE_PRO_MONTHLY;
});
afterEach(() => {
  if (MONTHLY === undefined) delete process.env.STRIPE_PRICE_TRADE_PRO_MONTHLY;
  else process.env.STRIPE_PRICE_TRADE_PRO_MONTHLY = MONTHLY;
});

describe("why a tender matches", () => {
  it("names the trade, the region and the closing day", () => {
    const out = renderToStaticMarkup(<MatchReasons match={match("a")} />);
    expect(out).toContain("Your trade: Roofing");
    expect(out).toContain("Your region: Toronto");
    expect(out).toContain("Closes Dec 12");
  });

  it("leaves out what it doesn't know, and speaks French", () => {
    const out = renderToStaticMarkup(<MatchReasons match={match("a", { region: null, item: item("a", { deadline: null }) })} />);
    expect(out).toContain("Your trade: Roofing");
    expect(out).not.toContain("Your region");
    expect(out).not.toContain("Closes");
    LANG = "fr";
    expect(renderToStaticMarkup(<MatchReasons match={match("a")} />)).toContain("Ferme le 12 déc.");
  });
});

describe("the hero tile", () => {
  it("shows the true count, a prompt, or nothing", () => {
    expect(matchTile(ready(7))).toMatchObject({ label: "Tenders that match you", value: "7", href: "/dashboard/rfps" });
    expect(matchTile(ready(0))).toMatchObject({ value: "0" });
    expect(matchTile({ state: "needs_profile", missing: { trades: true, regions: false } })).toMatchObject({
      value: "Add your trades",
      prompt: true,
      href: "/dashboard/company#services",
    });
    expect(matchTile({ state: "unavailable" })).toBeNull();
  });
});

describe("the matches section", () => {
  it("lists the top five with reasons and links to the rest", () => {
    const out = renderToStaticMarkup(<MatchesSection result={ready(7)} />);
    expect(out.match(/class="pf-opp"/g)).toHaveLength(5);
    expect(out.match(/class="dash-why"/g)).toHaveLength(5);
    expect(out).toContain("Tenders that match you");
    expect(out).toContain("Open tenders in Canada in your trades and regions");
    expect(out).toContain("See all 7 in your feed");
  });

  it("says plainly when nothing matches, with every open tender in the same country one click away", () => {
    const ca = renderToStaticMarkup(<MatchesSection result={ready(0)} />);
    expect(ca).toContain("No open tenders match your trades and regions right now.");
    expect(ca).toContain('href="/dashboard/rfps?show=all"');
    expect(ca).toContain("See all open tenders in Canada");
    const us = renderToStaticMarkup(<MatchesSection result={ready(0, "US")} />);
    expect(us).toContain("See all open tenders in the U.S.");
    expect(us).not.toContain("Canada");
  });

  it("asks for trades and regions instead of showing a number", () => {
    const out = renderToStaticMarkup(<MatchesSection result={{ state: "needs_profile", missing: { trades: true, regions: true } }} />);
    expect(out).toContain("Add your trades and regions");
    expect(out).toContain('href="/dashboard/company#services"');
    expect(out).not.toMatch(/>0</);
  });

  it("draws nothing when the matches can't be read", () => {
    expect(renderToStaticMarkup(<MatchesSection result={{ state: "unavailable" }} />)).toBe("");
  });
});

describe("the Trade Pro card under the matches", () => {
  it("gives a free trade the real count and the real price, and counts the click", async () => {
    const out = await html(MatchesUpgradeCard({ session: session(), count: 12 }));
    expect(out).toContain("12 open tenders match your trades and regions.");
    expect(out).toContain("Trade Pro shows the full details: scope, documents and buyer contact. $249 CAD/year.");
    expect(out).toContain('href="/dashboard/billing?plan=pro&amp;interval=annual"');
    expect(out).toContain('data-track="upgrade_clicked"');
    expect(out).toContain('data-where="dashboard_matches"');
    expect(out).toContain('aria-label="Hide for 7 days"');
    expect(out).toContain('data-nudge="matches-upgrade"');
    // No countdowns, scarcity or urgency in what it says.
    const text = out.replace(/<[^>]+>/g, " ").toLowerCase();
    expect(text).not.toMatch(/only|left|hurry|expires|today|last chance|\d+ (days?|hours?) to/);
  });

  it("offers monthly only when monthly is on sale, and says 1 tender in the singular", async () => {
    process.env.STRIPE_PRICE_TRADE_PRO_MONTHLY = "price_test";
    const out = await html(MatchesUpgradeCard({ session: session(), count: 1 }));
    expect(out).toContain("1 open tender matches your trades and regions.");
    expect(out).toContain("$29 CAD/month or $249 CAD/year.");
    expect(out).toContain("interval=monthly");
  });

  it("hides itself with no real count", async () => {
    expect(await html(MatchesUpgradeCard({ session: session(), count: 0 }))).toBe("");
    expect(await html(MatchesUpgradeCard({ session: session(), count: null }))).toBe("");
  });

  it("is for free trades only: not Pro, comped, on a trial or a supplier", async () => {
    for (const s of [
      session({ hasTradeAccess: true, paid: true }),
      session({ paid: true }),
      session({ hasTradeAccess: true, trial: { status: "active" } }),
      session({ organization: { organization_type: "supplier" } }),
    ]) {
      expect(await html(MatchesUpgradeCard({ session: s, count: 12 }))).toBe("");
    }
  });

  it("shows at most once a day and stays hidden for a week after 'hide'", async () => {
    const cookie = nudgeCookieName("matches-upgrade");
    COOKIES.set(cookie, writeNudgeMemory({ shownAt: Date.now() - 3_600_000, dismissedAt: null }));
    expect(await html(MatchesUpgradeCard({ session: session(), count: 12 }))).toBe("");
    COOKIES.set(cookie, writeNudgeMemory({ shownAt: Date.now() - 3 * 86_400_000, dismissedAt: Date.now() - 3 * 86_400_000 }));
    expect(await html(MatchesUpgradeCard({ session: session(), count: 12 }))).toBe("");
    COOKIES.set(cookie, writeNudgeMemory({ shownAt: Date.now() - 2 * 86_400_000, dismissedAt: null }));
    expect(await html(MatchesUpgradeCard({ session: session(), count: 12 }))).toContain("12 open tenders");
  });
});
