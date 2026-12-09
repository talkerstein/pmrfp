import { describe, expect, it } from "vitest";
import { FIRST_AD_AFTER, GAP_MAX, GAP_MIN, PER_SPONSOR_MAX, feedAdPositions, planFeedAds, planRailAd, type FeedPostContext } from "@/lib/sponsors/feed-ads";
import { COUNT_ONLY_SPOTS, FEED_SPOTS, ROTATE_EVERY_MS, isPlacement, rotationSeed, type PaidSponsor } from "@/lib/sponsors/model";
import { pickSponsor, sponsorById, sponsorDestination } from "@/lib/sponsors/registry";

const HOUR0 = Date.UTC(2026, 11, 9, 2);
const seedAt = (h: number, show = "all") => rotationSeed(`feed|${show}`, HOUR0 + h * ROTATE_EVERY_MS);
const posts = (n: number, at: Record<number, FeedPostContext> = {}): FeedPostContext[] => Array.from({ length: n }, (_, i) => at[i] ?? {});
const CA = { market: "CA" as const, paid: [] as PaidSponsor[], lang: "en" };

describe("live feed ads: where they go", () => {
  it("starts after the third post, then one every 6 to 9 posts, never after the last post", () => {
    for (let h = 0; h < 48; h++) {
      const at = feedAdPositions(40, seedAt(h));
      expect(at[0]).toBe(FIRST_AD_AFTER);
      for (let i = 1; i < at.length; i++) {
        expect(at[i] - at[i - 1]).toBeGreaterThanOrEqual(GAP_MIN);
        expect(at[i] - at[i - 1]).toBeLessThanOrEqual(GAP_MAX);
      }
      expect(at.every((i) => i < 39)).toBe(true);
      // A 40-post view carries 5 or 6 spots; the 24-post mixed view 3 or 4.
      expect(at.length).toBeGreaterThanOrEqual(5);
      expect(at.length).toBeLessThanOrEqual(FEED_SPOTS.length);
      const mixed = feedAdPositions(24, seedAt(h)).length;
      expect(mixed === 3 || mixed === 4).toBe(true);
    }
    expect(feedAdPositions(3, "s")).toEqual([]);
    expect(feedAdPositions(0, "s")).toEqual([]);
  });

  it("varies the spacing: not a fixed grid, and it moves with the hour", () => {
    const gaps = new Set<number>();
    const layouts = new Set<string>();
    for (let h = 0; h < 48; h++) {
      const at = feedAdPositions(40, seedAt(h));
      at.slice(1).forEach((v, i) => gaps.add(v - at[i]));
      layouts.add(at.join(","));
    }
    expect(gaps).toEqual(new Set([6, 7, 8, 9]));
    expect(layouts.size).toBeGreaterThan(10);
    // Same hour, same layout: the page does not reshuffle on every load.
    expect(feedAdPositions(40, seedAt(5))).toEqual(feedAdPositions(40, seedAt(5)));
  });
});

