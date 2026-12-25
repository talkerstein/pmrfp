import type Stripe from "stripe";
import { isLifetimeSubscriptionId } from "@/lib/founding/config";

/**
 * Changing the plan of a member who already pays.
 *
 * A new Stripe Checkout always opens a NEW subscription. For someone who
 * already has one, that meant two subscriptions billed side by side (found
 * Dec 8 2026 on the "Upgrade to Featured" button). Instead their existing
 * subscription is moved to the new price on Stripe's own confirm page, which
 * shows what is due before anything is charged. The payment writer already
 * follows a price change on a linked subscription
 * (workers/d1-api/stripe-subscription.ts, applyRecurringSubscriptionState).
 */

export interface MemberSubscription {
  status: string;
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
  stripe_price_id?: string | null;
  current_period_end?: string | null;
  /** They asked to cancel: the plan runs until current_period_end, then ends. */
  cancel_at_period_end?: boolean | null;
  amount?: number | null;
  currency?: string | null;
  /** While a failed card is being retried: the day it first failed (lib/entitlement/plan-on). */
  updated_at?: string | null;
}

/**
 * Stripe could not take this plan's last payment: it is still retrying the card (past_due) or has
 * stopped (unpaid). It is still their plan, so what they need is the card page, not a new plan.
 */
export function paymentFailed(sub: { status: string } | null | undefined): boolean {
  return sub?.status === "past_due" || sub?.status === "unpaid";
}

/** Marks the portal settings this file owns, so "Manage billing" keeps Stripe's default ones. */
export const PLAN_CHANGE_CONFIG = "plan-change-v1";

const LIVE = new Set(["active", "trialing", "past_due"]);

/** True when the member pays through a real Stripe subscription that can be moved to another price. */
export function changeablePlan(sub: MemberSubscription | null | undefined): sub is MemberSubscription & { stripe_customer_id: string; stripe_subscription_id: string } {
  return Boolean(
    sub && LIVE.has(sub.status) && sub.stripe_customer_id &&
    sub.stripe_subscription_id && !isLifetimeSubscriptionId(sub.stripe_subscription_id),
  );
}

export interface PlanChangeAsk {
  /** The price to move to. */
  price: string;
  /** Every price a member may move between (same currency). Includes `price`. */
  offered: string[];
  /** Where Stripe sends the member afterwards. */
  returnUrl: string;
}

export type PlanChangeResult = { ok: true; url: string } | { ok: false; reason: "already_on_plan" | "stripe_error" };

/** The portal settings that allow a price change, made once and kept in step with the offered prices. */
async function planChangeConfiguration(stripe: Stripe, offered: string[]): Promise<string> {
  const byProduct = new Map<string, string[]>();
  for (const id of offered) {
    const price = await stripe.prices.retrieve(id);
    const product = typeof price.product === "string" ? price.product : price.product.id;
    byProduct.set(product, [...(byProduct.get(product) ?? []), id]);
  }
  const features = {
    subscription_update: {
      enabled: true,
      default_allowed_updates: ["price" as const],
      // The difference is charged now, so Featured starts when it is paid for.
      proration_behavior: "always_invoice" as const,
      products: [...byProduct].map(([product, prices]) => ({ product, prices })),
    },
    payment_method_update: { enabled: true },
    invoice_history: { enabled: true },
  };
  const existing = (await stripe.billingPortal.configurations.list({ active: true, limit: 100 })).data
    .find((c) => c.metadata?.pmrfp === PLAN_CHANGE_CONFIG);
  if (existing) return (await stripe.billingPortal.configurations.update(existing.id, { features })).id;
  return (await stripe.billingPortal.configurations.create({ features, metadata: { pmrfp: PLAN_CHANGE_CONFIG } })).id;
}

/**
 * Stripe's confirm page for moving `sub` to `ask.price`. Never creates a
 * subscription and never charges by itself: the member confirms on Stripe.
 */
export async function createPlanChange(stripe: Stripe, sub: MemberSubscription, ask: PlanChangeAsk): Promise<PlanChangeResult> {
  if (!changeablePlan(sub)) return { ok: false, reason: "stripe_error" };
  try {
    const current = await stripe.subscriptions.retrieve(sub.stripe_subscription_id);
    const customer = typeof current.customer === "string" ? current.customer : current.customer.id;
    const items = current.items.data;
    // One line only, and it must be this member's subscription.
    if (customer !== sub.stripe_customer_id || items.length !== 1) return { ok: false, reason: "stripe_error" };
    if (items[0].price.id === ask.price) return { ok: false, reason: "already_on_plan" };

    const configuration = await planChangeConfiguration(stripe, ask.offered);
    const portal = await stripe.billingPortal.sessions.create({
      customer,
      configuration,
      return_url: ask.returnUrl,
      flow_data: {
        type: "subscription_update_confirm",
        subscription_update_confirm: {
          subscription: current.id,
          items: [{ id: items[0].id, price: ask.price, quantity: 1 }],
        },
        after_completion: { type: "redirect", redirect: { return_url: `${ask.returnUrl}?changed=1` } },
      },
    });
    return portal.url ? { ok: true, url: portal.url } : { ok: false, reason: "stripe_error" };
  } catch (e) {
    console.error("[plan-change]", e instanceof Error ? e.message : e);
    return { ok: false, reason: "stripe_error" };
  }
}
