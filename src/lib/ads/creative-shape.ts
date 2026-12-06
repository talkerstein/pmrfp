/**
 * Creative image shapes. Pure (no Node imports) so the advertiser's live
 * preview in the browser and the server crop use the same numbers.
 *
 * An advertiser uploads ONE image. PMRFP cuts it to each aspect ratio on
 * request: "cover" crops around a focal point, "contain" fits the whole image
 * on a background of its own dominant colour. cropBox follows the same rule as
 * CSS object-position, so the browser preview (object-fit: cover;
 * object-position: x% y%) shows exactly the pixels the server serves.
 */
export const AD_RATIOS = {
  landscape: { w: 1200, h: 628, label: "Wide 1.91:1", use: "Opportunity and trade pages" },
  square: { w: 600, h: 600, label: "Square 1:1", use: "Search results, and wide opportunity pages" },
  portrait: { w: 800, h: 1000, label: "Tall 4:5", use: "Side rail (not on the site yet)" },
} as const;

export type AdRatio = keyof typeof AD_RATIOS;
export const AD_RATIO_IDS = Object.keys(AD_RATIOS) as AdRatio[];
export const isAdRatio = (s: string): s is AdRatio => s in AD_RATIOS;

export type ImageFit = "cover" | "contain";

/** Uploads below this on the short side are refused; below the "sharp" size they work but look soft. */
export const MIN_SHORT_SIDE = 300;
export const SHARP_SIZE = { w: 1200, h: 628 };
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
export const MAX_LOGO_BYTES = 2 * 1024 * 1024;

export const clampPct = (n: unknown): number => {
  const v = typeof n === "number" ? n : Number(n);
  return Number.isFinite(v) ? Math.min(100, Math.max(0, Math.round(v))) : 50;
};

/** The largest box of the target ratio inside the source, placed like CSS object-position fx% fy%. */
export function cropBox(srcW: number, srcH: number, ratio: AdRatio, fx = 50, fy = 50) {
  const target = AD_RATIOS[ratio].w / AD_RATIOS[ratio].h;
  let width = srcW;
  let height = Math.round(srcW / target);
  if (height > srcH) {
    height = srcH;
    width = Math.min(srcW, Math.round(srcH * target));
  }
  width = Math.max(1, width);
  height = Math.max(1, height);
  return {
    left: Math.round(((srcW - width) * clampPct(fx)) / 100),
    top: Math.round(((srcH - height) * clampPct(fy)) / 100),
    width,
    height,
  };
}

/** Plain words about the upload's size, for the composer. */
export function sizeAdvice(w: number, h: number): { ok: boolean; note: string | null } {
  if (Math.min(w, h) < MIN_SHORT_SIDE) return { ok: false, note: `Too small (${w} × ${h}). Use at least ${MIN_SHORT_SIDE} pixels on the short side.` };
  if (w < SHARP_SIZE.w || h < SHARP_SIZE.h) return { ok: true, note: `${w} × ${h} works, but ${SHARP_SIZE.w} × ${SHARP_SIZE.h} or larger looks sharper.` };
  return { ok: true, note: null };
}

/** Where each placement's card takes its image from (see components/ads/ad-card.tsx). */
export const PLACEMENT_RATIOS: Record<string, AdRatio[]> = {
  opportunity_detail_supplier: ["landscape", "square"],
  opportunity_list_inline: ["square"],
  trade_region_sponsor: ["landscape"],
  desktop_right_rail: ["portrait"],
};

export const mediaPath = (versionId: string, file: AdRatio | "logo") => `/ads/media/${versionId}/${file}.webp`;
