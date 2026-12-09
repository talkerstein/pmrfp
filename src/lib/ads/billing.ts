/**
 * Holds, checkout and paid service periods.
 *
 *   approve first  → a campaign must be approved before it can be held or paid
 *   hold           → a 35-minute transactional hold on the inventory key
 *                    (the unique index makes a second hold impossible)
 *   checkout       → Stripe Checkout (test mode builds the amount on the
 *                    server; live mode needs explicit Price IDs) or the local
 *                    test adapter, which is labelled TEST everywhere
 *   fulfilment     → every provider event is applied once (event id), state
 *                    is re-checked, and a payment that arrives after the slot
 *                    went to someone else becomes an exception, never a
 *                    second owner
 */
import type { D1Binding, D1Statement } from "@/lib/d1/contracts";
import type { LegacyOwner } from "./inventory";
import { type AdPlan, type AdsEnvironment, HOLD_MINUTES, planPrice, RENEWAL_GRACE_DAYS } from "./config";
import { AdsError, all, audit, commit, first, insert, invalidateDelivery, newId, nowIso, W } from "./store";
import type { PaymentEvent } from "./stripe-events";

const DAY = 86_400_000;
const ACTIVE = "('held','reserved','release_scheduled')";

interface CampaignRow {
  id: string;
  advertiser_id: string;
  inventory_key: string;
  country: string;
  region_code: string;
  trade: string;
  scope: string;
  plan: AdPlan;
  config_status: string;
  approved_creative_version_id: string | null;
}

/** Releases expired checkout holds on one key (or all keys) so availability never waits for the sweeper. */
export function releaseExpiredHoldsStatements(db: D1Binding, nowIsoStr: string, key?: string): D1Statement[] {
  const filter = key ? "AND inventory_key = ?" : "";
  const params = key ? [nowIsoStr, nowIsoStr, key] : [nowIsoStr, nowIsoStr];
  return [
    db.prepare(`UPDATE ad_billing_periods SET status = 'ended', updated_at = ? WHERE status = 'awaiting_payment' AND ${W}
      AND reservation_id IN (SELECT id FROM ad_reservations WHERE status = 'held' AND hold_expires_at < ? ${filter})`).bind(...params),
    db.prepare(`UPDATE ad_reservations SET status = 'released', release_reason = 'hold_expired', updated_at = ? WHERE status = 'held' AND hold_expires_at < ? ${filter} AND ${W}`).bind(...params),
  ];
}

export type Availability = { state: "available" } | { state: "held" | "taken"; mine: boolean } | { state: "legacy"; sponsor: string };

export async function availability(db: D1Binding, key: string, legacy: ReadonlyMap<string, LegacyOwner>, advertiserId: string | null, now = new Date()): Promise<Availability> {
  const owner = legacy.get(key);
  if (owner) return { state: "legacy", sponsor: owner.sponsorName };
  const row = await first<{ status: string; advertiser_id: string; hold_expires_at: string | null }>(db, `SELECT status, advertiser_id, hold_expires_at FROM ad_reservations WHERE inventory_key = ? AND status IN ${ACTIVE}`, key);
  if (!row || (row.status === "held" && row.hold_expires_at && Date.parse(row.hold_expires_at) < now.getTime())) return { state: "available" };
  return { state: row.status === "held" ? "held" : "taken", mine: row.advertiser_id === advertiserId };
}

export interface Hold {
  reservationId: string;
  billingPeriodId: string;
  holdExpiresAt: string;
  reused: boolean;
}

