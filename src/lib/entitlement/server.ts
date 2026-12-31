import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createServiceClient } from "@/lib/supabase/service";
import { isServiceConfigured } from "@/lib/supabase/config";
import type { SessionContext } from "@/lib/access/access";
import { customerAppAuthority } from "@/lib/d1/contracts";
import { vpsAppDatabase } from "@/lib/d1/http-binding";
import { isVpsLiveCustomerAuth } from "@/lib/d1/staging-config";
import {
  isDuplicateTrialError,
  isMissingTableError,
  trialEndsAt,
  trialRefusal,
  trialState,
  type TrialRefusal,
  type TrialSource,
  type TrialState,
} from "./trial";

/**
 * Trial writes and the cron-side "who is Trade Pro" list. The per-visitor
 * check lives in computeTradeAccess (src/lib/access/access.ts); this file is
 * for things that run with the service role.
 */

export type StartTrialResult = { ok: true; trial: TrialState } | { ok: false; reason: Exclude<TrialRefusal, null> };

/**
 * Start the organization's one 14-day trial. Re-checks everything server
 * side (the session, the company type, not already paying, never had one);
 * the table's primary key stops a racing second click.
 */
export async function startOrgTrial(
  session: SessionContext | null,
  source: TrialSource,
  now: Date = new Date(),
  db: SupabaseClient | null = isServiceConfigured() ? createServiceClient() : null,
): Promise<StartTrialResult> {
  if (isVpsLiveCustomerAuth()) return startLiveTrial(session, source, now);
  const org = session?.organization ?? null;
  if (!db) return { ok: false, reason: "unavailable" };
  const existing = org ? await readTrialRow(db, org.id) : { row: null, missing: false };
  if (existing.missing) return { ok: false, reason: "unavailable" };
  const refusal = trialRefusal({
    signedIn: Boolean(session),
    organizationType: org?.organization_type,
    organizationStatus: org?.status,
    organizationProfileStatus: org?.profile_status,
    riskFlagged: org?.risk_flagged,
    paid: Boolean(session?.paid),
    existing: existing.row,
  });
  if (refusal) return { ok: false, reason: refusal };
  const startedAt = now.toISOString();
  const endsAt = trialEndsAt(now).toISOString();
  const { error } = await db.from("trade_trials").insert({
    organization_id: org!.id,
    started_by: session!.userId,
    started_at: startedAt,
    ends_at: endsAt,
    source,
  });
  if (error) {
    if (isDuplicateTrialError(error)) return { ok: false, reason: "used" };
    if (isMissingTableError(error)) return { ok: false, reason: "unavailable" };
    console.error("[trial] start failed", error.message);
    return { ok: false, reason: "unavailable" };
  }
  return { ok: true, trial: trialState({ startedAt, endsAt }, now) };
}

/**
 * The same start on the live server (D1). The session already carries the
 * company and any trial it had, so that answers first. The one insert then
 * re-checks all of it in the database: a page left open while the company was
 * suspended, flagged or paid up can't start a trial.
 */
