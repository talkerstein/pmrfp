import "server-only";
/**
 * Creative images on the server: check and normalize an upload once, then cut
 * it to each aspect ratio on request (lib/ads/creative-shape.ts holds the
 * shapes and the crop rule the browser preview shares).
 *
 * Uploads are raster only (JPEG, PNG, WebP, AVIF). No SVG: it can carry
 * scripts and links. sharp re-encodes everything to WebP, which drops EXIF
 * (camera, GPS) and any other metadata.
 */
import sharp from "sharp";
import { AD_RATIOS, type AdRatio, cropBox, type ImageFit, MAX_IMAGE_BYTES, MAX_LOGO_BYTES, MIN_SHORT_SIDE } from "./creative-shape";
import { AdsError } from "./store";

export interface NormalizedImage {
  data: Buffer;
  width: number;
  height: number;
  /** #rrggbb, used behind "fit whole image" crops. */
  dominant: string;
}

const MASTER_LONG_SIDE = 2400;
const LOGO_SIDE = 256;

function isRaster(b: Buffer) {
  return (
    b.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])) ||
    b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) ||
    (b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP") ||
    (b.toString("ascii", 4, 8) === "ftyp" && /^(avif|avis|mif1)$/.test(b.toString("ascii", 8, 12)))
  );
}

const hex = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");

export async function normalizeAdImage(source: Buffer, kind: "image" | "logo"): Promise<NormalizedImage> {
  const max = kind === "logo" ? MAX_LOGO_BYTES : MAX_IMAGE_BYTES;
  if (!source.length || source.length > max) throw new AdsError("file_too_large", `Images can be up to ${Math.round(max / 1024 / 1024)} MB.`);
  if (!isRaster(source)) throw new AdsError("invalid_image", "Upload a JPEG, PNG, WebP or AVIF image.");
  let data: Buffer;
  try {
    const base = sharp(source, { limitInputPixels: 40_000_000, failOn: "error" }).rotate();
    if (kind === "logo") {
      data = await base
        .resize(LOGO_SIDE, LOGO_SIDE, { fit: "contain", withoutEnlargement: false, background: { r: 0, g: 0, b: 0, alpha: 0 } })
        .webp({ quality: 90 })
        .toBuffer();
    } else {
      data = await base.resize(MASTER_LONG_SIDE, MASTER_LONG_SIDE, { fit: "inside", withoutEnlargement: true }).webp({ quality: 86 }).toBuffer();
    }
  } catch {
    throw new AdsError("invalid_image", "That file could not be read as an image.");
  }
  const meta = await sharp(data).metadata();
  const width = meta.width ?? 0;
  const height = meta.height ?? 0;
  if (kind === "image" && Math.min(width, height) < MIN_SHORT_SIDE) {
    throw new AdsError("image_too_small", `The image is ${width} × ${height}. Use at least ${MIN_SHORT_SIDE} pixels on the short side.`);
  }
  const { dominant: d } = await sharp(data).stats();
  return { data, width, height, dominant: `#${hex(d.r)}${hex(d.g)}${hex(d.b)}` };
}

/** Small in-process cache: crops are deterministic for (asset, ratio, focal point, fit). */
const renditions = new Map<string, Buffer>();
const RENDITION_CACHE = 64;

export async function renderAdImage(
  master: Buffer,
  a: { id: string; width: number; height: number; dominant: string },
  ratio: AdRatio,
  focal: { x: number; y: number },
  fit: ImageFit,
): Promise<Buffer> {
  const key = `${a.id}:${ratio}:${focal.x}:${focal.y}:${fit}`;
  const hit = renditions.get(key);
  if (hit) return hit;
  const { w, h } = AD_RATIOS[ratio];
  const img = sharp(master, { failOn: "error" });
  const out =
    fit === "contain"
      ? await img.resize(w, h, { fit: "contain", background: a.dominant }).webp({ quality: 82 }).toBuffer()
      : await img.extract(cropBox(a.width, a.height, ratio, focal.x, focal.y)).resize(w, h, { fit: "fill" }).webp({ quality: 82 }).toBuffer();
  if (renditions.size >= RENDITION_CACHE) renditions.delete(renditions.keys().next().value as string);
  renditions.set(key, out);
  return out;
}

export const MEDIA_HEADERS = {
  "content-type": "image/webp",
  "x-content-type-options": "nosniff",
  "content-security-policy": "default-src 'none'; sandbox",
  "cross-origin-resource-policy": "same-origin",
  "referrer-policy": "no-referrer",
} as const;
