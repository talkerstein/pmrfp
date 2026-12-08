import type { RfpListItem } from "@/lib/data/types";
import { daysUntil } from "@/lib/data/fomo";
import { winnersFromRfps } from "@/lib/data/winners";
import type { PermitCityPage, PermitPageRow } from "@/lib/open-data/permit-pages";

/**
 * The live feed (/platform/feed): real records only. Three kinds, each from
 * the data the rest of the site already shows: open tenders (the board),
 * contract awards (the /contract-winners notices) and building permits that
 * name the builder (/building-permits). The mixed view takes one of each in
 * turn, so no single source floods the page. Nothing here is sample data, and
 * no like, follow or comment count is shown, because none exists. Pure.
 */
export const FEED_SHOWS = ["all", "tenders", "closing", "winners", "permits"] as const;
export type FeedShow = (typeof FEED_SHOWS)[number];

export const feedShow = (v: string | string[] | undefined): FeedShow => {
  const s = Array.isArray(v) ? v[0] : v;
  return (FEED_SHOWS as readonly string[]).includes(s ?? "") ? (s as FeedShow) : "all";
};

/** Posts in the mixed view, and in a single-kind view. */
export const ALL_MAX = 24;
export const KIND_MAX = 40;
/** The biggest permits taken from each city's newest rows, so one busy city can't fill the page. */
export const PERMITS_PER_CITY = 3;
export const PERMITS_PER_CITY_ALONE = 8;
/** A tender posted this many days ago or less wears the "new" tag. */
export const NEW_DAYS = 3;
/** "Closing soon" means today through this many days out. */
export const CLOSING_DAYS = 7;

export interface AwardPost {
  slug: string;
  title: string;
  winner: string;
  winnerSlug: string;
  amount: number | null;
  date: string | null;
  region: string | null;
  categories: string[];
}

export interface PermitPost {
  city: string;
  citySlug: string;
  contractor: string;
  value: number;
  work: string | null;
  issued: string;
  source: string;
}

export type FeedItem =
  | { kind: "tender"; key: string; r: RfpListItem }
  | { kind: "award"; key: string; a: AwardPost }
  | { kind: "permit"; key: string; p: PermitPost };

const day = (iso: string | null | undefined) => (iso ? iso.slice(0, 10) : null);

/** When the notice was posted (the source's date, else when PMRFP first stored it). */
export const postedOn = (r: Pick<RfpListItem, "publishedAt" | "createdAt">) => day(r.publishedAt ?? r.createdAt);

/** Whole days since a date, in Toronto days: 0 is today, 1 yesterday. Null without a date. */
export function daysAgo(iso: string | null | undefined, now = new Date()): number | null {
  const d = daysUntil(day(iso), now);
  return d === null ? null : d === 0 ? 0 : -d;
}

const isQuebec = (slug: string) => /-qca?-/.test(slug);

/** Quebec (SEAO) notices are in French: on English and Spanish pages they go after the rest. Nothing is dropped. */
function quebecLast<T>(rows: T[], slug: (x: T) => string, lang: string): T[] {
  if (lang === "fr") return rows;
  return [...rows.filter((x) => !isQuebec(slug(x))), ...rows.filter((x) => isQuebec(slug(x)))];
}

/** Open tenders, newest posted first. */
export function newestTenders(open: readonly RfpListItem[], lang: string): RfpListItem[] {
  const sorted = [...open].sort((a, b) => (postedOn(b) ?? "").localeCompare(postedOn(a) ?? "") || a.slug.localeCompare(b.slug));
  return quebecLast(sorted, (r) => r.slug, lang);
}

/** Open tenders closing today through CLOSING_DAYS out, soonest first. */
export function closingTenders(open: readonly RfpListItem[], lang: string, now = new Date()): RfpListItem[] {
  const soon = open
    .filter((r) => {
      const d = daysUntil(r.deadline, now);
      return d !== null && d >= 0 && d <= CLOSING_DAYS;
    })
    .sort((a, b) => (a.deadline ?? "").localeCompare(b.deadline ?? "") || a.slug.localeCompare(b.slug));
  return quebecLast(soon, (r) => r.slug, lang);
}

/**
 * Every published contract award in these rows (one country's board), newest
 * first, with the winning company and its /contract-winners page. The same
 * rules as that page: only award notices, never a person's name.
 */
