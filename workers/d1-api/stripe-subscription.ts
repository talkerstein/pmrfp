import { D1ApiError, readD1Json, UUID, type D1Binding } from "../../src/lib/d1/contracts";
import { FEATURED_DAYS } from "../../src/lib/marketplace/feature";
import { d1LegacySeoPrice, d1SubscriptionPlan, type D1BillingPrices } from "../../src/lib/stripe/d1-prices";
import { verifyGateway } from "./auth";

interface BillingEnv extends D1BillingPrices {
  APP_DB: D1Binding;
  STRIPE_BILLING_GATEWAY_SECRET?: string;
}

const stripeId = (prefix: string, value: unknown): value is string =>
  typeof value === "string" && new RegExp("^" + prefix + "_[A-Za-z0-9]{1,100}$").test(value);

/** Record signed expiry deliveries without granting an entitlement. */
export async function recordExpiredCheckout(request: Request, env: BillingEnv) {
  await verifyGateway(request.headers.get("x-pmrfp-stripe-gateway"), env.STRIPE_BILLING_GATEWAY_SECRET);
  if (request.method !== "POST") throw new D1ApiError(405, "method_not_allowed");
  const input = await readD1Json(request, 256) as { eventId?: unknown } | null;
  if (!stripeId("evt", input?.eventId)) throw new D1ApiError(400, "invalid_checkout");
  const db = env.APP_DB;
  const [gate, receipt] = await db.batch([
    db.prepare(`SELECT CASE WHEN EXISTS (SELECT 1 FROM _billing_authority
      WHERE id=1 AND mode='d1-authoritative-v1') THEN 1 ELSE json('billing_authority_unavailable') END`),
    db.prepare("INSERT INTO stripe_webhook_events(id) VALUES(?) ON CONFLICT(id) DO NOTHING").bind(input.eventId),
  ]);
  if (!gate?.success || !receipt?.success) throw new D1ApiError(503, "billing_write_failed");
  return { applied: false, duplicate: receipt.meta.changes === 0 };
}

export async function recordSpotlightCheckout(request: Request, env: BillingEnv) {
  await verifyGateway(request.headers.get("x-pmrfp-stripe-gateway"), env.STRIPE_BILLING_GATEWAY_SECRET);
  if (request.method !== "POST") throw new D1ApiError(405, "method_not_allowed");
  const input = await readD1Json(request, 512) as { eventId?: unknown; checkoutId?: unknown } | null;
  if (!stripeId("evt", input?.eventId) || typeof input.checkoutId !== "string" ||
      !/^cs_live_[A-Za-z0-9]{1,128}$/.test(input.checkoutId)) throw new D1ApiError(400, "invalid_checkout");
  const db = env.APP_DB;
  const [gate, checkout, receipt] = await db.batch([
    db.prepare(`SELECT CASE WHEN EXISTS (SELECT 1 FROM _billing_authority
      WHERE id=1 AND mode='d1-authoritative-v1') THEN 1 ELSE json('billing_authority_unavailable') END`),
    db.prepare(`INSERT INTO _billing_spotlight_checkouts(checkout_id)
      SELECT ? WHERE NOT EXISTS (SELECT 1 FROM stripe_webhook_events WHERE id=?)
      ON CONFLICT(checkout_id) DO NOTHING`).bind(input.checkoutId, input.eventId),
    db.prepare("INSERT INTO stripe_webhook_events(id) VALUES(?) ON CONFLICT(id) DO NOTHING").bind(input.eventId),
  ]);
  if (!gate?.success || !checkout?.success || !receipt?.success) throw new D1ApiError(503, "billing_write_failed");
  return { applied: checkout.meta.changes === 1, duplicate: checkout.meta.changes === 0 };
}