describe("live feed ads: who shows", () => {
  it("never repeats a sponsor back to back, and none more than twice on a page", () => {
    for (let h = 0; h < 48; h++) {
      const ads = planFeedAds(posts(40), { ...CA, seed: seedAt(h) });
      expect(ads.length).toBeGreaterThanOrEqual(5);
      const ids = ads.map((a) => a.unit.id);
      ids.forEach((id, i) => expect(id, `hour ${h} spot ${i}`).not.toBe(ids[i - 1]));
      for (const id of new Set(ids)) expect(ids.filter((x) => x === id).length).toBeLessThanOrEqual(PER_SPONSOR_MAX);
    }
  });

  it("gives every general sponsor its turn over a day", () => {
    const seen = new Set<string>();
    for (let h = 0; h < 24; h++) planFeedAds(posts(24), { ...CA, seed: seedAt(h) }).forEach((a) => seen.add(a.unit.id));
    expect(seen).toEqual(new Set(["maple", "cleverpays", "talkerstein", "mondialpay"]));
  });

  it("matches a spot to the post above it", () => {
    // An electrical tender sits right above the first spot: Maple (electrical supply) takes it.
    for (let h = 0; h < 12; h++) {
      const ads = planFeedAds(posts(24, { [FIRST_AD_AFTER]: { categories: ["Electrical"], province: "Ontario" } }), { ...CA, seed: seedAt(h) });
      expect(ads[0].unit.id).toBe("maple");
      expect(ads[0].unit.trade).toBe("electrical");
    }
  });

  it("keeps countries apart and leaves a spot empty when nobody is left", () => {
    // Two house sponsors in the U.S., each at most twice and never twice in a row: four spots, alternating.
    for (let h = 0; h < 12; h++) {
      const us = planFeedAds(posts(40), { ...CA, market: "US", seed: seedAt(h) }).map((a) => a.unit.id);
      expect(us).toHaveLength(4);
      expect(new Set(us)).toEqual(new Set(["talkerstein", "mondialpay"]));
      us.forEach((id, i) => expect(id).not.toBe(us[i - 1]));
      expect(us).not.toContain("cleverpays");
      expect(us).not.toContain("maple");
    }
  });

  it("gives Trade Pro members one spot only", () => {
    expect(planFeedAds(posts(40), { ...CA, seed: seedAt(2), max: 1 })).toHaveLength(1);
  });

  it("keeps the twice-a-page cap with the side column counted in", () => {
    let fresh = 0;
    for (const n of [24, 32, 40]) {
      for (let h = 0; h < 48; h++) {
        const o = { ...CA, seed: seedAt(h) };
        const ads = planFeedAds(posts(n), o);
        const ids = ads.map((a) => a.unit.id);
        const rail = planRailAd(o, ads);
        if (!rail) continue;
        expect(rail.placement).toBe("feed_rail");
        // Never the sponsor the list opens with, and never a third showing of anyone.
        expect(rail.id, `${n} posts, hour ${h}`).not.toBe(ids[0]);
        expect(ids.filter((x) => x === rail.id).length, `${n} posts, hour ${h}`).toBeLessThan(PER_SPONSOR_MAX);
        if (!ids.includes(rail.id)) fresh++;
      }
    }
    // A sponsor the list does not show at all is preferred whenever one exists.
    expect(fresh).toBeGreaterThan(0);
    const o = { ...CA, seed: seedAt(1) };
    const short = planFeedAds(posts(24), o);
    const unused = ["maple", "cleverpays", "talkerstein", "mondialpay"].filter((id) => !short.some((a) => a.unit.id === id));
    if (unused.length) expect(unused).toContain(planRailAd(o, short)!.id);
  });
});

describe("live feed ads: counting", () => {
  it("counts every spot under its own name, in the click link and the UTM campaign", () => {
    const ads = planFeedAds(posts(40), { ...CA, seed: seedAt(3) });
    ads.forEach((a, k) => {
      expect(a.unit.placement).toBe(FEED_SPOTS[k]);
      expect(isPlacement(a.unit.placement)).toBe(true);
      expect(a.unit.href).toContain(`/go/${a.unit.id}?p=feed_${k + 1}`);
      const dest = new URL(sponsorDestination(sponsorById(a.unit.id)!, a.unit.placement, null));
      expect(Object.fromEntries(dest.searchParams)).toMatchObject({ utm_source: "pmrfp", utm_medium: "sponsored", utm_campaign: `feed_${k + 1}` });
    });
  });

  it("keeps the counting names out of what a sponsor can be matched on", () => {
    for (const p of COUNT_ONLY_SPOTS) expect(pickSponsor({ placement: p, seed: "x" }), p).toBeNull();
    expect(pickSponsor({ placement: "feed", seed: "x" })).not.toBeNull();
  });
});
