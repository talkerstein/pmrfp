import { NextResponse } from "next/server";
import { canEdit } from "@/lib/ads/advertiser";
import { adAssetStore } from "@/lib/ads/asset-store";
import { saveAsset } from "@/lib/ads/assets";
import { advertiserForRequest } from "@/lib/ads/auth";
import { MAX_IMAGE_BYTES, sizeAdvice } from "@/lib/ads/creative-shape";
import { normalizeAdImage } from "@/lib/ads/media";
import { AdsError } from "@/lib/ads/store";

const NO_STORE = { "cache-control": "no-store" };
const fail = (status: number, error: string, message?: string) => NextResponse.json({ error, message: message ?? null }, { status, headers: NO_STORE });

/** Requests from another site (or a script on one) are refused: the browser marks them. */
function sameOrigin(request: Request) {
  const site = request.headers.get("sec-fetch-site");
  if (site) return site === "same-origin";
  const origin = request.headers.get("origin");
  if (!origin) return false;
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

/**
 * Upload one creative image or logo for the signed-in advertiser. The file is
 * checked and re-encoded (lib/ads/media), stored privately, and only becomes
 * visible to the public once a creative using it is approved and delivering.
 */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return fail(403, "cross_site");
  const auth = await advertiserForRequest();
  if (!auth) return fail(404, "not_found");
  if (!canEdit(auth.membership.role)) return fail(403, "forbidden", "Your role cannot change ads.");
  if (Number(request.headers.get("content-length") ?? 0) > MAX_IMAGE_BYTES + 64 * 1024) return fail(413, "file_too_large", "Images can be up to 8 MB.");
  const store = adAssetStore();
  if (!store) return fail(503, "storage_unavailable", "Image uploads are not available yet.");
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return fail(400, "bad_request");
  }
  const file = form.get("file");
  const kind = form.get("kind") === "logo" ? "logo" : "image";
  if (!(file instanceof File)) return fail(400, "no_file", "Choose an image to upload.");
  try {
    const img = await normalizeAdImage(Buffer.from(await file.arrayBuffer()), kind);
    const asset = await saveAsset(auth.db, auth.membership, auth.userId, kind, img, store);
    return NextResponse.json(
      { id: asset.id, kind, width: asset.width, height: asset.height, dominant: asset.dominant, url: `/api/ads/assets/${asset.id}`, advice: kind === "image" ? sizeAdvice(asset.width, asset.height).note : null },
      { status: 201, headers: NO_STORE },
    );
  } catch (error) {
    if (error instanceof AdsError) {
      const status = error.code === "file_too_large" ? 413 : error.code === "too_many_uploads" ? 429 : error.code === "storage_unavailable" ? 503 : error.code === "forbidden" ? 403 : 422;
      return fail(status, error.code, error.message === error.code ? undefined : error.message);
    }
    console.error("[ads] upload failed", (error as Error).message);
    return fail(500, "upload_failed", "The upload failed. Please try again.");
  }
}
