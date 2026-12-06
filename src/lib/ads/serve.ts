import "server-only";
/**
 * Serving: runs the matcher for one slot on one page view and returns what to
 * render. Fails closed: switched off, no database, a slow or broken database,
 * or any error means "render the page's existing sponsor slot" (or nothing),
 * never a broken page (verification scenario 12).
 */
import { after } from "next/server";
import { cache } from "react";
import { getSponsorSnapshot } from "@/lib/sponsors/data";
import { torontoDay } from "@/lib/sponsors/model";
import { adsDeliveryEnabled, adsEnvironment, DECISION_TTL_SECONDS, minScore, signingSecret } from "./config";
import type { PublicAdContext } from "./context";
import { ALGORITHM_VERSION, decide, type Decision, hasEntitlement } from "./decision";
import { adsDb } from "./db";
import { regionName } from "./geo";
import { inventoryKey, legacyOwners, nationalKey } from "./inventory";
import { decisionStatement, healthStatement, loadDelivery, newId } from "./store";
import { TAXONOMY_VERSION } from "./taxonomy";
import { signDecision } from "./token";
import { AD_RATIO_IDS, type AdRatio, mediaPath } from "./creative-shape";
import { displayHost } from "./destination";

export interface RenderableAd {
  token: string;
  decisionId: string;
  supplierName: string;
  branchName: string | null;
  headline: string;
  body: string;
  ctaType: "materials_quote" | "supplier_visit" | "trade_account";
  ctaLabel: string;
  placement: string;
  /** Public facts only: "Electrical work in Ontario". */
  why: string;
  preview: boolean;
  /** Crops of the advertiser's picture, one per aspect ratio, all on PMRFP's own domain. */
  image?: AdImage | null;
  /** The advertiser's logo (PMRFP's own domain), or null for a lettered tile. */
  logo?: string | null;
  /** "example.com": where the website button goes. */
  host?: string | null;
}

export interface AdImage {
  src: Record<AdRatio, string>;
  /** "" = decorative: the headline next to it says the same thing. */
  alt: string;
  /** Shown while the picture loads. */
  background: string;
  /** Live composer only: src is the uncropped upload and CSS does the crop. */
  focal?: { x: number; y: number; fit: "cover" | "contain" };
}

/** Image fields for a stored creative version (served from /ads/media/<version>/...). */
export function adMedia(versionId: string, c: { imageAssetId?: string | null; imageAlt?: string | null; imageDominant?: string | null; logoAssetId?: string | null; destinationUrl: string }) {
  return {
    image: c.imageAssetId
      ? { src: Object.fromEntries(AD_RATIO_IDS.map((r) => [r, mediaPath(versionId, r)])) as Record<AdRatio, string>, alt: c.imageAlt ?? "", background: c.imageDominant ?? "#f5f5fa" }
      : null,
    logo: c.logoAssetId ? mediaPath(versionId, "logo") : null,
    host: displayHost(c.destinationUrl),
  };
}

export type ServeResult =
  | { kind: "ad"; ad: RenderableAd }
  /** Fall back to the page's existing sponsor slot (legacy owner, nothing to serve, ads off). */
  | { kind: "fallback"; reason: string }
  /** A paid owner holds this slot but cannot serve now (e.g. paused): show nothing rather than a competitor. */
  | { kind: "empty"; reason: string };

const SNAPSHOT_TIMEOUT_MS = 1500;

/** Campaigns already shown on this page view (one request). */
const pageShown = cache(() => new Set<string>());

function timeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([p, new Promise<T>((_, reject) => setTimeout(() => reject(new Error("ads_timeout")), ms))]);
}

export function whyLabel(ctx: PublicAdContext, trade: string): string {
  const t = trade.replace(/-/g, " ");
  const where = ctx.city ? `${ctx.city}, ${ctx.regionLabel ?? ""}`.replace(/, $/, "") : ctx.regionCode ? regionName(ctx.country, ctx.regionCode) : ctx.country === "CA" ? "Canada" : "the United States";
  return `${t.charAt(0).toUpperCase()}${t.slice(1)} work in ${where}`;
}