export async function startHold(db: D1Binding, a: { advertiserId: string; campaignId: string; actorId: string; legacy: ReadonlyMap<string, LegacyOwner>; environment: AdsEnvironment; provider: "stripe" | "test_adapter"; now?: Date }): Promise<Hold> {
  const now = a.now ?? new Date();
  const at = nowIso(now);
  const c = await first<CampaignRow>(db, "SELECT * FROM ad_campaigns WHERE id = ? AND advertiser_id = ?", a.campaignId, a.advertiserId);
  if (!c) throw new AdsError("not_found");
  if (!c.approved_creative_version_id || c.config_status === "archived") throw new AdsError("not_approved", "PMRFP must approve the ad before it can be reserved or paid.");
  if (a.legacy.has(c.inventory_key)) throw new AdsError("legacy_owner", "An existing sponsor already holds this slot.");

  await db.batch(releaseExpiredHoldsStatements(db, at, c.inventory_key));

  const mine = await first<{ id: string; status: string; hold_expires_at: string | null }>(db, `SELECT id, status, hold_expires_at FROM ad_reservations WHERE campaign_id = ? AND status IN ${ACTIVE}`, c.id);
  if (mine && mine.status !== "held") throw new AdsError("already_active", "This campaign already owns its slot.");
  if (mine) {
    const bp = await first<{ id: string }>(db, "SELECT id FROM ad_billing_periods WHERE reservation_id = ? AND status = 'awaiting_payment' ORDER BY created_at DESC", mine.id);
    if (bp && mine.hold_expires_at) return { reservationId: mine.id, billingPeriodId: bp.id, holdExpiresAt: mine.hold_expires_at, reused: true };
  }

  const reservationId = newId();
  const billingPeriodId = newId();
  const holdExpiresAt = nowIso(new Date(now.getTime() + HOLD_MINUTES * 60_000));
  const price = planPrice(c.plan);
  let results;
  try {
    results = await db.batch([
      db.prepare(`INSERT INTO ad_reservations (id, inventory_key, country, region_code, trade, scope, advertiser_id, campaign_id, status, hold_expires_at, paid_through, release_at, release_reason, created_at, updated_at)
        SELECT ?, ?, ?, ?, ?, ?, ?, ?, 'held', ?, NULL, NULL, NULL, ?, ? WHERE ${W} AND NOT EXISTS (SELECT 1 FROM ad_reservations WHERE inventory_key = ? AND status IN ${ACTIVE})`)
        .bind(reservationId, c.inventory_key, c.country, c.region_code, c.trade, c.scope, c.advertiser_id, c.id, holdExpiresAt, at, at, c.inventory_key),
      db.prepare(`INSERT INTO ad_billing_periods (id, campaign_id, advertiser_id, reservation_id, provider, environment, plan, renewal, amount_minor, currency, status, created_at, updated_at)
        SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'awaiting_payment', ?, ? WHERE ${W} AND EXISTS (SELECT 1 FROM ad_reservations WHERE id = ?)`)
        .bind(billingPeriodId, c.id, c.advertiser_id, reservationId, a.provider, a.environment, c.plan, price.renewal, price.amountMinor, price.currency, at, at, reservationId),
      audit(db, { actorType: "advertiser", actorId: a.actorId, action: "hold_started", subjectType: "campaign", subjectId: c.id, details: { key: c.inventory_key, holdExpiresAt } }),
    ]);
  } catch (error) {
    if (/UNIQUE|constraint/i.test((error as Error).message)) throw new AdsError("taken", "Someone else is reserving this slot right now.");
    throw error;
  }
  if (!results[0]?.meta?.changes) throw new AdsError("taken", "This slot is held or owned by another supplier.");
  return { reservationId, billingPeriodId, holdExpiresAt, reused: false };
}

export async function attachCheckout(db: D1Binding, billingPeriodId: string, checkoutRef: string) {
  await commit(db, [db.prepare(`UPDATE ad_billing_periods SET checkout_ref = ?, updated_at = ? WHERE id = ? AND status = 'awaiting_payment' AND ${W}`).bind(checkoutRef, nowIso(), billingPeriodId)]);
}

interface PeriodRow {
  id: string;
  campaign_id: string;
  advertiser_id: string;
  reservation_id: string | null;
  provider: string;
  environment: string;
  checkout_ref: string | null;
  subscription_ref: string | null;
  invoice_ref: string | null;
  plan: AdPlan;
  renewal: string;
  amount_minor: number;
  currency: string;
  status: string;
  service_end: string | null;
  cancel_at_period_end: number;
  last_provider_event_at: number | null;
}

interface ReservationRow {
  id: string;
  inventory_key: string;
  country: string;
  region_code: string;
  trade: string;
  scope: string;
  advertiser_id: string;
  campaign_id: string;
  status: string;
  paid_through: string | null;
  release_reason: string | null;
}

