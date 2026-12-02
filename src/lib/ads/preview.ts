import "server-only";
/** Advertiser/admin previews: a real card with a preview token (never counted, never billed). */
import { randomUUID } from "node:crypto";
import { adsEnvironment, signingSecret } from "./config";
import type { PlacementId } from "./placements";
import type { RenderableAd } from "./serve";
import { signDecision } from "./token";

export function previewAd(p: {
  campaignId: string;
  advertiserId: string;
  creativeId: string;
  supplierName: string;
  branchName: string | null;
  headline: string;
  body: string;
  ctaType: string;
  ctaLabel: string;
  why: string;
  placement: PlacementId;
  /** Image, logo and link host of the version (see adMedia). */
  media?: Pick<RenderableAd, "image" | "logo" | "host">;
}): RenderableAd | null {
  const secret = signingSecret();
  if (!secret) return null;
  const now = Date.now();
  const token = signDecision({ d: `pv_${randomUUID()}`.slice(0, 64), c: p.campaignId, a: p.advertiserId, v: p.creativeId, p: p.placement, r: "", s: "preview", i: now, e: Math.floor(now / 1000) + 3600, pv: 1, env: adsEnvironment() }, secret);
  return {
    token, decisionId: "preview", supplierName: p.supplierName, branchName: p.branchName, headline: p.headline, body: p.body,
    ctaType: p.ctaType as RenderableAd["ctaType"], ctaLabel: p.ctaLabel, placement: p.placement, why: p.why, preview: true,
    ...p.media,
  };
}
