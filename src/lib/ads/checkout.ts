import "server-only";
/**
 * Starting payment for an approved campaign, and confirming it on return.
 * Stripe test mode: the amount is built on the server (price_data), never
 * taken from the browser. Live mode: refuses to run without explicit Price
 * IDs. The local test adapter is labelled TEST and only exists outside
 * production. Tax is NOT calculated here (no guessed rates); see docs/ads.
 */
import type Stripe from "stripe";
import { getStripe } from "@/lib/stripe/server";
import type { D1Binding } from "@/lib/d1/contracts";
import { getSponsorSnapshot } from "@/lib/sponsors/data";
import { torontoDay } from "@/lib/sponsors/model";
import { adsEnvironment, CHECKOUT_MINUTES, isProduction, livePriceId, paymentAdapter, planPrice, SUPPLIER_AD_PRODUCT, type AdPlan } from "./config";
import { applyPaymentEvent, attachCheckout, startHold, type ApplyResult } from "./billing";
import { legacyOwners } from "./inventory";
import { AdsError, first } from "./store";
import { subscriptionPeriodEnd } from "./stripe-events";

export async function beginCheckout(db: D1Binding, a: { advertiserId: string; campaignId: string; actorId: string; origin: string; lang: string }): Promise<{ url: string; mode: string }> {
  const adapter = paymentAdapter();
  if (adapter === "unavailable") throw new AdsError("payments_unavailable", "Payments are not set up for supplier ads yet.");
  const legacy = legacyOwners(await getSponsorSnapshot(), torontoDay());
  const hold = await startHold(db, { advertiserId: a.advertiserId, campaignId: a.campaignId, actorId: a.actorId, legacy, environment: adsEnvironment(), provider: adapter === "test_adapter" ? "test_adapter" : "stripe" });
  const base = `${a.origin}${a.lang === "en" ? "" : `/${a.lang}`}/advertiser/campaigns/${a.campaignId}`;
  if (adapter === "test_adapter") return { url: `${base}?pay=test&bp=${hold.billingPeriodId}`, mode: adapter };

  const existing = await first<{ checkout_ref: string | null }>(db, "SELECT checkout_ref FROM ad_billing_periods WHERE id = ?", hold.billingPeriodId);
  const stripe = getStripe();
  if (hold.reused && existing?.checkout_ref) {
    const s = await stripe.checkout.sessions.retrieve(existing.checkout_ref);
    if (s.status === "open" && s.url) return { url: s.url, mode: adapter };
  }
  const c = await first<{ plan: AdPlan; name: string; inventory_key: string }>(db, "SELECT plan, name, inventory_key FROM ad_campaigns WHERE id = ?", a.campaignId);
  if (!c) throw new AdsError("not_found");
  const price = planPrice(c.plan);
  const recurring = price.renewal === "recurring";
  let line: Stripe.Checkout.SessionCreateParams.LineItem;
  if (adapter === "stripe_live") {
    const id = livePriceId(c.plan);
    if (!id) throw new AdsError("live_price_missing", "Live prices are not configured. Nothing was charged.");
    line = { price: id, quantity: 1 };
  } else {
    line = {
      quantity: 1,
      price_data: {
        currency: price.currency.toLowerCase(),
        unit_amount: price.amountMinor,
        product_data: { name: `PMRFP supplier sponsorship: ${price.label}`, description: c.inventory_key.replace(":exclusive_supplier", "") },
        ...(recurring ? { recurring: { interval: "month" as const } } : {}),
      },
    };
  }
  const metadata = { product: SUPPLIER_AD_PRODUCT, billing_period_id: hold.billingPeriodId, campaign_id: a.campaignId, advertiser_id: a.advertiserId, environment: adsEnvironment() };
  const session = await stripe.checkout.sessions.create(
    {
      mode: recurring ? "subscription" : "payment",
      line_items: [line],
      client_reference_id: hold.billingPeriodId,
      metadata,
      ...(recurring ? { subscription_data: { metadata } } : { payment_intent_data: { metadata } }),
      expires_at: Math.floor(Date.now() / 1000) + (CHECKOUT_MINUTES + 1) * 60,
      success_url: `${base}?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${base}?checkout=cancelled`,
    },
    { idempotencyKey: `pmrfp-ad-checkout-${hold.billingPeriodId}` },
  );
  await attachCheckout(db, hold.billingPeriodId, session.id);
  if (!session.url) throw new AdsError("checkout_failed");
  return { url: session.url, mode: adapter };
}

