import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { RfpListItem } from "@/lib/data/types";
import type { PermitPageRow } from "@/lib/open-data/permit-pages";
import {
  ALL_MAX,
  KIND_MAX,
  type AwardPost,
  awardPosts,
  buildFeed,
  closingTenders,
  daysAgo,
  feedShow,
  interleave,
  newestTenders,
  permitPosts,
  tradeRings,
} from "@/lib/platform/live-feed";
import { PLATFORM_MORE } from "@/lib/platform/nav";
import platformLive from "@/i18n/messages/platformLive";

// Noon in Toronto on Tue Dec 8, 2026.
const NOW = new Date("2026-12-08T17:00:00Z");

const row = (o: Partial<RfpListItem> & { slug: string }): RfpListItem => ({
  title: o.slug,
  summary: null,
  categories: [],
  regionName: null,
  propertyTypeName: null,
  city: null,
  province: null,
  deadline: null,
  isDemo: false,
  photoUrls: [],
  status: "open",
  sourceType: "public_source",
  publishedAt: null,
  createdAt: null,
  ...o,
});

const permit = (o: Partial<PermitPageRow>): PermitPageRow => ({
  issued_on: "2026-12-01",
  contractor: "Acme Builders Ltd",
  contractor_key: "acme builders",
  value_cad: 100_000,
  work_type: null,
  source: "calgary-permits",
  ...o,
});

const none = { tenders: [], closing: [], awards: [], permits: [] };