export async function applyPaidMarketplaceCheckout(request: Request, env: BillingEnv) {
  await verifyGateway(request.headers.get("x-pmrfp-stripe-gateway"), env.STRIPE_BILLING_GATEWAY_SECRET);
  if (request.method !== "POST") throw new D1ApiError(405, "method_not_allowed");
  const input = await readD1Json(request, 2048);
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new D1ApiError(400, "invalid_marketplace_checkout");
  }
  const { eventId, checkoutId, listingId, userId } = input as Record<string, unknown>;
  if (!stripeId("evt", eventId) || typeof checkoutId !== "string" ||
      !/^cs_live_[A-Za-z0-9]{1,128}$/.test(checkoutId) ||
      typeof listingId !== "string" || !UUID.test(listingId) ||
      typeof userId !== "string" || !UUID.test(userId)) {
    throw new D1ApiError(400, "invalid_marketplace_checkout");
  }

  const db = env.APP_DB;
  const [gate, write, checkout, event] = await db.batch([
    db.prepare(`SELECT CASE WHEN EXISTS (SELECT 1 FROM _billing_authority
      WHERE id=1 AND mode='d1-authoritative-v1')
      AND NOT EXISTS (SELECT 1 FROM _billing_marketplace_checkouts WHERE checkout_id=?
        AND (listing_id<>? OR user_id<>?))
      AND (EXISTS (SELECT 1 FROM stripe_webhook_events WHERE id=?)
        OR EXISTS (SELECT 1 FROM _billing_marketplace_checkouts WHERE checkout_id=?)
        OR EXISTS (SELECT 1 FROM marketplace_listings WHERE id=? AND user_id=?))
      THEN 1 ELSE json('billing_authority_or_listing_unavailable') END`)
      .bind(checkoutId, listingId, userId, eventId, checkoutId, listingId, userId),
    db.prepare(`UPDATE marketplace_listings SET featured_until=strftime('%Y-%m-%dT%H:%M:%fZ',
        CASE WHEN julianday(featured_until)>julianday('now') THEN featured_until ELSE 'now' END, ?),
      updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
      WHERE id=? AND user_id=?
        AND NOT EXISTS (SELECT 1 FROM stripe_webhook_events WHERE id=?)
        AND NOT EXISTS (SELECT 1 FROM _billing_marketplace_checkouts WHERE checkout_id=?)`)
      .bind(`+${FEATURED_DAYS} days`, listingId, userId, eventId, checkoutId),
    db.prepare(`INSERT INTO _billing_marketplace_checkouts(checkout_id,listing_id,user_id)
      SELECT ?,?,? WHERE NOT EXISTS (SELECT 1 FROM stripe_webhook_events WHERE id=?)
      ON CONFLICT(checkout_id) DO NOTHING`).bind(checkoutId, listingId, userId, eventId),
    db.prepare("INSERT INTO stripe_webhook_events(id) VALUES(?) ON CONFLICT(id) DO NOTHING").bind(eventId),
  ]);
  if (!gate?.success || !write?.success || !checkout?.success || !event?.success) {
    throw new D1ApiError(503, "billing_write_failed");
  }
  return { applied: write.meta.changes === 1, duplicate: checkout.meta.changes === 0 };
}

const stripeStatuses: Readonly<Record<string, string>> = {
  active: "active", trialing: "trialing", past_due: "past_due", canceled: "canceled",
  unpaid: "unpaid", incomplete: "inactive", incomplete_expired: "inactive", paused: "inactive",
};

/**
 * Apply the current Stripe state to an already-linked subscription. The end of a plan ends the plan
 * only: the company keeps its free listing, like any company that never paid.
 */
