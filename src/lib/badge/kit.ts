/**
 * The badge kit's rules (pure, unit-tested): which companies can get a badge,
 * the install tabs, and the guards on the two counters behind it.
 *
 *  - claim (/api/badge-kit/claim): a signed-in member copied their own
 *    company's badge code. Recorded as member_growth_events kind
 *    "badge_claim", detail "<theme>:<platform>".
 *  - visit (/api/badge-kit/visit): someone opened a company profile from a
 *    badge link (utm_source=badge). Recorded as "badge_visit" with the
 *    company id only: no user, no cookie, no IP.
 *
 * Both are same-origin POSTs with a tiny body; bots, cross-site posts and
 * Do-Not-Track / Global Privacy Control browsers are not counted. The routes
 * live under /api/badge-kit, not /api/badge/<x>: /api/badge/<slug> is the
 * badge image, and a static /api/badge/claim would shadow a company whose
 * slug is "claim".
 */
import { isBotUserAgent, optedOut } from "@/lib/tracking/privacy";

interface HeaderBag {
  get(name: string): string | null;
}

/** Origin host equals the request's own host (older browsers without Sec-Fetch-Site). */
function originMatchesHost(req: { url: string; headers: HeaderBag }): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).host === new URL(req.url).host;
  } catch {
    return false;
  }
}

export const BADGE_PLATFORMS = ["wordpress", "shopify", "wix", "squarespace", "custom"] as const;
export type BadgePlatform = (typeof BADGE_PLATFORMS)[number];
export type KitTheme = "light" | "dark";

/** Bodies are a few dozen bytes; anything bigger is not ours. */
export const KIT_MAX_BYTES = 512;
export const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const CLAIM_PATH = "/api/badge-kit/claim";
export const VISIT_PATH = "/api/badge-kit/visit";

export function isBadgePlatform(v: unknown): v is BadgePlatform {
  return typeof v === "string" && (BADGE_PLATFORMS as readonly string[]).includes(v);
}

/** A company can hand out a badge once its listing is approved, public and real. */
export function badgeEligible(org: { slug?: string | null; profile_status?: string | null; is_demo?: boolean | number | null; status?: string | null } | null | undefined): boolean {
  if (!org?.slug || !SLUG_RE.test(org.slug)) return false;
  if (org.profile_status !== "approved") return false;
  if (org.is_demo === true || org.is_demo === 1) return false;
  return !org.status || org.status === "active";
}

export function claimDetail(theme: KitTheme, platform: BadgePlatform | null): string {
  return `${theme}:${platform ?? "none"}`;
}

/** The page URL carries the badge's UTM source (the link in every badge snippet). */
export function cameFromBadge(search: string | null | undefined): boolean {
  try {
    return new URLSearchParams(search ?? "").get("utm_source") === "badge";
  } catch {
    return false;
  }
}

export type KitCheck = { ok: true } | { ok: false; status: 204 | 403 | 405 | 413; reason: "method" | "size" | "cross_site" | "bot" | "opted_out" };

/**
 * Everything decided before the body is read. `liveOrigin`: on the live
 * server the app sees its own internal URL, so the Origin is compared with
 * the public site instead (lib/d1/staging-config matchesCustomerOrigin).
 */
export function checkKitRequest(req: { method: string; url: string; headers: HeaderBag }, opts: { liveOrigin?: string | null } = {}): KitCheck {
  if (req.method.toUpperCase() !== "POST") return { ok: false, status: 405, reason: "method" };
  const len = Number(req.headers.get("content-length") ?? "");
  if (Number.isFinite(len) && len > KIT_MAX_BYTES) return { ok: false, status: 413, reason: "size" };
  const site = req.headers.get("sec-fetch-site");
  const origin = req.headers.get("origin");
  const same = site ? site === "same-origin" : opts.liveOrigin ? origin === opts.liveOrigin : originMatchesHost(req);
  if (!same) return { ok: false, status: 403, reason: "cross_site" };
  if (isBotUserAgent(req.headers.get("user-agent"))) return { ok: false, status: 403, reason: "bot" };
  if (optedOut(req.headers)) return { ok: false, status: 204, reason: "opted_out" };
  return { ok: true };
}

function parse(text: string): Record<string, unknown> | null {
  if (new TextEncoder().encode(text).length > KIT_MAX_BYTES) return null;
  try {
    const v: unknown = JSON.parse(text);
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** {theme, platform}: theme light|dark, platform one of the tabs or null. */
export function parseClaimBody(text: string): { theme: KitTheme; platform: BadgePlatform | null } | null {
  const b = parse(text);
  if (!b) return null;
  if (b.theme !== "light" && b.theme !== "dark") return null;
  if (b.platform != null && !isBadgePlatform(b.platform)) return null;
  return { theme: b.theme, platform: (b.platform as BadgePlatform | null | undefined) ?? null };
}

/** {slug}: the profile the badge link opened. */
export function parseVisitBody(text: string): string | null {
  const b = parse(text);
  const slug = b?.slug;
  return typeof slug === "string" && slug.length <= 120 && SLUG_RE.test(slug) ? slug : null;
}