describe("live feed: real records only", () => {
  it("reads the show filter, and anything unknown is the mixed view", () => {
    expect(feedShow("winners")).toBe("winners");
    expect(feedShow(["permits", "tenders"])).toBe("permits");
    expect(feedShow("likes")).toBe("all");
    expect(feedShow(undefined)).toBe("all");
  });

  it("counts days in Toronto days", () => {
    expect(daysAgo("2026-12-08", NOW)).toBe(0);
    expect(daysAgo("2026-12-07T23:00:00Z", NOW)).toBe(1);
    expect(daysAgo("2026-12-01", NOW)).toBe(7);
    expect(daysAgo(null, NOW)).toBeNull();
  });

  it("puts the newest tenders first, and French Quebec notices last on English pages, hiding none", () => {
    const open = [
      row({ slug: "a-on-1", publishedAt: "2026-12-01" }),
      row({ slug: "b-qc-2", publishedAt: "2026-12-07" }),
      row({ slug: "c-bc-3", createdAt: "2026-12-05T10:00:00Z" }),
    ];
    expect(newestTenders(open, "en").map((r) => r.slug)).toEqual(["c-bc-3", "a-on-1", "b-qc-2"]);
    expect(newestTenders(open, "fr").map((r) => r.slug)).toEqual(["b-qc-2", "c-bc-3", "a-on-1"]);
  });

  it("closing soon is today through seven days out, soonest first", () => {
    const open = [
      row({ slug: "b", deadline: "2026-12-15" }),
      row({ slug: "a", deadline: "2026-12-08" }),
      row({ slug: "c", deadline: "2026-12-16" }),
      row({ slug: "d", deadline: "2026-12-07" }),
      row({ slug: "e", deadline: null }),
    ];
    expect(closingTenders(open, "en", NOW).map((r) => r.slug)).toEqual(["a", "b"]);
  });

  it("turns award notices into wins linked to the winner's page: never a person's name, never a future date", () => {
    const rows = [
      row({ slug: "paving-tora-1", status: "awarded", deadline: "2026-11-20", summary: "Awarded Nov 20, 2026 to ACME PAVING LTD — $1,250,000 CAD." }),
      row({ slug: "roof-tora-2", status: "awarded", deadline: "2026-11-25", summary: "Awarded Nov 25, 2026 to John Smith — $40,000 CAD." }),
      row({ slug: "snow-tora-3", status: "awarded", deadline: "2027-02-01", summary: "Awarded Feb 1, 2027 to ACME PAVING LTD — $9,000 CAD." }),
      row({ slug: "mowing-tora-4", status: "awarded", deadline: "2026-12-02", summary: "Awarded Dec 2, 2026 to Green Lawns Inc — value not disclosed." }),
      row({ slug: "open-on-5", summary: "An open tender." }),
    ];
    const wins = awardPosts(rows, "en", NOW);
    expect(wins.map((w) => [w.slug, w.winner, w.amount, w.date])).toEqual([
      ["mowing-tora-4", "Green Lawns Inc", null, "2026-12-02"],
      ["paving-tora-1", "ACME PAVING LTD", 1_250_000, "2026-11-20"],
    ]);
    for (const w of wins) expect(w.winnerSlug).toMatch(/^[a-z0-9-]+$/);
  });

  it("takes each city's biggest newest permits, newest first, and skips rows with no builder or no value", () => {
    const out = permitPosts(
      [
        {
          page: { city: "Calgary", slug: "calgary" },
          latest: [
            permit({ value_cad: 5_000_000, issued_on: "2026-11-30" }),
            permit({ value_cad: 2_000_000, issued_on: "2026-12-03", work_type: " New commercial " }),
            permit({ value_cad: 900_000 }),
            permit({ value_cad: 8_000_000, contractor: "  " }),
            permit({ value_cad: 0 }),
          ],
        },
        { page: { city: "Regina", slug: "regina" }, latest: [permit({ value_cad: 300_000, issued_on: "2026-12-04", contractor: "Prairie Roofing Inc" })] },
      ],
      2,
    );
    expect(out.map((p) => [p.city, p.value, p.contractor])).toEqual([
      ["Regina", 300_000, "Prairie Roofing Inc"],
      ["Calgary", 2_000_000, "Acme Builders Ltd"],
      ["Calgary", 5_000_000, "Acme Builders Ltd"],
    ]);
    expect(out[1].work).toBe("New commercial");
  });

  it("mixes one of each kind in turn, and caps every view", () => {
    expect(interleave<number | string | boolean>([[1, 2, 3], ["a"], [true, false]], 5)).toEqual([1, "a", true, 2, false]);
    expect(interleave<number>([[], []], 5)).toEqual([]);
    const tenders = Array.from({ length: 100 }, (_, i) => row({ slug: `t-${i}` }));
    const awards = [{ slug: "w-tora-1", title: "Win", winner: "Acme Ltd", winnerSlug: "acme-ltd", amount: 1, date: "2026-12-01", region: null, categories: [] }];
    const permits = permitPosts([{ page: { city: "Calgary", slug: "calgary" }, latest: [permit({})] }]);
    expect(buildFeed("all", { ...none, tenders, awards, permits }).slice(0, 4).map((i) => i.kind)).toEqual(["tender", "award", "permit", "tender"]);
    expect(buildFeed("all", { ...none, tenders })).toHaveLength(ALL_MAX);
    expect(buildFeed("tenders", { ...none, tenders })).toHaveLength(KIND_MAX);
    expect(buildFeed("winners", { ...none, tenders })).toEqual([]);
    expect(buildFeed("permits", { ...none, permits }).map((i) => i.kind)).toEqual(["permit"]);
    const keys = buildFeed("all", { ...none, tenders, awards, permits }).map((i) => i.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("rings count open tenders per trade, biggest first, each with its board filter", () => {
    const open = [
      row({ slug: "a", categories: ["Roofing", "Roofing"] }),
      row({ slug: "b", categories: ["Roofing", "Snow Removal"] }),
      row({ slug: "c", categories: ["Not a category"] }),
    ];
    expect(tradeRings(open, [{ slug: "roofing", name: "Roofing" }, { slug: "snow-removal", name: "Snow Removal" }])).toEqual([
      { slug: "roofing", name: "Roofing", n: 2 },
      { slug: "snow-removal", name: "Snow Removal", n: 1 },
    ]);
  });

  it("the page uses no sample data, no stock photo and no made-up counts", () => {
    const read = (...p: string[]) => readFileSync(join(process.cwd(), "src", ...p), "utf8");
    const page = read("app", "[lang]", "platform", "feed", "page.tsx");
    const comp = read("components", "platform", "live", "live-feed.tsx");
    for (const src of [page, comp]) {
      for (const banned of ["@/lib/platform/demo", "@/lib/photos", "platformFeed", "DemoToggle", "DemoIcon", "[n]", "likes"]) expect(src).not.toContain(banned);
    }
    // The ads are the site's real, labelled sponsor units, planned by lib/sponsors/feed-ads.
    expect(page).toContain("<SponsorTile");
    expect(page).toContain("planFeedAds(");
    expect(page).toContain("max: member ? 1 : undefined");
    const tileSrc = read("components", "sponsors", "sponsor-tile.tsx");
    expect(tileSrc).toContain('rel="sponsored noopener"');
    expect(tileSrc).toContain("<SponsorSeen ");
  });

  it("has every line in every language, with no number written into the copy", () => {
    for (const lang of ["en", "fr", "es"] as const) {
      const text = JSON.stringify(platformLive[lang]).replace(/"[A-Za-z0-9]+":/g, "");
      expect(text, lang).not.toMatch(/\d/);
      expect(text, lang).not.toMatch(/\[[^\]]*\]/);
    }
  });

  it("the menu lists the feed with the market, not with the previews", () => {
    expect(PLATFORM_MORE.find((g) => g.group === "market")?.items.map((i) => i.key)).toContain("feed");
    expect((PLATFORM_MORE.find((g) => g.group === "soon")?.items ?? []).map((i) => i.key)).not.toContain("feed");
  });

  it("the mixed view leads with wins that name their value; the wins filter keeps date order", () => {
    const win = (slug: string, amount: number | null, date: string): AwardPost => ({ slug, title: slug, winner: "Acme Ltd", winnerSlug: "acme-ltd", amount, date, region: null, categories: [] });
    const awards = [win("w-a", null, "2026-12-05"), win("w-b", 500_000, "2026-12-04"), win("w-c", null, "2026-12-03"), win("w-d", 90_000, "2026-12-01")];
    expect(buildFeed("all", { ...none, awards }).map((i) => i.key)).toEqual(["w:w-b", "w:w-d", "w:w-a", "w:w-c"]);
    expect(buildFeed("winners", { ...none, awards }).map((i) => i.key)).toEqual(["w:w-a", "w:w-b", "w:w-c", "w:w-d"]);
  });

  it("a win with no published value leads with the winner, never with the missing number", () => {
    const comp = readFileSync(join(process.cwd(), "src", "components", "platform", "live", "live-feed.tsx"), "utf8");
    expect(comp).toContain('className="lf-big lf-name">{a.winner}');
    for (const lang of ["en", "fr", "es"] as const) {
      expect(Object.keys(platformLive[lang].award), lang).not.toContain("noValue");
      expect(platformLive[lang].award.wonNoValue, lang).toBeTruthy();
    }
  });

  it("no link on the feed prefetches: dozens at once tripped the server's request limit", () => {
    const comp = readFileSync(join(process.cwd(), "src", "components", "platform", "live", "live-feed.tsx"), "utf8");
    const links = comp.match(/<Link\b/g)?.length ?? 0;
    expect(links).toBeGreaterThan(10);
    expect(comp.match(/<Link prefetch=\{false\}/g)?.length ?? 0).toBe(links);
  });
});
