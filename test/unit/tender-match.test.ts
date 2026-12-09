import { describe, expect, it } from "vitest";
import { buildDigests, type DigestRfp } from "@/lib/alerts/digest";
import { listingCountry, orgCountries, regionCountryMap } from "@/lib/alerts/country";
import { companyMatches, isOpenTender, matchProfile, tenderMatches, type OpenTender } from "@/lib/alerts/match";
import { servedRegionIds } from "@/lib/data/region-tree";

// canada > ontario > gta > toronto, canada > quebec > montreal, united-states > us-texas
const TREE = [
  { id: "canada", parent_id: null, country: "Canada" },
  { id: "ontario", parent_id: "canada", country: "Canada" },
  { id: "gta", parent_id: "ontario", country: "Canada" },
  { id: "toronto", parent_id: "gta", country: "Canada" },
  { id: "quebec", parent_id: "canada", country: "Canada" },
  { id: "montreal", parent_id: "quebec", country: "Canada" },
  { id: "united-states", parent_id: null, country: "USA" },
  { id: "us-texas", parent_id: "united-states", country: "USA" },
];
const BY_REGION = regionCountryMap(TREE);
const PARENT_OF = new Map(TREE.map((r) => [r.id, r.parent_id]));
const TODAY = "2026-12-06";

type T = OpenTender & { province: string | null };
const tender = (slug: string, over: Partial<T> = {}): T => {
  const t: T = { slug, categoryIds: ["hvac"], regionId: "toronto", province: null, deadline: "2026-12-20", sourceType: null, ...over };
  return { ...t, country: listingCountry(t, BY_REGION) };
};

/** A company the way the dashboard builds it (match-server), from what it saved. */
function company(categoryIds: string[], ownRegionIds: string[]) {
  return {
    profile: matchProfile(categoryIds, ownRegionIds, TREE, BY_REGION),
    scope: (country: "CA" | "US" = "CA") => ({ country, today: TODAY, ownRegionIds: new Set(ownRegionIds), parentOf: PARENT_OF }),
  };
}
const slugs = (ms: { tender: { slug: string } }[]) => ms.map((m) => m.tender.slug);

describe("the one match rule (lib/alerts/match)", () => {
  const hvacOntario = company(["hvac"], ["ontario"]);

  it("matches a tender in one of the company's trades", () => {
    expect(tenderMatches(tender("a"), hvacOntario.profile)).toBe(true);
    expect(tenderMatches(tender("b", { categoryIds: ["roofing"] }), hvacOntario.profile)).toBe(false);
    expect(tenderMatches(tender("c", { categoryIds: ["roofing", "hvac"] }), hvacOntario.profile)).toBe(true);
  });

  it("matches a region the company serves, including everything under it", () => {
    expect(tenderMatches(tender("toronto", { regionId: "toronto" }), hvacOntario.profile)).toBe(true);
    expect(tenderMatches(tender("ontario", { regionId: "ontario" }), hvacOntario.profile)).toBe(true);
    expect(tenderMatches(tender("montreal", { regionId: "montreal" }), hvacOntario.profile)).toBe(false);
    // Filed for all of Canada (federal source lists): open to a trade anywhere in Canada,
    // as in the free weekly digest. Dec 8: 46 of 483 open tenders reached no one's matches.
    expect(tenderMatches(tender("national", { regionId: "canada" }), hvacOntario.profile)).toBe(true);
    // Still in the company's trades only.
    expect(tenderMatches(tender("national-roof", { regionId: "canada", categoryIds: ["roofing"] }), hvacOntario.profile)).toBe(false);
    // A U.S.-wide listing never reaches a Canadian, and a Canada-wide one never reaches a U.S. trade.
    expect(tenderMatches(tender("us-national", { regionId: "united-states" }), hvacOntario.profile)).toBe(false);
    expect(tenderMatches(tender("national", { regionId: "canada" }), company(["hvac"], ["us-texas"]).profile)).toBe(false);
    // No region at all reaches everyone in the trade, in the company's country.
    expect(tenderMatches(tender("none", { regionId: null, province: "Ontario" }), hvacOntario.profile)).toBe(true);
  });

  it("never crosses the border", () => {
    expect(tenderMatches(tender("tx", { regionId: "us-texas" }), hvacOntario.profile)).toBe(false);
    expect(tenderMatches(tender("tx-none", { regionId: null, province: "Texas" }), hvacOntario.profile)).toBe(false);
    const hvacTexas = company(["hvac"], ["us-texas"]);
    expect(tenderMatches(tender("tx", { regionId: "us-texas" }), hvacTexas.profile)).toBe(true);
    expect(tenderMatches(tender("on-none", { regionId: null, province: "Ontario" }), hvacTexas.profile)).toBe(false);
  });

  it("matches nothing for a company with no trades", () => {
    const noTrades = company([], ["ontario"]);
    expect(companyMatches([tender("a"), tender("b", { regionId: null })], noTrades.profile, noTrades.scope())).toEqual([]);
  });
});

