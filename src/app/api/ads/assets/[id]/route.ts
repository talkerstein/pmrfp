import { UUID } from "@/lib/d1/contracts";
import { adAssetStore } from "@/lib/ads/asset-store";
import { assetOf } from "@/lib/ads/assets";
import { advertiserForRequest } from "@/lib/ads/auth";
import { MEDIA_HEADERS } from "@/lib/ads/media";

/** The uncropped upload, for the advertiser's own composer. Never public, never cached. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const missing = () => new Response(null, { status: 404, headers: { "cache-control": "no-store" } });
  const { id } = await params;
  if (!UUID.test(id)) return missing();
  const auth = await advertiserForRequest();
  if (!auth) return missing();
  const asset = await assetOf(auth.db, auth.membership.advertiserId, id);
  const data = asset ? await adAssetStore()?.get(asset.id) : null;
  if (!data) return missing();
  return new Response(new Uint8Array(data), { headers: { ...MEDIA_HEADERS, "cache-control": "private, no-store" } });
}
