import Stripe from "stripe";
import { isVpsLiveCustomerAuth } from "@/lib/d1/staging-config";
import { createServiceClient } from "@/lib/supabase/service";
import { isServiceConfigured } from "@/lib/supabase/config";
import { isLifetimeSubscriptionId } from "@/lib/founding/config";
import { INTEL_PRODUCT } from "@/lib/intel/pricing";
import { planFromPriceId } from "@/lib/billing/prices";

export function isStripeConfigured(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_PRICE_TRADE_PRO_ANNUAL);
}

export function getStripe(): Stripe {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error("STRIPE_SECRET_KEY is not set");
  return new Stripe(key);
}

export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";

/**
 * Upsert our subscriptions row from a Stripe subscription object. Keyed by
 * organization_id (carried in subscription metadata). Uses the service client
 * (RLS bypass) since this runs from the webhook.
 */
export async function syncSubscriptionFromStripe(sub: Stripe.Subscription): Promise<void> {
  if (!isServiceConfigured()) return;
  // Award Intelligence has its own table (intel_access): never a Trade Pro row.
  if (sub.metadata?.product === INTEL_PRODUCT) return;
  const orgId = sub.metadata?.organization_id;
  if (!orgId) return;

  const supabase = createServiceClient();

  // Founding 500 lifetime orgs are never touched by recurring-subscription
  // events: an old annual sub being canceled, a portal change or a late
  // retry must not overwrite (downgrade) a paid-once lifetime row.
  const { data: current } = await supabase
    .from("subscriptions")
    .select("stripe_subscription_id")
    .eq("organization_id", orgId)
    .maybeSingle<{ stripe_subscription_id: string | null }>();
  if (shouldSkipSyncForLifetime(current?.stripe_subscription_id)) return;

  const item = sub.items.data[0];
  const priceId = item?.price.id ?? null;
  const status = mapStatus(sub.status);
  // Tier drives entitlement: has_active_trade_access() only unlocks RFPs for
  // pro/featured. Without this, an active $99 SEO sub would silently grant
  // the $249 product.
  const tier = tierForPrice(priceId, item?.price.lookup_key);
  const row = {
        organization_id: orgId,
        user_id: sub.metadata?.user_id ?? null,
        stripe_customer_id: typeof sub.customer === "string" ? sub.customer : sub.customer.id,
        stripe_subscription_id: sub.id,
        stripe_price_id: priceId,
        status,
        current_period_start: toIso(item?.current_period_start),
        current_period_end: toIso(item?.current_period_end),
        cancel_at_period_end: sub.cancel_at_period_end,
        tier,
        amount: item?.price.unit_amount != null ? item.price.unit_amount / 100 : null,
        currency: (item?.price.currency ?? "cad").toUpperCase(),
      };
  let { error: upsertErr } = await supabase
    .from("subscriptions")
    .upsert(row, { onConflict: "organization_id" });
  if (upsertErr && /tier/i.test(upsertErr.message)) {
    // Migration 20260819000001 (adds subscriptions.tier) not applied yet.
    // Without this retry the whole upsert fails and a paid checkout never
    // activates the member — payment taken, nothing unlocked.
    const { tier: _omit, ...legacyRow } = row;
    ({ error: upsertErr } = await supabase
      .from("subscriptions")
      .upsert(legacyRow, { onConflict: "organization_id" }));
  }
  if (upsertErr) throw new Error("Stripe subscription update could not be saved");

  // Featured plan controls the org's `featured` placement. We only touch the
  // flag for the Featured price, so admin-set editorial featuring on Pro/Free
  // orgs is never clobbered: active Featured → true, canceled Featured → false.
  if (isFeaturedPriceId(priceId)) {
    const active = status === "active" || status === "trialing";
    const { error } = await supabase.from("organizations").update({ featured: active }).eq("id", orgId);
    if (error) throw new Error("Stripe featured placement update could not be saved");
  }
}