describe("the dashboard's matches (companyMatches)", () => {
  const c = company(["hvac", "plumbing"], ["ontario"]);

  it("lists only open tenders: closed ones and award notices are left out", () => {
    const list = [
      tender("open"),
      tender("today", { deadline: `${TODAY}T17:00:00Z` }),
      tender("no-date", { deadline: null }),
      tender("closed", { deadline: "2026-12-05" }),
      tender("roof-replacement-cba-abc", { sourceType: "public_source", deadline: "2026-12-30" }),
    ];
    expect(slugs(companyMatches(list, c.profile, c.scope())).sort()).toEqual(["no-date", "open", "today"]);
    expect(isOpenTender({ slug: "x", deadline: "2026-12-05", sourceType: null }, TODAY)).toBe(false);
    expect(isOpenTender({ slug: "x", deadline: TODAY, sourceType: null }, TODAY)).toBe(true);
  });

  it("shows one country only, even for a company that works in both", () => {
    const both = company(["hvac"], ["ontario", "us-texas"]);
    const list = [tender("on"), tender("tx", { regionId: "us-texas" })];
    expect(slugs(companyMatches(list, both.profile, both.scope("CA")))).toEqual(["on"]);
    expect(slugs(companyMatches(list, both.profile, both.scope("US")))).toEqual(["tx"]);
  });

  it("says why each one matched: the company's trades and the region of theirs that covers it", () => {
    const [m] = companyMatches([tender("a", { categoryIds: ["hvac", "roofing", "plumbing", "hvac"] })], c.profile, c.scope());
    expect(m.tradeIds).toEqual(["hvac", "plumbing"]);
    expect(m.regionId).toBe("ontario");
    const [own] = companyMatches([tender("b")], company(["hvac"], ["toronto"]).profile, company(["hvac"], ["toronto"]).scope());
    expect(own.regionId).toBe("toronto");
    const [none] = companyMatches([tender("c", { regionId: null, province: "Ontario" })], c.profile, c.scope());
    expect(none.regionId).toBeNull();
  });

  it("puts the soonest deadline first and tenders with no date last", () => {
    const list = [
      tender("later", { deadline: "2027-01-10" }),
      tender("undated", { deadline: null }),
      tender("sooner", { deadline: "2026-12-08" }),
      tender("b-same", { deadline: "2026-12-20" }),
      tender("a-same", { deadline: "2026-12-20" }),
    ];
    expect(slugs(companyMatches(list, c.profile, c.scope()))).toEqual(["sooner", "a-same", "b-same", "later", "undated"]);
  });
});

describe("the email and the dashboard agree", () => {
  // Every combination of trade, region (incl. none and the national one),
  // province and country, all open, so only the match rule decides.
  const regions = [...TREE.map((r) => r.id), null];
  const provinces = [null, "Ontario", "Texas"];
  const trades = [["hvac"], ["roofing"], ["hvac", "roofing"], ["plumbing"]];
  const all: T[] = [];
  for (const regionId of regions) {
    for (const province of provinces) {
      for (const categoryIds of trades) {
        all.push(tender(`${regionId ?? "none"}-${province ?? "none"}-${categoryIds.join("+")}`, { regionId, province, categoryIds }));
      }
    }
  }

  /** What the daily email sends this company's member, with the maps built the way cron/rfp-alerts builds them. */
  function emailed(categoryIds: string[], ownRegionIds: string[]): string[] {
    const rfps: DigestRfp[] = all.map((t) => ({
      id: t.slug,
      slug: t.slug,
      title: t.slug,
      deadline: t.deadline,
      regionId: t.regionId,
      regionName: null,
      categoryIds: [...t.categoryIds],
      categoryNames: [],
      summary: null,
      country: listingCountry({ region_id: t.regionId, province: t.province }, BY_REGION),
    }));
    const digests = buildDigests({
      rfps,
      paidOrgIds: ["org"],
      catsByOrg: new Map([["org", new Set(categoryIds)]]),
      regionsByOrg: new Map([["org", servedRegionIds(ownRegionIds, TREE)]]),
      countriesByOrg: new Map([["org", orgCountries({}, ownRegionIds, BY_REGION)]]),
      usersByOrg: new Map([["org", new Set(["u1"])]]),
      emailByUser: new Map([["u1", "a@example.com"]]),
      optedOut: new Set<string>(),
      alreadySent: new Set<string>(),
    });
    return (digests[0]?.items ?? []).map((i) => i.slug).sort();
  }

  /** What the dashboard counts for the same company, in each of its countries. */
  function counted(categoryIds: string[], ownRegionIds: string[]): string[] {
    const c = company(categoryIds, ownRegionIds);
    return (["CA", "US"] as const).flatMap((country) => slugs(companyMatches(all, c.profile, c.scope(country)))).sort();
  }

  const companies: [string[], string[]][] = [
    [["hvac"], ["ontario"]],
    [["hvac"], ["toronto"]],
    [["roofing"], ["canada"]],
    [["hvac", "plumbing"], ["montreal", "gta"]],
    [["hvac"], ["us-texas"]],
    [["roofing"], ["ontario", "united-states"]],
  ];

  it.each(companies)("same tenders for trades %j in regions %j", (cats, regs) => {
    const email = emailed(cats, regs);
    expect(email.length).toBeGreaterThan(0);
    expect(counted(cats, regs)).toEqual(email);
  });
});
