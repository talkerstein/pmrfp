/**
 * The ad context adapter. It turns a PUBLIC page into the small, bounded
 * context the matcher sees. It copies named public fields only, so private
 * fields that happen to ride along on an object (bids, notes, documents,
 * amounts, contacts) can never reach the matcher, a log or a decision row.
 *
 * This module must not import any database, bid, attachment or session code
 * (checked by test/unit/ads-privacy.test.ts). Ads are contextual: no profile,
 * identity, history or cookie is ever an input.
 */
import { type AdCountry, citySlug, regionCode } from "./geo";
import { classifyNeeds, type NeedEvidence } from "./taxonomy";
import type { PlacementId } from "./placements";

export type AdLang = "en" | "fr" | "es";

export interface PublicAdContext {
  placement: PlacementId;
  country: AdCountry;
  /** Province/state code, or null when the page has no region (then no provincial key can match). */
  regionCode: string | null;
  regionLabel: string | null;
  city: string | null;
  /** Trade slugs, primary first. */
  trades: string[];
  needs: NeedEvidence[];
  /** Days until the public deadline; null when unknown. Negative = closed. */
  daysToDeadline: number | null;
  lang: AdLang;
  /** Public reference used for rotation and the inquiry form (slug or trade|region). */
  subject: string;
  /** Human words for "why am I seeing this" (public facts only). */
  subjectLabel: string;
  /** Public opportunity title, when the page is one opportunity. */
  opportunityTitle: string | null;
  /** Page-level reason the slot cannot carry an ad (closed listing, award notice...). */
  blocked: string | null;
}

/** The ONLY opportunity fields the adapter accepts. All are shown publicly on the page. */
export interface PublicOpportunityFields {
  slug: string;
  title: string;
  summary: string | null;
  categories: string[];
  province: string | null;
  city: string | null;
  deadline: string | null;
  status: "open" | "awarded" | "closed";
}

const DAY = 86_400_000;

function daysUntil(deadline: string | null, now: Date): number | null {
  if (!deadline) return null;
  const t = Date.parse(deadline.length === 10 ? `${deadline}T23:59:59-05:00` : deadline);
  return Number.isFinite(t) ? Math.floor((t - now.getTime()) / DAY) : null;
}

/** "Glass and Windows" or "glass-and-windows" → "glass-and-windows" (same rule as sponsors' tradeSlug / trade_categories.slug). */
export function tradeKey(nameOrSlug: string): string {
  return String(nameOrSlug).toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function cleanTrades(list: readonly string[]): string[] {
  return [...new Set(list.map(tradeKey).filter((t) => /^[a-z0-9-]{1,60}$/.test(t)))].slice(0, 6);
}

export function opportunityContext(
  o: PublicOpportunityFields,
  opts: { country: AdCountry; lang: AdLang; placement?: PlacementId; isAward?: boolean; now?: Date },
): PublicAdContext {
  const pick: PublicOpportunityFields = {
    slug: String(o.slug), title: String(o.title ?? ""), summary: o.summary ?? null, categories: [...(o.categories ?? [])],
    province: o.province ?? null, city: o.city ?? null, deadline: o.deadline ?? null, status: o.status,
  };
  const now = opts.now ?? new Date();
  const code = regionCode(opts.country, pick.province);
  const days = daysUntil(pick.deadline, now);
  const blocked = opts.isAward ? "award_notice" : pick.status !== "open" ? "listing_not_open" : days !== null && days < 0 ? "deadline_passed" : null;
  return {
    placement: opts.placement ?? "opportunity_detail_supplier",
    country: opts.country,
    regionCode: code,
    regionLabel: pick.province,
    city: pick.city,
    trades: cleanTrades(pick.categories),
    needs: classifyNeeds(`${pick.title}\n${pick.summary ?? ""}`),
    daysToDeadline: days,
    lang: opts.lang,
    subject: pick.slug,
    subjectLabel: [pick.city, pick.province].filter(Boolean).join(", "),
    opportunityTitle: pick.title || null,
    blocked,
  };
}

export function tradeRegionContext(
  t: { trade: string; country: AdCountry; province: string | null; city: string | null; subject: string },
  opts: { lang: AdLang; placement?: PlacementId },
): PublicAdContext {
  return {
    placement: opts.placement ?? "trade_region_sponsor",
    country: t.country,
    regionCode: regionCode(t.country, t.province),
    regionLabel: t.province,
    city: t.city,
    trades: cleanTrades([t.trade]),
    needs: [],
    daysToDeadline: null,
    lang: opts.lang,
    subject: t.subject,
    subjectLabel: [t.city, t.province].filter(Boolean).join(", "),
    opportunityTitle: null,
    blocked: null,
  };
}

/** List placement: only when the board is filtered to one trade and shows enough organic results. */
export function listContext(
  l: { trade: string | null; country: AdCountry; province: string | null; organicCount: number; subject: string },
  opts: { lang: AdLang },
): PublicAdContext {
  const base = tradeRegionContext({ trade: l.trade ?? "", country: l.country, province: l.province, city: null, subject: l.subject }, { lang: opts.lang, placement: "opportunity_list_inline" });
  const blocked = !l.trade ? "no_trade_filter" : l.organicCount <= 5 ? "too_few_organic_results" : null;
  return { ...base, blocked };
}

export { citySlug };