export async function serveAd(ctx: PublicAdContext): Promise<ServeResult> {
  if (!adsDeliveryEnabled()) return { kind: "fallback", reason: "disabled" };
  try {
    const secret = signingSecret();
    const db = await adsDb();
    if (!secret || !db) return { kind: "fallback", reason: "unavailable" };
    const [snap, paid] = await Promise.all([timeout(loadDelivery(db), SNAPSHOT_TIMEOUT_MS), getSponsorSnapshot()]);
    const now = new Date();
    const shown = pageShown();
    const decision: Decision = decide({ ctx, campaigns: snap.campaigns, legacy: legacyOwners(paid, torontoDay(now)), flags: snap.flags, now, minScore: minScore(), exclude: shown });
    const day = torontoDay(now);
    const counted = !(decision.outcome === "no_fill" && (decision.reason === "placement_disabled" || decision.reason === ctx.blocked));

    if (decision.outcome !== "served") {
      const reason = decision.outcome === "legacy" ? "legacy_owner" : decision.reason;
      after(async () => {
        try {
          await db.batch([
            ...(counted ? [healthStatement(db, day, ctx.placement, "eligible", "")] : []),
            healthStatement(db, day, ctx.placement, decision.outcome, reason),
          ]);
        } catch { /* health counts are best effort */ }
      });
      if (decision.outcome === "legacy") return { kind: "fallback", reason };
      // A paid owner holds one of this page's keys: never show a competing house supplier instead.
      const owned = new Set(snap.campaigns.filter((c) => hasEntitlement(c, now)).map((c) => c.inventoryKey));
      const pageKeys = ctx.trades.flatMap((t) => [ctx.regionCode ? inventoryKey(ctx.country, ctx.regionCode, t) : "", nationalKey(ctx.country, t)]);
      if (pageKeys.some((k) => owned.has(k))) return { kind: "empty", reason };
      return { kind: "fallback", reason };
    }

    shown.add(decision.campaign.campaignId);
    const id = newId();
    const env = adsEnvironment();
    const exp = Math.floor(now.getTime() / 1000) + DECISION_TTL_SECONDS;
    const token = signDecision({ d: id, c: decision.campaign.campaignId, a: decision.campaign.advertiserId, v: decision.creative.id, p: ctx.placement, r: ctx.regionCode ?? "", s: ctx.subject.slice(0, 240), i: now.getTime(), e: exp, pv: 0, env }, secret);
    after(async () => {
      try {
        await db.batch([
          decisionStatement(db, {
            id, placement: ctx.placement, campaignId: decision.campaign.campaignId, creativeVersionId: decision.creative.id, advertiserId: decision.campaign.advertiserId,
            inventoryKey: decision.key, regionCode: ctx.regionCode ?? "", score: decision.score, evidence: decision.evidence, reasonCodes: decision.reasonCodes,
            components: decision.components, algorithmVersion: ALGORITHM_VERSION, taxonomyVersion: TAXONOMY_VERSION, targetingVersion: decision.campaign.targetingVersion,
            preview: false, environment: env, expiresAt: new Date(exp * 1000).toISOString(),
          }),
          healthStatement(db, day, ctx.placement, "eligible", ""),
          healthStatement(db, day, ctx.placement, "served", decision.scope),
        ]);
      } catch (error) {
        console.error("[ads] decision log failed", (error as Error).message);
      }
    });
    return {
      kind: "ad",
      ad: {
        token, decisionId: id, supplierName: decision.campaign.advertiserName, branchName: decision.campaign.branch?.name ?? null,
        headline: decision.creative.headline, body: decision.creative.body, ctaType: decision.creative.ctaType, ctaLabel: decision.creative.ctaLabel,
        placement: ctx.placement, why: whyLabel(ctx, decision.campaign.trade), preview: false,
        ...adMedia(decision.creative.id, decision.creative),
      },
    };
  } catch (error) {
    console.error("[ads] serve failed", (error as Error).message);
    return { kind: "fallback", reason: "error" };
  }
}