export function awardPosts(rows: readonly RfpListItem[], lang: string, now = new Date()): AwardPost[] {
  const out: AwardPost[] = [];
  const seen = new Set<string>();
  for (const w of winnersFromRfps([...rows], 1)) {
    for (const a of w.awards) {
      const ago = daysAgo(a.date, now);
      // An award dated in the future is a data error, not news.
      if (seen.has(a.slug) || (ago !== null && ago < 0)) continue;
      seen.add(a.slug);
      out.push({ slug: a.slug, title: a.title, winner: w.name, winnerSlug: w.slug, amount: a.amount, date: day(a.date), region: a.regionName, categories: a.categories });
    }
  }
  out.sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "") || (b.amount ?? 0) - (a.amount ?? 0) || a.slug.localeCompare(b.slug));
  return quebecLast(out, (a) => a.slug, lang);
}

/** The biggest of each city's newest permits, newest first. Rows without a builder or a value are left out. */
export function permitPosts(cities: readonly { page: Pick<PermitCityPage, "city" | "slug">; latest: readonly PermitPageRow[] }[], perCity = PERMITS_PER_CITY): PermitPost[] {
  const out: PermitPost[] = [];
  for (const { page, latest } of cities) {
    const top = latest
      .filter((r) => r.contractor?.trim() && Number(r.value_cad) > 0 && r.issued_on)
      .sort((a, b) => b.value_cad - a.value_cad || b.issued_on.localeCompare(a.issued_on))
      .slice(0, perCity);
    for (const r of top) {
      out.push({ city: page.city, citySlug: page.slug, contractor: r.contractor.trim(), value: Number(r.value_cad), work: r.work_type?.trim() || null, issued: r.issued_on.slice(0, 10), source: r.source });
    }
  }
  return out.sort((a, b) => b.issued.localeCompare(a.issued) || b.value - a.value || a.contractor.localeCompare(b.contractor));
}

/** One from each lane in turn until `max`; an empty lane is skipped. */
export function interleave<T>(lanes: readonly (readonly T[])[], max: number): T[] {
  const out: T[] = [];
  const at = lanes.map(() => 0);
  while (out.length < max) {
    let took = false;
    for (let i = 0; i < lanes.length && out.length < max; i++) {
      if (at[i] < lanes[i].length) {
        out.push(lanes[i][at[i]++]);
        took = true;
      }
    }
    if (!took) break;
  }
  return out;
}

const tenderItem = (r: RfpListItem): FeedItem => ({ kind: "tender", key: `t:${r.slug}`, r });
const awardItem = (a: AwardPost): FeedItem => ({ kind: "award", key: `w:${a.slug}`, a });
const permitItem = (p: PermitPost, i: number): FeedItem => ({ kind: "permit", key: `p:${p.citySlug}:${p.issued}:${i}`, p });

/** The posts for one view of the feed. */
export function buildFeed(show: FeedShow, src: { tenders: readonly RfpListItem[]; closing: readonly RfpListItem[]; awards: readonly AwardPost[]; permits: readonly PermitPost[] }): FeedItem[] {
  switch (show) {
    case "tenders":
      return src.tenders.slice(0, KIND_MAX).map(tenderItem);
    case "closing":
      return src.closing.slice(0, KIND_MAX).map(tenderItem);
    case "winners":
      return src.awards.slice(0, KIND_MAX).map(awardItem);
    case "permits":
      return src.permits.slice(0, KIND_MAX).map(permitItem);
    default:
      return interleave([src.tenders.map(tenderItem), valuedFirst(src.awards).map(awardItem), src.permits.map(permitItem)], ALL_MAX);
  }
}

/**
 * Wins with a published value first, then the rest, each group in its own (date) order. The mixed
 * view uses it so a dollar figure leads, not "value not disclosed"; the wins filter stays by date.
 */
export const valuedFirst = (awards: readonly AwardPost[]): AwardPost[] => [
  ...awards.filter((a) => Boolean(a.amount)),
  ...awards.filter((a) => !a.amount),
];

export interface TradeRing {
  slug: string;
  name: string;
  n: number;
}

/** The trades with the most open tenders, biggest first, each with its board filter slug. */
export function tradeRings(open: readonly RfpListItem[], categories: readonly { slug: string; name: string }[], max = 8): TradeRing[] {
  const counts = new Map<string, number>();
  for (const r of open) for (const c of new Set(r.categories)) counts.set(c, (counts.get(c) ?? 0) + 1);
  const slugOf = new Map(categories.map((c) => [c.name, c.slug]));
  return [...counts.entries()]
    .flatMap(([name, n]) => {
      const slug = slugOf.get(name);
      return slug ? [{ slug, name, n }] : [];
    })
    .sort((a, b) => b.n - a.n || a.name.localeCompare(b.name))
    .slice(0, max);
}