export async function applyRecurringSubscriptionState(request: Request, env: BillingEnv) {
  await verifyGateway(request.headers.get("x-pmrfp-stripe-gateway"), env.STRIPE_BILLING_GATEWAY_SECRET);
  if (request.method !== "POST") throw new D1ApiError(405, "method_not_allowed");
  const input = await readD1Json(request, 2048);
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new D1ApiError(400, "invalid_subscription_state");
  }
  const { eventId, organizationId, userId, subscriptionId, customerId, priceId, periodEnd,
    observedEventTime, status, cancelAtPeriodEnd, unitAmount } = input as Record<string, unknown>;
  if (!stripeId("evt", eventId) || !stripeId("sub", subscriptionId) || !stripeId("cus", customerId) ||
      !stripeId("price", priceId) || typeof organizationId !== "string" || !UUID.test(organizationId) ||
      typeof userId !== "string" || !UUID.test(userId) || typeof periodEnd !== "string" ||
      !Number.isFinite(Date.parse(periodEnd)) || typeof observedEventTime !== "number" ||
      !Number.isSafeInteger(observedEventTime) || observedEventTime <= 0 || typeof status !== "string" ||
      !Object.hasOwn(stripeStatuses, status) || typeof cancelAtPeriodEnd !== "boolean") {
    throw new D1ApiError(400, "invalid_subscription_state");
  }
  const legacySeo = d1LegacySeoPrice(priceId, env);
  if (legacySeo && (!Number.isSafeInteger(unitAmount) || typeof unitAmount !== "number" || unitAmount < 0)) {
    throw new D1ApiError(400, "invalid_subscription_amount");
  }
  const plan = legacySeo && typeof unitAmount === "number"
    ? { tier: "seo", amount: String(unitAmount / 100), currency: "CAD" }
    : d1SubscriptionPlan(priceId, env);
  if (!plan) throw new D1ApiError(400, "unknown_subscription_price");

  const db = env.APP_DB;
  const [gate, cursor, write, placement, organization, receipt] = await db.batch<{ email: string | null; name: string | null }>([
    db.prepare(`SELECT CASE WHEN EXISTS (SELECT 1 FROM _billing_authority
      WHERE id=1 AND mode='d1-authoritative-v1') THEN 1 ELSE json('billing_authority_unavailable') END`),
    db.prepare(`INSERT INTO _billing_subscription_state (subscription_id, event_id, event_created)
      SELECT ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM stripe_webhook_events WHERE id=?)
      AND EXISTS (SELECT 1 FROM subscriptions WHERE organization_id=? AND user_id=?
        AND stripe_subscription_id=? AND stripe_customer_id=? AND tier IN ('pro','featured','realtor','seo')
        AND ((tier='realtor')=(?='realtor'))
        AND (tier='seo' OR ?<>'seo')
        AND status<>'comped' AND (status<>'canceled' OR ?='canceled'))
      ON CONFLICT(subscription_id) DO UPDATE SET
        event_id=excluded.event_id, event_created=excluded.event_created
        WHERE excluded.event_created >= _billing_subscription_state.event_created`)
      .bind(subscriptionId, eventId, observedEventTime, eventId, organizationId, userId,
        subscriptionId, customerId, plan.tier, plan.tier, stripeStatuses[status]),
    // While a failed card is being retried, updated_at stays at the first failed try: lib/entitlement/plan-on
    // counts the month it allows from there.
    db.prepare(`UPDATE subscriptions SET status=?, current_period_end=?, cancel_at_period_end=?,
      stripe_price_id=?, amount=?, currency=?, tier=?,
      updated_at=CASE WHEN status='past_due' AND ?='past_due' THEN updated_at ELSE strftime('%Y-%m-%dT%H:%M:%fZ','now') END
      WHERE organization_id=? AND stripe_subscription_id=?
      AND EXISTS (SELECT 1 FROM _billing_subscription_state WHERE subscription_id=? AND event_id=?)
      AND NOT EXISTS (SELECT 1 FROM stripe_webhook_events WHERE id=?)`)
      .bind(stripeStatuses[status], new Date(periodEnd).toISOString(), Number(cancelAtPeriodEnd),
        priceId, plan.amount, plan.currency, plan.tier, status, organizationId, subscriptionId, subscriptionId, eventId, eventId),
    // Only a live Featured plan holds the Featured spot. The end of any plan ends its extras: that spot and
    // the followed website link (lib/links/policy), without waiting for the daily link job.
    db.prepare(`UPDATE organizations SET featured=?,link_paid=CASE WHEN ?='canceled' THEN 0 ELSE link_paid END
      WHERE id=? AND (?='featured' OR ?='canceled')
      AND EXISTS (SELECT 1 FROM _billing_subscription_state WHERE subscription_id=? AND event_id=?)
      AND NOT EXISTS (SELECT 1 FROM stripe_webhook_events WHERE id=?)`)
      .bind(Number(plan.tier === "featured" && (status === "active" || status === "trialing")), status,
        organizationId, plan.tier, status, subscriptionId, eventId, eventId),
    db.prepare(`SELECT email,name FROM organizations WHERE id=?
      AND EXISTS (SELECT 1 FROM _billing_subscription_state WHERE subscription_id=? AND event_id=?)
      AND NOT EXISTS (SELECT 1 FROM stripe_webhook_events WHERE id=?)`).bind(organizationId, subscriptionId, eventId, eventId),
    db.prepare("INSERT INTO stripe_webhook_events(id) VALUES(?) ON CONFLICT(id) DO NOTHING").bind(eventId),
  ]);
  if (!gate?.success || !cursor?.success || !write?.success || !placement?.success || !organization?.success || !receipt?.success) {
    throw new D1ApiError(503, "billing_write_failed");
  }
  return { applied: write.meta.changes === 1, duplicate: receipt.meta.changes === 0, organization: organization.results[0] };
}

