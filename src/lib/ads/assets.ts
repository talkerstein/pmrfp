/**
 * Ownership records for uploaded creative images and logos. The advertiser id
 * always comes from the signed-in member's row (lib/ads/auth), never from the
 * request, and every read filters on it.
 */
import type { D1Binding } from "@/lib/d1/contracts";
import { type Membership, canEdit } from "./advertiser";
import type { AdAssetStore } from "./asset-store";
import type { NormalizedImage } from "./media";
import { AdsError, all, first, insert, newId, nowIso, W } from "./store";

export interface AdAsset {
  id: string;
  advertiser_id: string;
  kind: "image" | "logo";
  width: number;
  height: number;
  dominant: string;
  status: "pending" | "ready";
}

/** Uploads per advertiser per rolling 24 hours (abuse brake, not a product limit). */
export const DAILY_UPLOADS = 40;

export async function saveAsset(db: D1Binding, m: Membership, actorId: string, kind: "image" | "logo", img: NormalizedImage, store: AdAssetStore, now = new Date()): Promise<AdAsset> {
  if (!canEdit(m.role)) throw new AdsError("forbidden");
  if (m.status !== "active") throw new AdsError("forbidden", "This advertiser account is suspended.");
  const since = new Date(now.getTime() - 86_400_000).toISOString();
  const recent = await first<{ n: number }>(db, "SELECT COUNT(*) AS n FROM ad_creative_assets WHERE advertiser_id = ? AND created_at > ?", m.advertiserId, since);
  if (Number(recent?.n ?? 0) >= DAILY_UPLOADS) throw new AdsError("too_many_uploads", `You can upload ${DAILY_UPLOADS} images a day. Try again tomorrow.`);
  const id = newId();
  const { createHash } = await import("node:crypto");
  const row = {
    id, advertiser_id: m.advertiserId, kind, sha256: createHash("sha256").update(img.data).digest("hex"), width: img.width, height: img.height,
    bytes: img.data.length, dominant: img.dominant, status: "pending", created_by: actorId, created_at: nowIso(now),
  };
  const r = await insert(db, "ad_creative_assets", row).run();
  if (!r.meta?.changes) throw new AdsError("write_blocked");
  if (!(await store.put(id, img.data))) throw new AdsError("storage_unavailable", "Image storage is not available right now.");
  await db.prepare(`UPDATE ad_creative_assets SET status = 'ready' WHERE id = ? AND advertiser_id = ? AND ${W}`).bind(id, m.advertiserId).run();
  return { id, advertiser_id: m.advertiserId, kind, width: img.width, height: img.height, dominant: img.dominant, status: "ready" };
}

export async function assetOf(db: D1Binding, advertiserId: string, id: string): Promise<AdAsset | null> {
  return first<AdAsset>(db, "SELECT id, advertiser_id, kind, width, height, dominant, status FROM ad_creative_assets WHERE id = ? AND advertiser_id = ? AND status = 'ready'", id, advertiserId);
}

/** A creative may only point at this advertiser's own ready assets of the right kind. */
export async function assertAssets(db: D1Binding, advertiserId: string, c: { imageAssetId?: string | null; logoAssetId?: string | null }) {
  for (const [id, kind] of [[c.imageAssetId, "image"], [c.logoAssetId, "logo"]] as const) {
    if (!id) continue;
    const a = await assetOf(db, advertiserId, id);
    if (!a || a.kind !== kind) throw new AdsError("bad_input", kind === "image" ? "Upload the image again." : "Upload the logo again.");
  }
}

export async function recentAssets(db: D1Binding, advertiserId: string, kind: "image" | "logo", limit = 12) {
  return all<AdAsset>(db, "SELECT id, advertiser_id, kind, width, height, dominant, status FROM ad_creative_assets WHERE advertiser_id = ? AND kind = ? AND status = 'ready' ORDER BY created_at DESC LIMIT ?", advertiserId, kind, limit);
}

export interface VersionMedia {
  versionId: string;
  advertiserId: string;
  /** Served to anyone: the campaign's approved version while delivery is on. */
  isPublic: boolean;
  focalX: number;
  focalY: number;
  fit: "cover" | "contain";
  image: AdAsset | null;
  logo: AdAsset | null;
}

/** Everything the media route needs for one creative version. Never returns another advertiser's file. */
export async function mediaForVersion(db: D1Binding, versionId: string, deliveryOn: boolean): Promise<VersionMedia | null> {
  const r = await first<Record<string, unknown>>(
    db,
    `SELECT v.id, v.image_focal_x, v.image_focal_y, v.image_fit, c.advertiser_id, c.approved_creative_version_id, c.emergency_disabled, a.status AS adv_status,
        ia.id AS i_id, ia.width AS i_w, ia.height AS i_h, ia.dominant AS i_dom, ia.status AS i_status,
        la.id AS l_id, la.width AS l_w, la.height AS l_h, la.dominant AS l_dom, la.status AS l_status
     FROM ad_creative_versions v
     JOIN ad_campaigns c ON c.id = v.campaign_id
     JOIN ad_advertisers a ON a.id = c.advertiser_id
     LEFT JOIN ad_creative_assets ia ON ia.id = v.image_asset_id AND ia.advertiser_id = c.advertiser_id AND ia.kind = 'image'
     LEFT JOIN ad_creative_assets la ON la.id = v.logo_asset_id AND la.advertiser_id = c.advertiser_id AND la.kind = 'logo'
     WHERE v.id = ?`,
    versionId,
  );
  if (!r) return null;
  const advertiserId = String(r.advertiser_id);
  const asset = (p: "i" | "l", kind: "image" | "logo"): AdAsset | null =>
    r[`${p}_id`] && r[`${p}_status`] === "ready"
      ? { id: String(r[`${p}_id`]), advertiser_id: advertiserId, kind, width: Number(r[`${p}_w`]), height: Number(r[`${p}_h`]), dominant: String(r[`${p}_dom`]), status: "ready" }
      : null;
  return {
    versionId,
    advertiserId,
    isPublic: deliveryOn && r.approved_creative_version_id === versionId && Number(r.emergency_disabled) !== 1 && r.adv_status === "active",
    focalX: Number(r.image_focal_x ?? 50),
    focalY: Number(r.image_focal_y ?? 50),
    fit: r.image_fit === "contain" ? "contain" : "cover",
    image: asset("i", "image"),
    logo: asset("l", "logo"),
  };
}