/**
 * subscriptions.tier for a Stripe price. The retired SEO Listing prices still
 * map to "seo" so grandfathered subscribers keep exactly what they bought
 * (directory perks, no RFP access) on every renewal.
 */
export function tierForPrice(priceId: string | null | undefined, lookupKey?: string | null): "featured" | "seo" | "realtor" | "pro" {
  if (isFeaturedPriceId(priceId)) return "featured";
  if (isSeoPriceId(priceId)) return "seo";
  if (isRealtorPriceId(priceId, lookupKey)) return "realtor";
  return "pro";
}

/** A lifetime row is final: Stripe subscription sync must never overwrite it. */
export function shouldSkipSyncForLifetime(existingSubscriptionId: string | null | undefined): boolean {
  return isLifetimeSubscriptionId(existingSubscriptionId);
}

/** True when the price id is the paid Featured placement plan. */
export function isFeaturedPriceId(priceId: string | null | undefined): boolean {
  return planFromPriceId(priceId).featured;
}

/**
 * The Realtor Pro price's lookup key in Stripe. On the live server the key is
 * not enough: the billing writer only knows the prices in d1-prices, so to sell
 * Realtor Pro there, set STRIPE_PRICE_REALTOR_ANNUAL.
 */
export const REALTOR_LOOKUP_KEY = "pmrfp_realtor_pro_annual";

/** True when the price is Realtor Pro (trusted-trades page; never RFP access). */
export function isRealtorPriceId(priceId: string | null | undefined, lookupKey?: string | null): boolean {
  if (lookupKey === REALTOR_LOOKUP_KEY) return true;
  const realtor = process.env.STRIPE_PRICE_REALTOR_ANNUAL;
  return Boolean(realtor && priceId && priceId === realtor);
}

let realtorPriceCache: { at: number; id: string | null } | null = null;

/**
 * The Realtor Pro price id: env var first, then (off the live server) the Stripe
 * lookup key, cached 5 minutes. Null means it is not for sale: a price the live
 * billing writer doesn't know would be charged and never switched on.
 */
export async function realtorPriceId(): Promise<string | null> {
  const fromEnv = process.env.STRIPE_PRICE_REALTOR_ANNUAL;
  if (fromEnv) return fromEnv;
  if (isVpsLiveCustomerAuth() || !process.env.STRIPE_SECRET_KEY) return null;
  if (realtorPriceCache && Date.now() - realtorPriceCache.at < 5 * 60_000) return realtorPriceCache.id;
  try {
    const { data } = await getStripe().prices.list({ lookup_keys: [REALTOR_LOOKUP_KEY], active: true, limit: 1 });
    realtorPriceCache = { at: Date.now(), id: data[0]?.id ?? null };
  } catch (err) {
    console.error("[stripe] realtor price lookup failed:", err instanceof Error ? err.message : err);
    realtorPriceCache = { at: Date.now(), id: null };
  }
  return realtorPriceCache.id;
}

/**
 * True when the price id is the directory-only SEO tier (either interval).
 * SEO Listing is retired: checkout never sells it, but renewals of existing
 * subscriptions still arrive on these prices and must keep tier "seo".
 */
export function isSeoPriceId(priceId: string | null | undefined): boolean {
  if (!priceId) return false;
  const annual = process.env.STRIPE_PRICE_SEO_ANNUAL;
  const monthly = process.env.STRIPE_PRICE_SEO_MONTHLY;
  return priceId === annual || priceId === monthly;
}

function mapStatus(s: Stripe.Subscription.Status): string {
  // Our enum: trialing|active|past_due|canceled|unpaid|comped|inactive
  switch (s) {
    case "trialing":
    case "active":
    case "past_due":
    case "canceled":
    case "unpaid":
      return s;
    case "incomplete":
    case "incomplete_expired":
    case "paused":
      return "inactive";
    default:
      return "inactive";
  }
}

function toIso(unixSeconds: number | null | undefined): string | null {
  return unixSeconds ? new Date(unixSeconds * 1000).toISOString() : null;
}
