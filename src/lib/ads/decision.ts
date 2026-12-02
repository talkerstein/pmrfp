/**
 * The matcher: pure, deterministic, no I/O. Given a public page context and
 * the current delivery snapshot it returns one of:
 *   served   a paid, approved, in-coverage campaign scored at/above the threshold
 *   legacy   a legacy sponsor owns the key: the page keeps its existing sponsor card
 *   no_fill  nothing may serve, with the reason (for delivery health)
 *
 * Order: hard filters first (never scored away), provincial owner before
 * national, national only when nobody holds a provincial entitlement, then a
 * weighted score (unknown parts left out and the rest renormalized).
 */
import type { AdCountry } from "./geo";
import { inventoryKey, type LegacyOwner, nationalKey } from "./inventory";
import type { PublicAdContext } from "./context";
import { placementEnabled } from "./placements";
import { TAXONOMY_VERSION } from "./taxonomy";

export const ALGORITHM_VERSION = "match-2026-12-02.1";
export const WEIGHTS = { trade: 0.3, need: 0.25, geography: 0.2, timing: 0.15, supplier: 0.1 } as const;
export type Component = keyof typeof WEIGHTS;

export interface DeliveryCreative {
  id: string;
  version: number;
  headline: string;
  body: string;
  ctaType: "materials_quote" | "supplier_visit" | "trade_account";
  ctaLabel: string;
  destinationUrl: string;
  language: "en" | "fr" | "es";
  reviewStatus: string;
  imageAssetId?: string | null;
  imageAlt?: string | null;
  imageDominant?: string | null;
  logoAssetId?: string | null;
}

export interface DeliveryBranch {
  id: string;
  name: string;
  regionCode: string;
  city: string | null;
  /** City slugs served; empty = the whole region. */
  markets: string[];
  coverageVerified: boolean;
}

export interface DeliveryReservation {
  id: string;
  status: "held" | "reserved" | "release_scheduled" | "released";
  paidThrough: string | null;
}

export interface DeliveryCampaign {
  campaignId: string;
  advertiserId: string;
  advertiserName: string;
  advertiserStatus: "active" | "suspended";
  country: AdCountry;
  regionCode: string;
  trade: string;
  scope: "provincial" | "national";
  inventoryKey: string;
  configStatus: string;
  deliveryPaused: boolean;
  emergencyDisabled: boolean;
  startDate: string | null;
  endDate: string | null;
  offerExpiresAt: string | null;
  targetingVersion: number;
  creative: DeliveryCreative | null;
  branch: DeliveryBranch | null;
  productFamilies: { family: string; verified: boolean }[];
  reservation: DeliveryReservation | null;
}

export interface ScoreComponent {
  weight: number;
  value: number | null;
  reason: string;
}

export interface Rejection {
  campaignId: string;
  reasons: string[];
}

export type Decision =
  | {
      outcome: "served";
      campaign: DeliveryCampaign;
      creative: DeliveryCreative;
      key: string;
      scope: "provincial" | "national";
      score: number;
      evidence: "strong" | "moderate" | "limited";
      components: Record<Component, ScoreComponent>;
      reasonCodes: string[];
      rejected: Rejection[];
    }
  | { outcome: "legacy"; key: string; legacy: LegacyOwner; reason: "legacy_owner" }
  | { outcome: "no_fill"; reason: string; rejected: Rejection[] };

export interface DecideInput {
  ctx: PublicAdContext;
  campaigns: readonly DeliveryCampaign[];
  legacy: ReadonlyMap<string, LegacyOwner>;
  flags: ReadonlyMap<string, boolean>;
  now: Date;
  minScore: number;
  /** Campaigns already shown on this page view. */
  exclude?: ReadonlySet<string>;
}

const PAID_STATES = new Set(["reserved", "release_scheduled"]);

/** A paid entitlement exists on this key right now (paused or not). */
export function hasEntitlement(c: DeliveryCampaign, now: Date): boolean {
  const r = c.reservation;
  return !!r && PAID_STATES.has(r.status) && !!r.paidThrough && Date.parse(r.paidThrough) >= now.getTime();
}

