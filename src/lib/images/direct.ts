/**
 * Images the browser must load itself, skipping the Next.js image resizer.
 *
 * On the live server (Dev's VPS) the resizer fetches local URLs itself and
 * does not follow redirects. Member logos stored before the move off
 * Supabase are served at /api/migration/public-asset/<id>, which answers
 * with a 307 to a short-lived signed copy on Cloudflare R2, so the resizer
 * failed ("internal response is invalid", HTTP 500) and every such logo
 * showed as a broken image: 27 of the 68 directory members on Dec 8, 2026.
 * Logos uploaded since the move (/api/company-media/<id>) are private,
 * no-store responses and are loaded directly too (lib/d1/public-asset-preview).
 * SVGs are never resized.
 */
const DIRECT = /^\/api\/(?:migration\/public-asset\/[a-f0-9]{64}|company-media\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

export function loadsDirect(src: string): boolean {
  return DIRECT.test(src) || /\.svg$/i.test(src.split(/[?#]/)[0]);
}