export type ApplyResult = "applied" | "duplicate" | "already_applied" | "stale" | "unmatched" | "ignored" | "late_payment_conflict" | "amount_mismatch";

const seen = (db: D1Binding, ev: PaymentEvent, result: string) =>
  db.prepare(`INSERT INTO ad_webhook_events (provider, event_id, type, received_at, result) SELECT ?, ?, ?, ?, ? WHERE ${W}`).bind(ev.provider, ev.eventId, ev.type, nowIso(), result);

/** Owns the key again after a hold was released, but only when nobody else owns it now. */
function reacquire(db: D1Binding, r: ReservationRow, newResId: string, paidThrough: string, at: string): D1Statement {
  return db.prepare(`INSERT INTO ad_reservations (id, inventory_key, country, region_code, trade, scope, advertiser_id, campaign_id, status, hold_expires_at, paid_through, release_at, release_reason, created_at, updated_at)
    SELECT ?, ?, ?, ?, ?, ?, ?, ?, 'reserved', NULL, ?, NULL, NULL, ?, ? WHERE ${W} AND NOT EXISTS (SELECT 1 FROM ad_reservations WHERE inventory_key = ? AND status IN ${ACTIVE})`)
    .bind(newResId, r.inventory_key, r.country, r.region_code, r.trade, r.scope, r.advertiser_id, r.campaign_id, paidThrough, at, at, r.inventory_key);
}

async function periodFor(db: D1Binding, ev: PaymentEvent): Promise<PeriodRow | null> {
  switch (ev.type) {
    case "checkout_completed":
      return (ev.billingPeriodId ? await first<PeriodRow>(db, "SELECT * FROM ad_billing_periods WHERE id = ?", ev.billingPeriodId) : null)
        ?? first<PeriodRow>(db, "SELECT * FROM ad_billing_periods WHERE checkout_ref = ?", ev.checkoutRef);
    case "checkout_expired":
      return first<PeriodRow>(db, "SELECT * FROM ad_billing_periods WHERE checkout_ref = ?", ev.checkoutRef);
    case "invoice_paid":
    case "invoice_failed":
    case "subscription_updated":
    case "subscription_deleted":
      return first<PeriodRow>(db, "SELECT * FROM ad_billing_periods WHERE subscription_ref = ? ORDER BY created_at DESC", ev.subscriptionRef);
    case "refunded":
    case "disputed":
      return ev.paymentRef ? first<PeriodRow>(db, "SELECT * FROM ad_billing_periods WHERE invoice_ref = ? OR checkout_ref = ?", ev.paymentRef, ev.paymentRef) : null;
  }
}

async function activeReservation(db: D1Binding, campaignId: string) {
  return first<ReservationRow>(db, `SELECT * FROM ad_reservations WHERE campaign_id = ? AND status IN ${ACTIVE} ORDER BY created_at DESC`, campaignId);
}

/**
 * Applies one provider event exactly once. The event id is written in the
 * same atomic batch as its effects, so a crash mid-way leaves nothing
 * half-applied and the provider's retry runs it again.
 */
