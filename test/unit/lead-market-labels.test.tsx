import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { renderToStaticMarkup } from "react-dom/server";
import { buildLeadProfile, marketScope, matchLeads, type RegionRow, type TradeRow } from "@/lib/leads/match";
import { marketSubLine } from "@/lib/leads/market-sub";
import { leadAlertArea } from "@/lib/leads/alerts";
import { leadsForViewer } from "@/lib/leads/view";
import { LeadList } from "@/components/leads/lead-list";
import leadsMessages from "@/i18n/messages/leads";
import type { MajorProject } from "@/lib/major-projects/data";

/**
 * Found live Dec 8, 2026: a company that ticked every trade and every
 * province saw "Elevator Services, Building Automation, Energy Efficiency in
 * British Columbia" over a list of Edmonton projects labelled "Your city".
 * The matches were right; the heading named three trades and one province,
 * and a city picked as a service area was called the company's own.
 */

const REGIONS: RegionRow[] = [
  { id: "r-ca", slug: "canada", name: "Canada", province: null, country: "Canada", parent_id: null },
  { id: "r-bc", slug: "british-columbia", name: "British Columbia", province: "British Columbia", country: "Canada", parent_id: "r-ca" },
  { id: "r-ab", slug: "alberta", name: "Alberta", province: "Alberta", country: "Canada", parent_id: "r-ca" },
  { id: "r-edm", slug: "edmonton", name: "Edmonton", province: "Alberta", country: "Canada", parent_id: "r-ab" },
  { id: "r-on", slug: "ontario", name: "Ontario", province: "Ontario", country: "Canada", parent_id: "r-ca" },
];

const TRADES: TradeRow[] = [
  { id: "t1", slug: "elevator-services", name: "Elevator Services" },
  { id: "t2", slug: "building-automation", name: "Building Automation" },
  { id: "t3", slug: "energy-efficiency", name: "Energy Efficiency" },
  { id: "t4", slug: "general-contracting", name: "General Contracting" },
  { id: "t5", slug: "concrete-and-asphalt", name: "Concrete and Asphalt" },
];

const t = leadsMessages.en;

/** Every trade, three provinces and one city inside them, no company address: the live account. */
function everything(org: { city?: string | null; province?: string | null } = {}) {
  return buildLeadProfile({
    country: "CA",
    org: { city: org.city ?? null, province: org.province ?? null },
    tradeSlugs: TRADES.map((x) => x.slug),
    regionIds: ["r-bc", "r-ab", "r-edm", "r-on"],
    regions: REGIONS,
    trades: TRADES,
  });
}

function lrt(): MajorProject {
  return {
    id: "lrt",
    slug: "capital-line-south",
    source: "alberta-major-projects",
    name: "Capital Line South Extension",
    description: "LRT extension",
    category: "infrastructure",
    status: "under_construction",
    city: "Edmonton",
    province: "Alberta",
    regionId: null,
    estValueCad: 1_400_000_000,
    tradesNeeded: ["general-contracting", "concrete-and-asphalt"],
    owner: "City of Edmonton",
    hasGc: false,
    hasBidRoute: false,
    stale: false,
    statusChangedAt: "2026-10-25",
    statusDate: null,
    firstSeen: "2026-10-01",
    sources: [],
  } as unknown as MajorProject;
}

describe("the market heading says what the numbers cover", () => {
  it("never sums up a company that serves several provinces as one of them", () => {
    const profile = everything();
    const scope = marketScope(profile, null);
    expect(scope).toEqual({ place: null, provinces: 3, trades: 5 });
    const line = marketSubLine(t, "en", "CA", [...profile.nameBySlug.values()], scope);
    expect(line).toBe("Elevator Services, Building Automation, Energy Efficiency and 2 more trades in 3 provinces and territories");
    for (const one of ["in British Columbia", "in Alberta", "in Ontario"]) expect(line).not.toContain(one);
  });

  it("still names the place when there is one", () => {
    const one = buildLeadProfile({ country: "CA", org: { city: "Edmonton", province: "Alberta" }, tradeSlugs: ["elevator-services"], regionIds: ["r-ab"], regions: REGIONS, trades: TRADES });
    expect(marketSubLine(t, "en", "CA", [...one.nameBySlug.values()], marketScope(one, "Edmonton"))).toBe("Elevator Services in Edmonton");
    const noCity = buildLeadProfile({ country: "CA", org: {}, tradeSlugs: ["elevator-services"], regionIds: ["r-ab"], regions: REGIONS, trades: TRADES });
    expect(marketSubLine(t, "en", "CA", [...noCity.nameBySlug.values()], marketScope(noCity, null))).toBe("Elevator Services in Alberta");
  });

  it("French and Spanish get the same facts", () => {
    const profile = everything();
    const names = [...profile.nameBySlug.values()];
    expect(marketSubLine(leadsMessages.fr, "fr", "CA", names, marketScope(profile, null))).toContain("3 provinces et territoires");
    expect(marketSubLine(leadsMessages.es, "es", "CA", names, marketScope(profile, null))).toContain("3 provincias y territorios");
  });

  it("the alert email subject does the same", () => {
    expect(leadAlertArea(marketScope(everything(), null), "CA")).toBe("your service area");
    expect(leadAlertArea({ place: "Edmonton", provinces: 1 }, "CA")).toBe("Edmonton");
    expect(leadAlertArea({ place: null, provinces: 0 }, "US")).toBe("the U.S.");
  });
});

describe("the place chip on a lead", () => {
  const profile = everything();
  const leads = leadsForViewer(matchLeads({ profile, rfps: [], projects: [lrt()], today: "2026-12-08" }), false);
  const names = profile.nameBySlug;

  it("the match itself is right: the company serves Edmonton and those trades", () => {
    expect(leads).toHaveLength(1);
    expect(leads[0].area).toBe("city");
    expect(leads[0].trades).toEqual(["general-contracting", "concrete-and-asphalt"]);
  });

  it("a city picked as a service area is not called the company's own city", () => {
    const html = renderToStaticMarkup(<LeadList leads={leads} t={t} lang="en" tradeNames={names} home={{ city: null, province: null }} />);
    expect(html).toContain("A city you serve · Edmonton, Alberta");
    expect(html).not.toContain("Your city");
  });

  it("a company based in Edmonton still reads Your city", () => {
    const html = renderToStaticMarkup(<LeadList leads={leads} t={t} lang="en" tradeNames={names} home={{ city: "Edmonton", province: "Alberta" }} />);
    expect(html).toContain("Your city · Edmonton, Alberta");
  });
});