/** Hard filters. Any reason here means the campaign never serves, whatever its score. */
export function hardFilters(c: DeliveryCampaign, ctx: PublicAdContext, now: Date, exclude?: ReadonlySet<string>): string[] {
  const out: string[] = [];
  const today = now.toISOString().slice(0, 10);
  if (c.advertiserStatus !== "active") out.push("advertiser_suspended");
  if (c.configStatus !== "approved") out.push("not_approved");
  if (!c.creative || c.creative.reviewStatus !== "approved") out.push("creative_not_approved");
  if (!hasEntitlement(c, now)) out.push("not_paid");
  if (c.deliveryPaused) out.push("delivery_paused");
  if (c.emergencyDisabled) out.push("emergency_disabled");
  if (c.country !== ctx.country) out.push("country_mismatch");
  if (c.scope === "provincial" && c.regionCode !== ctx.regionCode) out.push("region_mismatch");
  if (!ctx.trades.includes(c.trade)) out.push("trade_mismatch");
  if ((c.startDate && c.startDate > today) || (c.endDate && c.endDate < today)) out.push("outside_dates");
  if (c.offerExpiresAt && Date.parse(c.offerExpiresAt) < now.getTime()) out.push("offer_expired");
  if (c.creative && c.creative.language !== ctx.lang) out.push("language_mismatch");
  if (exclude?.has(c.campaignId)) out.push("already_on_page");
  if (c.scope === "provincial" && c.branch && c.branch.markets.length && ctx.city) {
    const city = slug(ctx.city);
    if (!c.branch.markets.includes(city)) out.push("outside_service_area");
  }
  return out;
}

const slug = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export function scoreCampaign(c: DeliveryCampaign, ctx: PublicAdContext): { score: number; evidence: "strong" | "moderate" | "limited"; components: Record<Component, ScoreComponent>; reasonCodes: string[] } {
  const reasons: string[] = [];
  const comp = {} as Record<Component, ScoreComponent>;

  const primary = ctx.trades[0] === c.trade;
  comp.trade = { weight: WEIGHTS.trade, value: primary ? 1 : 0.7, reason: primary ? "trade_exact" : "trade_secondary" };

  const families = new Set(c.productFamilies.map((f) => f.family));
  const matched = ctx.needs.filter((n) => families.has(n.family));
  comp.need = ctx.needs.length === 0
    ? { weight: WEIGHTS.need, value: null, reason: "need_unknown" }
    : matched.length
      ? { weight: WEIGHTS.need, value: 1, reason: `need_match:${matched[0].family}` }
      : { weight: WEIGHTS.need, value: 0.3, reason: "need_no_match" };

  const b = c.branch;
  if (!ctx.city || !b) comp.geography = { weight: WEIGHTS.geography, value: null, reason: "geo_unknown" };
  else if (c.scope === "national") comp.geography = b.regionCode === ctx.regionCode ? { weight: WEIGHTS.geography, value: 1, reason: "geo_branch_in_region" } : { weight: WEIGHTS.geography, value: 0.6, reason: "geo_national_coverage" };
  else if (!b.markets.length) comp.geography = { weight: WEIGHTS.geography, value: 1, reason: "geo_region_coverage" };
  else comp.geography = { weight: WEIGHTS.geography, value: 1, reason: "geo_city_in_service_area" };

  const d = ctx.daysToDeadline;
  comp.timing = d === null ? { weight: WEIGHTS.timing, value: null, reason: "deadline_unknown" } : d >= 3 ? { weight: WEIGHTS.timing, value: 1, reason: "deadline_open" } : { weight: WEIGHTS.timing, value: 0.5, reason: "deadline_soon" };

  const verifiedFamily = c.productFamilies.some((f) => f.verified);
  const verifiedCoverage = !!b?.coverageVerified;
  comp.supplier = verifiedFamily && verifiedCoverage
    ? { weight: WEIGHTS.supplier, value: 1, reason: "supplier_verified" }
    : verifiedFamily || verifiedCoverage
      ? { weight: WEIGHTS.supplier, value: 0.8, reason: "supplier_partly_verified" }
      : { weight: WEIGHTS.supplier, value: 0.6, reason: "supplier_declared" };

  let known = 0;
  let total = 0;
  for (const k of Object.keys(comp) as Component[]) {
    reasons.push(comp[k].reason);
    if (comp[k].value === null) continue;
    known += comp[k].weight;
    total += comp[k].weight * (comp[k].value as number);
  }
  const score = known > 0 ? Math.round((100 * total) / known) : 0;
  const evidence = known >= 0.85 ? "strong" : known >= 0.6 ? "moderate" : "limited";
  return { score, evidence, components: comp, reasonCodes: reasons };
}