/**
 * Who a paid plan can start for: an active member of a real company whose status is active. Binds
 * the company, the person and the tier. Until Dec 24, 2026 a cancellation hid the company
 * (status='suspended'), so one with an ended Stripe plan counts too, and paying brings it back.
 * An admin's ban is profile_status: the plan starts and the listing stays off. A company with both
 * stays hidden, because only its status keeps its project pages off the site.
 */
const planCompany = `EXISTS (
    SELECT 1 FROM organizations o JOIN organization_members m ON m.organization_id=o.id
    JOIN users_profile u ON u.id=m.user_id
    WHERE o.id=? AND m.user_id=? AND u.status='active' AND o.is_demo=0
      AND (o.status='active' OR (o.status='suspended' AND o.profile_status<>'suspended' AND EXISTS (
        SELECT 1 FROM subscriptions
        WHERE organization_id=o.id AND status='canceled' AND stripe_subscription_id GLOB 'sub_*')))
      AND ((o.organization_type IN ('trade_company','supplier'))<>(?='realtor'))
  )`;
/** Another plan the company still pays or owes for. Binds the company and the plan being started. */
const otherPlan = `EXISTS (
    SELECT 1 FROM subscriptions WHERE organization_id=?
      AND stripe_subscription_id IS NOT NULL AND stripe_subscription_id <> ?
      AND stripe_subscription_id NOT GLOB 'lifetime_*'
      AND status IN ('active','trialing','past_due','unpaid','comped')
  )`;

/**
 * Stripe charges first and applyPaidTradeCheckout writes after, so the checkout asks this before it
 * opens: would the write below go through? It is built from the same conditions on purpose.
 */
export async function canStartPlan(
  db: D1Binding, { organizationId, userId, tier }: { organizationId: string; userId: string; tier: string },
): Promise<boolean> {
  const row = await db.prepare(`SELECT ${planCompany} AND NOT ${otherPlan} AND NOT EXISTS (
      SELECT 1 FROM subscriptions WHERE organization_id=? AND stripe_subscription_id GLOB 'lifetime_*') AS ok`)
    .bind(organizationId, userId, tier, organizationId, "", organizationId).first<{ ok: number }>();
  return row?.ok === 1;
}

