/**
 * Server-side checks for view events and clicks. The browser only ever sends
 * a signed decision token and an event kind; campaign, advertiser, placement
 * and destination all come from the token and the database.
 *
 * Invalid traffic is recorded with valid=0 and a reason (never silently
 * dropped, never counted). Each (decision, kind) counts once.
 */
import type { D1Binding } from "@/lib/d1/contracts";
import { isNonHumanAgent } from "@/lib/bot-guard";
import type { AdsEnvironment } from "./config";
import { checkDestination, parseLinkTags, trackedUrl } from "./destination";
import { type EventKind, first, newId, recordEvent } from "./store";
import { type DecisionClaims, verifyDecision } from "./token";

export const VIEW_KINDS = ["rendered", "measurable", "viewable", "hidden"] as const;
export type ViewKind = (typeof VIEW_KINDS)[number];
/** Clicks faster than this after the page was served are treated as automation. */
export const MIN_CLICK_MS = 300;

/**
 * On top of the site-wide bot list (which lets search crawlers in), ads also
 * filter every crawler, link previewer, headless browser and uptime check.
 * ("Cubot" phones do not match: "bot" must stand alone or be followed by "/".)
 */
const AD_INVALID_AGENT = /\bbot\b|bot\/|googlebot|bingbot|applebot|duckduckbot|yandex|baiduspider|slurp|crawler|spider|facebookexternalhit|embedly|whatsapp|telegrambot|slackbot|discordbot|headlesschrome|phantomjs|lighthouse|pingdom|uptimerobot|statuscake/i;

export interface RequestFacts {
  userAgent: string | null;
  /** Origin header of the POST (view events). */
  origin?: string | null;
  expectedOrigin?: string;
  /** Sec-Purpose / Purpose header: browser prefetch/prerender. */
  purpose?: string | null;
}

function filterReason(claims: DecisionClaims, expired: boolean, req: RequestFacts, now: number, kind: EventKind): string | null {
  if (expired) return "expired";
  if (isNonHumanAgent(req.userAgent) || AD_INVALID_AGENT.test(req.userAgent ?? "")) return "non_human_agent";
  if (req.expectedOrigin !== undefined && req.origin !== req.expectedOrigin) return "cross_origin";
  if (kind === "click_valid" && now - claims.i < MIN_CLICK_MS) return "too_fast";
  return null;
}

export type ViewOutcome = { status: 204 | 400; counted: boolean; reason?: string };

export async function acceptViewEvent(db: D1Binding, body: unknown, req: RequestFacts, opts: { secret: string; env: AdsEnvironment; now?: number }): Promise<ViewOutcome> {
  const now = opts.now ?? Date.now();
  const b = (body ?? {}) as Record<string, unknown>;
  const kind = b.k;
  if (typeof b.t !== "string" || typeof kind !== "string" || !(VIEW_KINDS as readonly string[]).includes(kind)) return { status: 400, counted: false, reason: "bad_request" };
  const v = verifyDecision(b.t, opts.secret, opts.env, now);
  if (!v.ok) return { status: 400, counted: false, reason: v.reason };
  if (v.claims.pv) return { status: 204, counted: false, reason: "preview" };
  const reason = filterReason(v.claims, v.expired, req, now, kind as EventKind);
  const clientTime = typeof b.ct === "string" && b.ct.length <= 40 ? b.ct : null;
  const fresh = await recordEvent(db, {
    decisionId: v.claims.d, kind: kind as EventKind, idempotencyKey: `${v.claims.d}:${kind}`, campaignId: v.claims.c, creativeVersionId: v.claims.v,
    advertiserId: v.claims.a, placement: v.claims.p, regionCode: v.claims.r, valid: !reason, filterReason: reason, environment: opts.env, clientTime,
  });
  return { status: 204, counted: fresh && !reason, reason: reason ?? (fresh ? undefined : "duplicate") };
}

export type ClickOutcome = { location: string; counted: boolean; reason?: string };

/**
 * A click on either ad action. Always answers with a redirect (a person
 * clicking must land somewhere useful); counts it only when it is valid.
 * `to` is a fixed word; the site destination comes from the approved
 * creative in the database and is re-checked against the advertiser's
 * approved domain, so a tampered token cannot redirect anywhere else.
 */
export async function acceptClick(db: D1Binding | null, token: string, to: string, lang: string, req: RequestFacts, opts: { secret: string; env: AdsEnvironment; origin: string; now?: number }): Promise<ClickOutcome> {
  const now = opts.now ?? Date.now();
  const home = new URL("/", opts.origin).toString();
  const v = verifyDecision(token, opts.secret, opts.env, now);
  if (!v.ok) return { location: home, counted: false, reason: v.reason };
  const safeLang = lang === "fr" || lang === "es" ? lang : "en";
  const inquiry = new URL(`/${safeLang === "en" ? "" : `${safeLang}/`}ads/request/${token}`, opts.origin).toString();
  if (!db) return { location: to === "inquiry" ? inquiry : home, counted: false, reason: "unavailable" };

  const row = await first<{ destination_url: string; tracking_mode: string; link_tags: string; trade: string; approved_domain: string | null; emergency_disabled: number; status: string }>(
    db,
    `SELECT v.destination_url, v.tracking_mode, v.link_tags, c.trade, a.approved_domain, c.emergency_disabled, a.status
     FROM ad_creative_versions v JOIN ad_campaigns c ON c.id = v.campaign_id JOIN ad_advertisers a ON a.id = c.advertiser_id
     WHERE v.id = ? AND c.id = ? AND a.id = ?`,
    v.claims.v, v.claims.c, v.claims.a,
  );
  if (!row || Number(row.emergency_disabled) === 1 || row.status !== "active") return { location: home, counted: false, reason: "not_available" };

  let location = inquiry;
  if (to !== "inquiry") {
    if (checkDestination(row.destination_url, row.approved_domain).length) return { location: home, counted: false, reason: "destination_rejected" };
    location = trackedUrl(row.destination_url, {
      campaignId: v.claims.c, placement: v.claims.p, medium: "display", mode: row.tracking_mode === "own" ? "own" : "pmrfp", tags: parseLinkTags(row.link_tags),
      macros: { region: v.claims.r, trade: row.trade, lang: safeLang, click_id: v.claims.d },
    });
  }
  if (v.claims.pv) return { location, counted: false, reason: "preview" };
  if (/prefetch|prerender/i.test(req.purpose ?? "")) return { location, counted: false, reason: "prefetch" };

  const base = { decisionId: v.claims.d, campaignId: v.claims.c, creativeVersionId: v.claims.v, advertiserId: v.claims.a, placement: v.claims.p, regionCode: v.claims.r, environment: opts.env, clientTime: null };
  const reason = filterReason(v.claims, v.expired, req, now, "click_valid");
  // Every click is kept as a candidate; at most one per decision counts as valid.
  await recordEvent(db, { ...base, kind: "click_candidate", idempotencyKey: `${v.claims.d}:click_candidate:${newId()}`, valid: !reason, filterReason: reason });
  const counted = reason ? false : await recordEvent(db, { ...base, kind: "click_valid", idempotencyKey: `${v.claims.d}:click_valid`, valid: true, filterReason: null });
  return { location, counted, reason: reason ?? (counted ? undefined : "duplicate") };
}