/** FNV-1a, for a stable tie-break that does not depend on load order. */
function fnv(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

export function decide(input: DecideInput): Decision {
  const { ctx, now } = input;
  if (!placementEnabled(ctx.placement, input.flags)) return { outcome: "no_fill", reason: "placement_disabled", rejected: [] };
  if (ctx.blocked) return { outcome: "no_fill", reason: ctx.blocked, rejected: [] };
  if (!ctx.trades.length) return { outcome: "no_fill", reason: "no_trade_context", rejected: [] };

  const byKey = new Map<string, DeliveryCampaign[]>();
  for (const c of input.campaigns) {
    const list = byKey.get(c.inventoryKey) ?? [];
    list.push(c);
    byKey.set(c.inventoryKey, list);
  }

  const rejected: Rejection[] = [];
  const scored: Extract<Decision, { outcome: "served" }>[] = [];
  let legacy: Extract<Decision, { outcome: "legacy" }> | null = null;
  let provincialBlocked = false;

  for (const trade of ctx.trades) {
    const keys: { key: string; scope: "provincial" | "national" }[] = [];
    if (ctx.regionCode) keys.push({ key: inventoryKey(ctx.country, ctx.regionCode, trade), scope: "provincial" });
    keys.push({ key: nationalKey(ctx.country, trade), scope: "national" });

    let provincialEntitled = false;
    for (const { key, scope } of keys) {
      if (scope === "national" && provincialEntitled) {
        provincialBlocked = true;
        continue; // a provincial entitlement exists: national may not fill this trade here
      }
      const legacyOwner = input.legacy.get(key);
      if (legacyOwner) {
        if (scope === "provincial") provincialEntitled = true;
        if (!legacy) legacy = { outcome: "legacy", key, legacy: legacyOwner, reason: "legacy_owner" };
        continue;
      }
      for (const c of byKey.get(key) ?? []) {
        if (scope === "provincial" && hasEntitlement(c, now)) provincialEntitled = true;
        const reasons = hardFilters(c, ctx, now, input.exclude);
        if (reasons.length) {
          rejected.push({ campaignId: c.campaignId, reasons });
          continue;
        }
        const s = scoreCampaign(c, ctx);
        if (s.score < input.minScore) {
          rejected.push({ campaignId: c.campaignId, reasons: [`below_threshold:${s.score}`] });
          continue;
        }
        scored.push({ outcome: "served", campaign: c, creative: c.creative!, key, scope, ...s, reasonCodes: [scope === "provincial" ? "provincial_owner" : "national_fallback", ...s.reasonCodes], rejected });
      }
    }
  }

  if (scored.length) {
    scored.sort((a, b) => b.score - a.score || (a.scope === b.scope ? 0 : a.scope === "provincial" ? -1 : 1) || fnv(`${ctx.subject}|${a.campaign.campaignId}`) - fnv(`${ctx.subject}|${b.campaign.campaignId}`));
    return { ...scored[0], rejected };
  }
  if (legacy) return legacy;
  const reason = rejected.length
    ? rejected.some((r) => r.reasons.some((x) => x.startsWith("below_threshold"))) ? "below_threshold" : `filtered:${rejected[0].reasons[0]}`
    : provincialBlocked ? "provincial_owner_not_serving" : "no_owner";
  return { outcome: "no_fill", reason, rejected };
}

export const VERSIONS = { algorithm: ALGORITHM_VERSION, taxonomy: TAXONOMY_VERSION };
