/**
 * Stripe events → a small provider-neutral event model (lib/ads/billing
 * applies them). Pure, so duplicates, ordering and failures can be tested
 * with synthetic events. Uses the API shape of the installed stripe SDK
 * (invoice.parent.subscription_details, subscription item periods).
 */
import type Stripe from "stripe";
import { SUPPLIER_AD_PRODUCT } from "./config";

export type PaymentEvent =
  | { type: "checkout_completed"; eventId: string; provider: "stripe" | "test_adapter"; created: number; billingPeriodId: string | null; checkoutRef: string; subscriptionRef: string | null; paymentRef: string | null; amountMinor: number | null; currency: string | null; paid: boolean; periodEnd: number | null }
  | { type: "checkout_expired"; eventId: string; provider: "stripe"; created: number; checkoutRef: string }
  | { type: "invoice_paid"; eventId: string; provider: "stripe"; created: number; subscriptionRef: string; invoiceRef: string; amountMinor: number; currency: string; periodStart: number | null; periodEnd: number | null; billingReason: string | null }
  | { type: "invoice_failed"; eventId: string; provider: "stripe"; created: number; subscriptionRef: string; invoiceRef: string }
  | { type: "subscription_updated"; eventId: string; provider: "stripe"; created: number; subscriptionRef: string; cancelAtPeriodEnd: boolean; currentPeriodEnd: number | null; status: string }
  | { type: "subscription_deleted"; eventId: string; provider: "stripe"; created: number; subscriptionRef: string }
  | { type: "refunded" | "disputed"; eventId: string; provider: "stripe"; created: number; paymentRef: string | null; invoiceRef: string | null };

type Meta = { product?: string } | null | undefined;

const ref = (v: unknown): string | null => (typeof v === "string" ? v : v && typeof v === "object" && "id" in v && typeof (v as { id: unknown }).id === "string" ? (v as { id: string }).id : null);

function invoiceSubscription(inv: Stripe.Invoice): { id: string | null; metadata: Meta } {
  const details = inv.parent?.subscription_details;
  return { id: ref(details?.subscription), metadata: details?.metadata as Meta };
}

/** True when an event belongs to supplier ads (by the product tag we set on every ad checkout and subscription). */
export function isSupplierAdEvent(event: Stripe.Event): boolean {
  const obj = event.data.object as { object?: string; metadata?: Meta };
  if (obj?.metadata?.product === SUPPLIER_AD_PRODUCT) return true;
  if (obj?.object === "invoice") return invoiceSubscription(obj as unknown as Stripe.Invoice).metadata?.product === SUPPLIER_AD_PRODUCT;
  return false;
}

/** Period end of a subscription (item-level in current API versions). */
export function subscriptionPeriodEnd(sub: Stripe.Subscription): number | null {
  const item = sub.items?.data?.[0] as (Stripe.SubscriptionItem & { current_period_end?: number }) | undefined;
  const legacy = (sub as unknown as { current_period_end?: number }).current_period_end;
  return item?.current_period_end ?? legacy ?? null;
}

/**
 * Returns null for events that are not about supplier ads. Invoice and
 * charge events are matched later by their subscription/payment reference,
 * so they pass through even when the tag is not visible on the object.
 */
export function normalizeStripeEvent(event: Stripe.Event): PaymentEvent | null {
  const base = { eventId: event.id, provider: "stripe" as const, created: event.created };
  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded": {
      const s = event.data.object;
      if ((s.metadata as Meta)?.product !== SUPPLIER_AD_PRODUCT) return null;
      return {
        ...base, type: "checkout_completed", billingPeriodId: s.client_reference_id ?? s.metadata?.billing_period_id ?? null, checkoutRef: s.id,
        subscriptionRef: ref(s.subscription), paymentRef: ref(s.invoice) ?? ref(s.payment_intent), amountMinor: s.amount_total ?? null,
        currency: s.currency ? s.currency.toUpperCase() : null, paid: s.payment_status === "paid", periodEnd: null,
      };
    }
    case "checkout.session.expired": {
      const s = event.data.object;
      if ((s.metadata as Meta)?.product !== SUPPLIER_AD_PRODUCT) return null;
      return { ...base, type: "checkout_expired", checkoutRef: s.id };
    }
    case "invoice.paid": {
      const inv = event.data.object;
      const sub = invoiceSubscription(inv);
      if (!sub.id || !inv.id) return null;
      const line = inv.lines?.data?.[0];
      return { ...base, type: "invoice_paid", subscriptionRef: sub.id, invoiceRef: inv.id, amountMinor: inv.amount_paid, currency: inv.currency.toUpperCase(), periodStart: line?.period?.start ?? null, periodEnd: line?.period?.end ?? null, billingReason: inv.billing_reason ?? null };
    }
    case "invoice.payment_failed": {
      const inv = event.data.object;
      const sub = invoiceSubscription(inv);
      if (!sub.id || !inv.id) return null;
      return { ...base, type: "invoice_failed", subscriptionRef: sub.id, invoiceRef: inv.id };
    }
    case "customer.subscription.updated": {
      const s = event.data.object;
      return { ...base, type: "subscription_updated", subscriptionRef: s.id, cancelAtPeriodEnd: Boolean(s.cancel_at_period_end || s.cancel_at), currentPeriodEnd: subscriptionPeriodEnd(s), status: s.status };
    }
    case "customer.subscription.deleted":
      return { ...base, type: "subscription_deleted", subscriptionRef: event.data.object.id };
    case "charge.refunded": {
      const c = event.data.object;
      return { ...base, type: "refunded", paymentRef: ref(c.payment_intent), invoiceRef: null };
    }
    case "charge.dispute.created": {
      const d = event.data.object;
      return { ...base, type: "disputed", paymentRef: ref(d.payment_intent), invoiceRef: null };
    }
    default:
      return null;
  }
}

/** Event types to select on the ads webhook endpoint in Stripe. */
export const AD_WEBHOOK_EVENTS = [
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
  "checkout.session.expired",
  "invoice.paid",
  "invoice.payment_failed",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "charge.refunded",
  "charge.dispute.created",
] as const;