async function startLiveTrial(session: SessionContext | null, source: TrialSource, now: Date): Promise<StartTrialResult> {
  const org = session?.organization ?? null;
  const had = session?.trial;
  const refusal = trialRefusal({
    signedIn: Boolean(session),
    organizationType: org?.organization_type,
    organizationStatus: org?.status,
    organizationProfileStatus: org?.profile_status,
    riskFlagged: org?.risk_flagged,
    paid: Boolean(session?.paid),
    existing: had && had.status !== "none" ? { startedAt: had.startedAt ?? "", endsAt: had.endsAt ?? "" } : null,
  });
  if (refusal || !session || !org) return { ok: false, reason: refusal ?? "unavailable" };
  const startedAt = now.toISOString();
  const endsAt = trialEndsAt(now).toISOString();
  try {
    const db = vpsAppDatabase();
    const { success, meta } = await db.prepare(`INSERT INTO trade_trials(organization_id,started_by,started_at,ends_at,source)
      SELECT o.id,u.id,?,?,? FROM organizations o
      JOIN organization_members m ON m.organization_id=o.id JOIN users_profile u ON u.id=m.user_id
      WHERE o.id=? AND u.id=? AND u.status='active' AND o.organization_type='trade_company' AND o.status='active'
        AND o.profile_status NOT IN ('rejected','suspended') AND o.risk_flagged=0 AND o.is_demo=0 AND o.merged_into IS NULL
        AND NOT EXISTS(SELECT 1 FROM subscriptions s WHERE s.organization_id=o.id
          AND s.status IN ('active','comped','past_due','unpaid') AND s.tier IN ('pro','featured'))
        AND ${customerAppAuthority}
      ON CONFLICT(organization_id) DO NOTHING`).bind(startedAt, endsAt, source, org.id, session.userId).run();
    if (success && meta.changes === 1) return { ok: true, trial: trialState({ startedAt, endsAt }, now) };
    // Nothing written: the other half of a double click got there first, their plan's last payment
    // failed, or the company no longer qualifies.
    const row = await db.prepare(`SELECT EXISTS(SELECT 1 FROM trade_trials WHERE organization_id=?) AS used,
      EXISTS(SELECT 1 FROM subscriptions WHERE organization_id=? AND status IN ('past_due','unpaid')) AS unpaid`)
      .bind(org.id, org.id).first<{ used: number; unpaid: number }>();
    return { ok: false, reason: row?.used ? "used" : row?.unpaid ? "unpaid" : "unavailable" };
  } catch (err) {
    console.error("[trial] start failed", err instanceof Error ? err.message : err);
    return { ok: false, reason: "unavailable" };
  }
}

async function readTrialRow(
  db: SupabaseClient,
  organizationId: string,
): Promise<{ row: { startedAt: string; endsAt: string } | null; missing: boolean }> {
  const { data, error } = await db
    .from("trade_trials")
    .select("started_at,ends_at")
    .eq("organization_id", organizationId)
    .maybeSingle<{ started_at: string; ends_at: string }>();
  if (error) return { row: null, missing: isMissingTableError(error) };
  return { row: data ? { startedAt: data.started_at, endsAt: data.ends_at } : null, missing: false };
}

/**
 * Organization ids on an active trial right now (service role). Empty when
 * the table doesn't exist yet. For crons that build "Trade Pro members"
 * lists from subscriptions: add these so a trial gets what Pro gets.
 */
let trialsProbe: { at: number; open: boolean } | null = null;

/**
 * Can a visitor start a trial at all right now? False when there is no
 * service-role database or the trade_trials table isn't there yet (the same
 * conditions startOrgTrial reports as "unavailable"). Probed at most once a
 * minute per server instance; a transient read error does not close trials
 * (the action still lands on ?trial=unavailable if the insert fails).
 * Public pages use this to decide whether "Start free trial" is the main button.
 */
export async function trialsOpen(
  db: SupabaseClient | null = isServiceConfigured() ? createServiceClient() : null,
  now: number = Date.now(),
): Promise<boolean> {
  // The live server's table is part of its schema: every sign-in check already joins it.
  if (isVpsLiveCustomerAuth()) return true;
  if (!db) return false;
  if (trialsProbe && now - trialsProbe.at < 60_000) return trialsProbe.open;
  let open = true;
  try {
    const { error } = await db.from("trade_trials").select("organization_id", { count: "exact", head: true }).limit(1);
    if (error && isMissingTableError(error)) open = false;
  } catch {
    // Network trouble: keep the button; the action reports what happened.
  }
  trialsProbe = { at: now, open };
  return open;
}

export async function activeTrialOrgIds(db: SupabaseClient, now: Date = new Date()): Promise<Set<string>> {
  const { data, error } = await db.from("trade_trials").select("organization_id").gt("ends_at", now.toISOString()).limit(5000);
  if (error || !data) return new Set();
  return new Set((data as { organization_id: string }[]).map((r) => r.organization_id));
}
