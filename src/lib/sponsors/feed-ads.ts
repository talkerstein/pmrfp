/**
 * Where the ads go in a long list of posts (the live feed), and which sponsor
 * each spot shows. Pure, so it is unit-tested.
 *
 * The algorithm:
 *  - Spacing: the first ad sits after the third post, then one every 6 to 9
 *    posts. The gap is drawn from the seed, so it varies from spot to spot and
 *    changes with the hour (model.rotationSeed) instead of a fixed grid.
 *  - Relevance: each spot is matched to the post right above it (its trade
 *    and province), by the same rules as every other sponsor unit: a paid
 *    sponsor holding that trade × province wins, else the best house sponsor.
 *  - Variety: never the same sponsor in two spots in a row, and no sponsor
 *    more than twice on a page. A spot with nobody left to show stays empty;
 *    nothing is made up to fill it.
 *  - Counting: every spot is counted under its own name (feed_1 … feed_6,
 *    feed_rail), in views, clicks and the UTM campaign, so the report says
 *    which position earns.
 */
import { FEED_SPOTS, type PaidSponsor, type Placement } from "./model";
import { pickSponsorUnit, type SponsorUnit } from "./pick";

/** What the planner needs to know about a post: its trade(s) and province, when it has them. */
export interface FeedPostContext {
  categories?: string[];
  province?: string | null;
}

export interface FeedAd {
  /** The ad renders after the post at this index. */
  after: number;
  unit: SponsorUnit;
}

export const FIRST_AD_AFTER = 2;
export const GAP_MIN = 6;
export const GAP_MAX = 9;
/** No sponsor more than this many times on one page. */
export const PER_SPONSOR_MAX = 2;

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  // Final mix: the low bits of a plain FNV hash barely change between "…|1" and "…|2".
  h ^= h >>> 15;
  h = Math.imul(h, 2246822519);
  h ^= h >>> 13;
  return h >>> 0;
}

/** Post indexes an ad follows: after the third post, then every GAP_MIN..GAP_MAX posts, never after the last one. */
export function feedAdPositions(count: number, seed: string, max = FEED_SPOTS.length): number[] {
  const out: number[] = [];
  let at = FIRST_AD_AFTER;
  while (out.length < max && at < count - 1) {
    out.push(at);
    at += GAP_MIN + (hash(`${seed}|gap|${out.length}`) % (GAP_MAX - GAP_MIN + 1));
  }
  return out;
}

export interface FeedAdOptions {
  market: "CA" | "US";
  /** Changes with the hour and the view (model.rotationSeed), so spacing and sponsors rotate. */
  seed: string;
  paid: readonly PaidSponsor[];
  lang?: string;
  /** How many in-list spots at most (Trade Pro members get 1). */
  max?: number;
}

export function planFeedAds(posts: readonly FeedPostContext[], o: FeedAdOptions): FeedAd[] {
  const ads: FeedAd[] = [];
  const shown = new Map<string, number>();
  let last: string | null = null;
  feedAdPositions(posts.length, o.seed, o.max).forEach((after, k) => {
    const spot: Placement = FEED_SPOTS[k];
    const used = [...shown].filter(([, n]) => n >= PER_SPONSOR_MAX).map(([id]) => id);
    const exclude = last ? [...used, last] : used;
    const post = posts[after];
    const base = { placement: "feed" as const, market: o.market, seed: `${o.seed}|${k}`, exclude };
    // The post above decides the match; when nobody fits that trade, any relevant sponsor may take the spot.
    const unit =
      pickSponsorUnit({ ...base, categories: post?.categories, province: post?.province }, o.paid.filter((p) => !exclude.includes(p.slug)), o.lang, "", spot) ??
      pickSponsorUnit(base, [], o.lang, "", spot);
    if (!unit) return;
    ads.push({ after, unit });
    shown.set(unit.id, (shown.get(unit.id) ?? 0) + 1);
    last = unit.id;
  });
  return ads;
}

/**
 * The side column's one ad. A house sponsor the list does not show at all;
 * failing that, one the list shows once (never the one it opens with, which
 * sits beside it). The page-wide cap holds: no sponsor more than
 * PER_SPONSOR_MAX times, list and side column together.
 */
export function planRailAd(o: Omit<FeedAdOptions, "max">, listAds: readonly FeedAd[]): SponsorUnit | null {
  const ids = listAds.map((a) => a.unit.id);
  const pick = (exclude: string[]) => pickSponsorUnit({ placement: "feed", market: o.market, seed: `${o.seed}|rail`, exclude }, [], o.lang, "", "feed_rail");
  const capped = ids.filter((id) => ids.filter((x) => x === id).length >= PER_SPONSOR_MAX);
  return pick(ids) ?? pick([...new Set([...capped, ...ids.slice(0, 1)])]);
}