/** Internal write for a paid recurring checkout verified by the server. */
export async function applyPaidTradeCheckout(request: Request, env: BillingEnv) {
  await verifyGateway(request.headers.get("x-pmrfp-stripe-gateway"), env.STRIPE_BILLING_GATEWAY_SECRET);
  if (request.method !== "POST") throw new D1ApiError(405, "method_not_allowed");
  const input = await readD1Json(request, 2048);
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new D1ApiError(400, "invalid_checkout");
  }
  const { eventId, organizationId, userId, subscriptionId, customerId, priceId, periodEnd } =
    input as Record<string, unknown>;
  if (!stripeId("evt", eventId) || !stripeId("sub", subscriptionId) ||
      !stripeId("cus", customerId) || !stripeId("price", priceId) ||
      typeof organizationId !== "string" || !UUID.test(organizationId) ||
      typeof userId !== "string" || !UUID.test(userId) ||
      typeof periodEnd !== "string" || !Number.isFinite(Date.parse(periodEnd)) ||
      Date.parse(periodEnd) <= Date.now()) throw new D1ApiError(400, "invalid_checkout");
  const plan = d1SubscriptionPlan(priceId, env);
  if (!plan) throw new D1ApiError(400, "unknown_subscription_price");

  // The copied staging database cannot accept billing writes. The authority
  // marker belongs only in the billing database after source writes stop.
  const authority = await env.APP_DB.prepare(
    "SELECT name FROM sqlite_master WHERE type='table' AND name='_billing_authority'",
  ).first();
  if (!authority) throw new D1ApiError(503, "billing_authority_unavailable");

  const db = env.APP_DB;
  const [gate, write, placement, receipt] = await db.batch([
    db.prepare(`SELECT CASE WHEN EXISTS (
      SELECT 1 FROM _billing_authority WHERE id=1 AND mode='d1-authoritative-v1'
    ) AND (EXISTS (SELECT 1 FROM stripe_webhook_events WHERE id=?) OR (
      ${planCompany} AND NOT ${otherPlan}
    )) THEN 1 ELSE json('billing_authority_or_organization_unavailable') END`)
      .bind(eventId, organizationId, userId, plan.tier, organizationId, subscriptionId),
    db.prepare(`INSERT INTO subscriptions (
      id, organization_id, user_id, stripe_customer_id, stripe_subscription_id, stripe_price_id,
      status, current_period_end, amount, currency, tier
    ) SELECT ?,?,?,?,?,?,'active',?,?,?,?
      WHERE NOT EXISTS (SELECT 1 FROM stripe_webhook_events WHERE id=?)
    ON CONFLICT(organization_id) DO UPDATE SET
      user_id=excluded.user_id, stripe_customer_id=excluded.stripe_customer_id,
      stripe_subscription_id=excluded.stripe_subscription_id, stripe_price_id=excluded.stripe_price_id,
      status=excluded.status, current_period_end=excluded.current_period_end,
      cancel_at_period_end=CASE WHEN subscriptions.stripe_subscription_id IS excluded.stripe_subscription_id
        THEN subscriptions.cancel_at_period_end ELSE 0 END,
      amount=excluded.amount, currency=excluded.currency, tier=excluded.tier,
      updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
    WHERE (subscriptions.stripe_subscription_id IS NULL
       OR subscriptions.stripe_subscription_id NOT GLOB 'lifetime_*')
      AND NOT (subscriptions.status='canceled' AND subscriptions.stripe_subscription_id IS excluded.stripe_subscription_id)
      AND (subscriptions.stripe_subscription_id IS NOT excluded.stripe_subscription_id
        OR subscriptions.current_period_end IS NULL
        OR julianday(subscriptions.current_period_end) <= julianday(excluded.current_period_end))`)
      .bind(crypto.randomUUID(), organizationId, userId, customerId, subscriptionId, priceId,
        new Date(periodEnd).toISOString(), plan.amount, plan.currency, plan.tier, eventId),
    // The first statement let a hidden company through only when its own plan had ended: put it back,
    // without a Featured spot that plan left behind. The followed website link comes with the plan,
    // as it leaves with it above.
    db.prepare(`UPDATE organizations SET status='active',
      featured=CASE WHEN ?='featured' THEN 1 WHEN status='suspended' THEN 0 ELSE featured END,
      link_paid=CASE WHEN ?='realtor' THEN link_paid ELSE 1 END,
      profile_status=CASE WHEN profile_status IN ('pending_review','draft') THEN 'approved' ELSE profile_status END
      WHERE id=? AND status IN ('active','suspended')
      AND EXISTS (SELECT 1 FROM subscriptions WHERE organization_id=? AND stripe_subscription_id=?
        AND stripe_customer_id=? AND status='active' AND stripe_price_id=?)
      AND NOT EXISTS (SELECT 1 FROM stripe_webhook_events WHERE id=?)`)
      .bind(plan.tier, plan.tier, organizationId, organizationId, subscriptionId, customerId, priceId, eventId),
    db.prepare("INSERT INTO stripe_webhook_events(id) VALUES(?) ON CONFLICT(id) DO NOTHING").bind(eventId),
  ]);
  if (!gate?.success || !write?.success || !placement?.success || !receipt?.success) throw new D1ApiError(503, "billing_write_failed");
  return { applied: write.meta.changes === 1, duplicate: receipt.meta.changes === 0 };
}