export async function applyPaymentEvent(db: D1Binding, ev: PaymentEvent, now = new Date()): Promise<ApplyResult> {
  if (await first(db, "SELECT 1 AS x FROM ad_webhook_events WHERE provider = ? AND event_id = ?", ev.provider, ev.eventId)) return "duplicate";
  const at = nowIso(now);
  const p = await periodFor(db, ev);
  const finish = async (result: ApplyResult, statements: D1Statement[] = []) => {
    try {
      await commit(db, [seen(db, ev, result), ...statements]);
    } catch (error) {
      if (/UNIQUE|constraint/i.test((error as Error).message)) return "duplicate" as const;
      throw error;
    }
    invalidateDelivery();
    return result;
  };
  if (!p) return finish("unmatched");
  const stale = p.last_provider_event_at !== null && ev.created < p.last_provider_event_at;
  const touch = (extra = "") => `last_provider_event_at = MAX(COALESCE(last_provider_event_at, 0), ${Number(ev.created)}), updated_at = '${at}'${extra}`;

  switch (ev.type) {
    case "checkout_completed": {
      if (!ev.paid) return finish("ignored");
      if (p.status === "paid" || p.status === "refunded" || p.status === "disputed") return finish("already_applied");
      if (ev.amountMinor !== null && (ev.amountMinor !== p.amount_minor || (ev.currency ?? "").toUpperCase() !== p.currency)) {
        return finish("amount_mismatch", [db.prepare(`UPDATE ad_billing_periods SET exception = 'amount_mismatch', ${touch()} WHERE id = ? AND ${W}`).bind(p.id)]);
      }
      const r = p.reservation_id ? await first<ReservationRow>(db, "SELECT * FROM ad_reservations WHERE id = ?", p.reservation_id) : null;
      if (!r) return finish("unmatched");
      const days = planPrice(p.plan).days;
      const paidThrough = nowIso(new Date(ev.periodEnd ? ev.periodEnd * 1000 : now.getTime() + days * DAY));
      const periodUpdate = (reservationId: string, exception: string | null, status: string) =>
        db.prepare(`UPDATE ad_billing_periods SET status = ?, reservation_id = ?, checkout_ref = COALESCE(checkout_ref, ?), subscription_ref = COALESCE(?, subscription_ref),
            invoice_ref = COALESCE(invoice_ref, ?), service_start = ?, service_end = ?, exception = ?, ${touch()} WHERE id = ? AND status IN ('awaiting_payment','ended') AND ${W}`)
          .bind(status, reservationId, ev.checkoutRef, ev.subscriptionRef, ev.paymentRef, at, paidThrough, exception, p.id);
      const done = audit(db, { actorType: "provider", actorId: ev.provider, action: "payment_received", subjectType: "campaign", subjectId: p.campaign_id, details: { period: p.id, environment: p.environment } });

      if (r.status === "held") {
        return finish("applied", [
          db.prepare(`UPDATE ad_reservations SET status = 'reserved', hold_expires_at = NULL, paid_through = ?, updated_at = ? WHERE id = ? AND status = 'held' AND ${W}`).bind(paidThrough, at, r.id),
          periodUpdate(r.id, null, "paid"),
          done,
        ]);
      }
      if (r.status === "released") {
        // A retry after an interrupted earlier attempt: this campaign already owns the key again.
        const own = await activeReservation(db, p.campaign_id);
        if (own) return finish("applied", [periodUpdate(own.id, null, "paid"), done]);
        // Paid after the hold lapsed: take the key back only if it is still free.
        const fresh = newId();
        try {
          const res = await db.batch([reacquire(db, r, fresh, paidThrough, at)]);
          if (res[0]?.meta?.changes) return finish("applied", [periodUpdate(fresh, null, "paid"), done]);
        } catch (error) {
          if (!/UNIQUE|constraint/i.test((error as Error).message)) throw error;
        }
        return finish("late_payment_conflict", [
          periodUpdate(r.id, "late_payment_conflict", "paid"),
          audit(db, { actorType: "provider", actorId: ev.provider, action: "late_payment_conflict", subjectType: "campaign", subjectId: p.campaign_id, reason: "Paid after the hold expired and another supplier now owns the slot; refund or move.", details: { period: p.id } }),
        ]);
      }
      return finish("already_applied");
    }
    case "checkout_expired": {
      if (p.status !== "awaiting_payment") return finish("ignored");
      return finish("applied", [
        db.prepare(`UPDATE ad_billing_periods SET status = 'ended', ${touch()} WHERE id = ? AND status = 'awaiting_payment' AND ${W}`).bind(p.id),
        db.prepare(`UPDATE ad_reservations SET status = 'released', release_reason = 'checkout_expired', updated_at = ? WHERE id = ? AND status = 'held' AND ${W}`).bind(at, p.reservation_id),
      ]);
    }
    case "invoice_paid": {
      if (await first(db, "SELECT 1 AS x FROM ad_billing_periods WHERE invoice_ref = ?", ev.invoiceRef)) return finish("already_applied");
      if (ev.billingReason === "subscription_create" && p.status === "awaiting_payment") return finish("ignored"); // the checkout event fulfils the first period
      if (ev.billingReason === "subscription_create") {
        return finish("applied", [db.prepare(`UPDATE ad_billing_periods SET invoice_ref = COALESCE(invoice_ref, ?), ${touch()} WHERE id = ? AND ${W}`).bind(ev.invoiceRef, p.id)]);
      }
      const r = await activeReservation(db, p.campaign_id);
      const end = nowIso(new Date(ev.periodEnd ? ev.periodEnd * 1000 : now.getTime() + 30 * DAY));
      const start = nowIso(new Date(ev.periodStart ? ev.periodStart * 1000 : now.getTime()));
      const newPeriod = (reservationId: string | null, exception: string | null) => insert(db, "ad_billing_periods", {
        id: newId(), campaign_id: p.campaign_id, advertiser_id: p.advertiser_id, reservation_id: reservationId, provider: p.provider, environment: p.environment,
        checkout_ref: null, subscription_ref: ev.subscriptionRef, invoice_ref: ev.invoiceRef, plan: p.plan, renewal: p.renewal, amount_minor: ev.amountMinor,
        currency: ev.currency, status: "paid", service_start: start, service_end: end, cancel_at_period_end: 0, exception, last_provider_event_at: ev.created, created_at: at, updated_at: at,
      });
      const settle = db.prepare(`UPDATE ad_billing_periods SET status = 'paid', ${touch()} WHERE subscription_ref = ? AND status = 'past_due' AND ${W}`).bind(ev.subscriptionRef);
      if (r) {
        return finish("applied", [
          newPeriod(r.id, null),
          db.prepare(`UPDATE ad_reservations SET status = CASE WHEN release_reason = 'cancel_at_period_end' THEN status ELSE 'reserved' END,
              release_at = CASE WHEN release_reason = 'cancel_at_period_end' THEN release_at ELSE NULL END,
              release_reason = CASE WHEN release_reason = 'cancel_at_period_end' THEN release_reason ELSE NULL END,
              paid_through = MAX(COALESCE(paid_through, ''), ?), updated_at = ? WHERE id = ? AND ${W}`).bind(end, at, r.id),
          settle,
        ]);
      }
      const last = await first<ReservationRow>(db, "SELECT * FROM ad_reservations WHERE campaign_id = ? ORDER BY created_at DESC", p.campaign_id);
      if (last) {
        const fresh = newId();
        try {
          const res = await db.batch([reacquire(db, last, fresh, end, at)]);
          if (res[0]?.meta?.changes) return finish("applied", [newPeriod(fresh, null), settle]);
        } catch (error) {
          if (!/UNIQUE|constraint/i.test((error as Error).message)) throw error;
        }
      }
      return finish("late_payment_conflict", [newPeriod(null, "late_payment_conflict"), settle]);
    }
    case "invoice_failed": {
      const r = await activeReservation(db, p.campaign_id);
      const releaseAt = nowIso(new Date(Math.max(r?.paid_through ? Date.parse(r.paid_through) : 0, now.getTime()) + RENEWAL_GRACE_DAYS * DAY));
      return finish("applied", [
        db.prepare(`UPDATE ad_billing_periods SET status = 'past_due', ${touch()} WHERE id = ? AND status = 'paid' AND ${W}`).bind(p.id),
        ...(r ? [db.prepare(`UPDATE ad_reservations SET status = 'release_scheduled', release_at = ?, release_reason = 'renewal_failed', updated_at = ? WHERE id = ? AND status = 'reserved' AND ${W}`).bind(releaseAt, at, r.id)] : []),
        audit(db, { actorType: "provider", actorId: "stripe", action: "renewal_failed", subjectType: "campaign", subjectId: p.campaign_id, details: { releaseAt } }),
      ]);
    }
    case "subscription_updated": {
      if (stale) return finish("stale");
      const r = await activeReservation(db, p.campaign_id);
      const statements: D1Statement[] = [db.prepare(`UPDATE ad_billing_periods SET cancel_at_period_end = ?, ${touch()} WHERE id = ? AND ${W}`).bind(ev.cancelAtPeriodEnd ? 1 : 0, p.id)];
      if (r && ev.cancelAtPeriodEnd) {
        const releaseAt = nowIso(new Date(ev.currentPeriodEnd ? ev.currentPeriodEnd * 1000 : Date.parse(r.paid_through ?? at)));
        statements.push(db.prepare(`UPDATE ad_reservations SET status = 'release_scheduled', release_at = ?, release_reason = 'cancel_at_period_end', updated_at = ? WHERE id = ? AND status IN ('reserved','release_scheduled') AND ${W}`).bind(releaseAt, at, r.id));
      } else if (r && r.release_reason === "cancel_at_period_end") {
        statements.push(db.prepare(`UPDATE ad_reservations SET status = 'reserved', release_at = NULL, release_reason = NULL, updated_at = ? WHERE id = ? AND status = 'release_scheduled' AND ${W}`).bind(at, r.id));
      }
      return finish("applied", statements);
    }
    case "subscription_deleted": {
      const r = await activeReservation(db, p.campaign_id);
      const until = r?.paid_through && Date.parse(r.paid_through) > now.getTime() ? r.paid_through : at;
      return finish("applied", [
        db.prepare(`UPDATE ad_billing_periods SET cancel_at_period_end = 1, ${touch()} WHERE subscription_ref = ? AND ${W}`).bind(ev.subscriptionRef),
        ...(r ? [db.prepare(`UPDATE ad_reservations SET status = 'release_scheduled', release_at = ?, release_reason = 'subscription_ended', updated_at = ? WHERE id = ? AND ${W}`).bind(until, at, r.id)] : []),
      ]);
    }
    case "refunded":
    case "disputed": {
      const to = ev.type;
      const r = await activeReservation(db, p.campaign_id);
      return finish("applied", [
        db.prepare(`UPDATE ad_billing_periods SET status = ?, ${touch()} WHERE id = ? AND ${W}`).bind(to, p.id),
        // A refund ends the service now. A dispute keeps the key while PMRFP responds; delivery continues until decided.
        ...(r && to === "refunded" ? [db.prepare(`UPDATE ad_reservations SET status = 'released', release_reason = 'refunded', updated_at = ? WHERE id = ? AND ${W}`).bind(at, r.id)] : []),
        audit(db, { actorType: "provider", actorId: "stripe", action: to, subjectType: "campaign", subjectId: p.campaign_id }),
      ]);
    }
  }
}