/**
 * Confirms a checkout from the provider's own record (the return page and
 * the admin "reconcile" button). Webhooks cannot reach a laptop, so local and
 * test runs rely on this; on the live server it is a safety net. The session
 * must carry our product tag and point at a period of this advertiser.
 */
export async function reconcileCheckout(db: D1Binding, sessionId: string, advertiserId: string | null): Promise<ApplyResult> {
  if (!/^cs_(test|live)_[A-Za-z0-9]{1,200}$/.test(sessionId)) throw new AdsError("bad_session");
  const stripe = getStripe();
  const s = await stripe.checkout.sessions.retrieve(sessionId, { expand: ["subscription"] });
  if (s.metadata?.product !== SUPPLIER_AD_PRODUCT) throw new AdsError("not_ours");
  const period = await first<{ id: string; advertiser_id: string }>(db, "SELECT id, advertiser_id FROM ad_billing_periods WHERE id = ?", s.client_reference_id ?? "");
  if (!period || (advertiserId && period.advertiser_id !== advertiserId)) throw new AdsError("not_found");
  const sub = s.subscription && typeof s.subscription === "object" ? (s.subscription as Stripe.Subscription) : null;
  const ref = (v: unknown) => (typeof v === "string" ? v : v && typeof v === "object" && "id" in v ? String((v as { id: string }).id) : null);
  return applyPaymentEvent(db, {
    type: "checkout_completed", eventId: `reconcile_${s.id}`, provider: "stripe", created: Math.floor(Date.now() / 1000),
    billingPeriodId: period.id, checkoutRef: s.id, subscriptionRef: sub?.id ?? ref(s.subscription), paymentRef: ref(s.invoice) ?? ref(s.payment_intent),
    amountMinor: s.amount_total ?? null, currency: s.currency?.toUpperCase() ?? null, paid: s.payment_status === "paid", periodEnd: sub ? subscriptionPeriodEnd(sub) : null,
  });
}

/** Local test adapter: a simulated payment, clearly labelled. Never available in production. */
export async function simulateTestPayment(db: D1Binding, advertiserId: string, billingPeriodId: string): Promise<ApplyResult> {
  if (isProduction() || paymentAdapter() !== "test_adapter") throw new AdsError("not_available");
  const p = await first<{ id: string; amount_minor: number; currency: string; provider: string }>(db, "SELECT id, amount_minor, currency, provider FROM ad_billing_periods WHERE id = ? AND advertiser_id = ?", billingPeriodId, advertiserId);
  if (!p || p.provider !== "test_adapter") throw new AdsError("not_found");
  return applyPaymentEvent(db, {
    type: "checkout_completed", eventId: `test_${p.id}`, provider: "test_adapter", created: Math.floor(Date.now() / 1000), billingPeriodId: p.id,
    checkoutRef: `test_checkout_${p.id}`, subscriptionRef: null, paymentRef: `test_payment_${p.id}`, amountMinor: p.amount_minor, currency: p.currency, paid: true, periodEnd: null,
  });
}

/** Cancel a monthly plan at period end (pause is separate and does not touch billing). */
export async function cancelAtPeriodEnd(db: D1Binding, advertiserId: string, campaignId: string, cancel: boolean) {
  const p = await first<{ subscription_ref: string | null; provider: string }>(db, "SELECT subscription_ref, provider FROM ad_billing_periods WHERE campaign_id = ? AND advertiser_id = ? AND subscription_ref IS NOT NULL ORDER BY created_at DESC", campaignId, advertiserId);
  if (!p?.subscription_ref || p.provider !== "stripe") throw new AdsError("no_subscription", "This plan does not renew, so there is nothing to cancel.");
  const sub = await getStripe().subscriptions.update(p.subscription_ref, { cancel_at_period_end: cancel });
  return applyPaymentEvent(db, { type: "subscription_updated", eventId: `portal_${sub.id}_${Date.now()}`, provider: "stripe", created: Math.floor(Date.now() / 1000), subscriptionRef: sub.id, cancelAtPeriodEnd: Boolean(sub.cancel_at_period_end || sub.cancel_at), currentPeriodEnd: subscriptionPeriodEnd(sub), status: sub.status });
}
