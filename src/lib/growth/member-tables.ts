/**
 * Member growth tables (deploy/vps/member-growth.sql, applied by Dev): referral
 * codes, clicks and credits, project collaborators, small growth counters and
 * the campaign send log. D1 only: the live site reads D1, and the Supabase
 * recovery copy has no such tables.
 *
 * Until the file is applied every caller treats the feature as switched off:
 * the dashboard hides its cards, /r/<code> goes straight to sign-up, writes
 * are skipped. A failed check reads as "not yet", never as an error page.
 */
import { customerAppAuthority, type D1Binding } from "@/lib/d1/contracts";
import { vpsAppDatabase } from "@/lib/d1/http-binding";
import { isVpsLiveCustomerAuth } from "@/lib/d1/staging-config";

export const GROWTH_TABLES = [
  "referral_codes",
  "referral_clicks",
  "referrals",
  "project_collaborators",
  "member_growth_events",
  "email_campaign_sends",
] as const;

export const NOW = "strftime('%Y-%m-%dT%H:%M:%fZ','now')";

let readyCache: { at: number; ready: boolean } | null = null;

/** True once every table exists and the database is the native app authority. Cached for a minute. */
export async function growthTablesReady(db: D1Binding, now = Date.now()): Promise<boolean> {
  if (readyCache && now - readyCache.at < 60_000) return readyCache.ready;
  const row = await db
    .prepare(`SELECT count(*) AS n FROM sqlite_master WHERE type='table' AND name IN (${GROWTH_TABLES.map(() => "?").join(",")})
      AND ${customerAppAuthority}`)
    .bind(...GROWTH_TABLES)
    .first<{ n: number }>();
  const ready = Number(row?.n ?? 0) === GROWTH_TABLES.length;
  readyCache = { at: now, ready };
  return ready;
}

export function resetGrowthTablesReady() {
  readyCache = null;
}

/** The live server, with the tables in place. Never throws. */
export async function growthAvailable(): Promise<boolean> {
  if (!isVpsLiveCustomerAuth()) return false;
  try {
    return await growthTablesReady(vpsAppDatabase());
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------------ counters */

/** Event names the app writes. The table takes any [a-z0-9_] name; this list keeps the code honest. */
export const GROWTH_EVENTS = [
  "badge_claim", // a member copied a badge code (detail: light | dark | text | markdown | email)
  "badge_visit", // someone arrived on a member's profile from a badge link (detail: slug)
  "referral_share", // a member pressed a share button (detail: copy_link | copy_message | whatsapp | email | linkedin | native)
  "collaborator_invited", // a member tagged a business on a project (detail: existing | email)
  "collaborator_confirmed",
  "campaign_open", // the campaign email's image loaded (campaign set)
  "campaign_click", // a campaign button (campaign set, detail: the button)
] as const;
export type GrowthEvent = (typeof GROWTH_EVENTS)[number];

export function isGrowthEvent(v: unknown): v is GrowthEvent {
  return typeof v === "string" && (GROWTH_EVENTS as readonly string[]).includes(v);
}

export interface GrowthEventInput {
  kind: GrowthEvent;
  userId?: string | null;
  organizationId?: string | null;
  campaign?: string | null;
  detail?: string | null;
}

const clip = (v: string | null | undefined, n: number) => (v ? v.slice(0, n) : null);

/**
 * Write one counter row. Best effort: a missing table, an unknown user or org
 * (rows are written only when they exist) or a database hiccup is swallowed,
 * so counting can never break the page or the redirect that called it.
 */
export async function recordGrowthEvent(e: GrowthEventInput, db?: D1Binding): Promise<boolean> {
  try {
    const d = db ?? (isVpsLiveCustomerAuth() ? vpsAppDatabase() : null);
    if (!d || !(await growthTablesReady(d))) return false;
    await d
      .prepare(`INSERT INTO member_growth_events(kind,user_id,organization_id,campaign,detail)
        SELECT ?,(SELECT id FROM users_profile WHERE id=?),(SELECT id FROM organizations WHERE id=?),?,?
        WHERE ${customerAppAuthority}`)
      .bind(e.kind, e.userId ?? null, e.organizationId ?? null, clip(e.campaign, 40), clip(e.detail, 120))
      .run();
    return true;
  } catch {
    return false;
  }
}