/** Sweeper: expired holds, ended non-renewing periods, scheduled releases, missing renewals. */
export async function sweepReservations(db: D1Binding, now = new Date()) {
  const at = nowIso(now);
  const missing = nowIso(new Date(now.getTime() - 2 * DAY));
  const graceEnd = nowIso(new Date(now.getTime() + RENEWAL_GRACE_DAYS * DAY));
  const res = await db.batch([
    ...releaseExpiredHoldsStatements(db, at),
    db.prepare(`UPDATE ad_reservations SET status = 'released', release_reason = 'period_ended', updated_at = ? WHERE status = 'reserved' AND paid_through < ? AND ${W}
      AND campaign_id IN (SELECT campaign_id FROM ad_billing_periods WHERE renewal = 'non_renewing')`).bind(at, at),
    db.prepare(`UPDATE ad_reservations SET status = 'release_scheduled', release_at = ?, release_reason = 'renewal_missing', updated_at = ? WHERE status = 'reserved' AND paid_through < ? AND ${W}
      AND campaign_id IN (SELECT campaign_id FROM ad_billing_periods WHERE renewal = 'recurring')`).bind(graceEnd, at, missing),
    db.prepare(`UPDATE ad_reservations SET status = 'released', updated_at = ? WHERE status = 'release_scheduled' AND release_at < ? AND ${W}`).bind(at, at),
  ]);
  invalidateDelivery();
  return { expiredHolds: res[1]?.meta?.changes ?? 0, ended: res[2]?.meta?.changes ?? 0, renewalMissing: res[3]?.meta?.changes ?? 0, released: res[4]?.meta?.changes ?? 0 };
}

export async function billingPeriods(db: D1Binding, advertiserId: string, campaignId?: string) {
  return all(db, `SELECT id, campaign_id, provider, environment, plan, renewal, amount_minor, currency, status, service_start, service_end, cancel_at_period_end, exception, checkout_ref, subscription_ref, created_at
    FROM ad_billing_periods WHERE advertiser_id = ? ${campaignId ? "AND campaign_id = ?" : ""} ORDER BY created_at DESC`, ...(campaignId ? [advertiserId, campaignId] : [advertiserId]));
}
