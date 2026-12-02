import { UUID } from "@/lib/d1/contracts";
import { adAssetStore } from "@/lib/ads/asset-store";
import { mediaForVersion } from "@/lib/ads/assets";
import { mediaViewer } from "@/lib/ads/auth";
import { adsDeliveryEnabled, adsSelfServeEnabled } from "@/lib/ads/config";
import { isAdRatio } from "@/lib/ads/creative-shape";
import { adsDb } from "@/lib/ads/db";
import { MEDIA_HEADERS, renderAdImage } from "@/lib/ads/media";

/**
 * /ads/media/<creative version>/<landscape|square|portrait|logo>.webp
 *
 * Ad pictures are served from PMRFP's own domain (no third-party image hosts,
 * no tracking pixels). The approved, delivering version is public; any other
 * version only to the advertiser's members and PMRFP admins. A version's
 * content never changes, so a public file can be cached.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ version: string; file: string }> }) {
  const missing = () => new Response(null, { status: 404, headers: { "cache-control": "no-store" } });
  const { version, file } = await params;
  const m = /^(landscape|square|portrait|logo)\.webp$/.exec(file);
  if (!m || !UUID.test(version)) return missing();
  const delivery = adsDeliveryEnabled();
  if (!delivery && !adsSelfServeEnabled()) return missing();
  const db = await adsDb();
  if (!db) return missing();
  const media = await mediaForVersion(db, version, delivery);
  if (!media) return missing();
  if (!media.isPublic && !(await mediaViewer(media.advertiserId, db))) return missing();
  const kind = m[1];
  const asset = kind === "logo" ? media.logo : media.image;
  const store = adAssetStore();
  const master = asset && store ? await store.get(asset.id) : null;
  if (!asset || !master) return missing();
  const body = kind === "logo" || !isAdRatio(kind) ? master : await renderAdImage(master, asset, kind, { x: media.focalX, y: media.focalY }, media.fit);
  return new Response(new Uint8Array(body), {
    headers: { ...MEDIA_HEADERS, "cache-control": media.isPublic ? "public, max-age=3600, stale-while-revalidate=86400" : "private, no-store" },
  });
}
