import Stripe from "stripe";
import { describe, expect, it, vi } from "vitest";

/**
 * "Cancel plan" on Stripe's own page puts the last day in cancel_at and leaves
 * cancel_at_period_end false (flexible billing, which is how every plan sold
 * here is made). We only stored the flag, so a member who had just cancelled
 * was still told "Renews". Both products go through the same reader.
 * Synthetic data only.
 */

vi.mock("server-only", () => ({}));

import { INTEL_PRODUCT } from "@/lib/intel/pricing";
import { deliverD1Billing } from "@/lib/stripe/d1-rehearsal";

const ORG = "11111111-1111-4111-8111-111111111111";
const USER = "22222222-2222-4222-8222-222222222222";
const END = 1798383600;
const env = {
  STRIPE_SECRET_KEY: "sk_live_fixture", STRIPE_WEBHOOK_SECRET: "whsec_fixture",
  STRIPE_PRICE_TRADE_PRO_MONTHLY: "price_pro", STRIPE_PRICE_INTEL_MONTHLY_CAD: "price_intel",
  PMRFP_STRIPE_BILLING_GATEWAY_SECRET: "a".repeat(64), PMRFP_STRIPE_BILLING_GATEWAY_URL: "https://pmrfp.com",
};

/** What we store about the cancellation when Stripe tells us this plan changed. */
async function stored(product: "pro" | "intel", ends: { cancel_at_period_end: boolean; cancel_at: number | null }) {
  const stripe = new Stripe(env.STRIPE_SECRET_KEY);
  vi.spyOn(stripe.subscriptions, "retrieve").mockResolvedValue({
    id: "sub_1", livemode: true, status: "active", customer: "cus_1", ...ends,
    metadata: { organization_id: ORG, user_id: USER, ...(product === "intel" && { product: INTEL_PRODUCT }) },
    items: { data: [{ current_period_end: END, price: { id: `price_${product}`, currency: "cad", unit_amount: 9900, recurring: { interval: "month" } } }] },
  } as unknown as Awaited<ReturnType<typeof stripe.subscriptions.retrieve>>);
  const body = JSON.stringify({ id: "evt_1", created: 200, livemode: true, type: "customer.subscription.updated", data: { object: { id: "sub_1" } } });
  const signature = stripe.webhooks.generateTestHeaderString({ payload: body, secret: env.STRIPE_WEBHOOK_SECRET });
  const fetcher = vi.fn<typeof fetch>(async () => Response.json({ applied: true, duplicate: false }));
  await deliverD1Billing(stripe, body, signature, { live: true, env, fetcher });
  return JSON.parse(String(fetcher.mock.calls[0][1]?.body)).cancelAtPeriodEnd;
}

describe.each(["pro", "intel"] as const)("a cancelled %s plan", (product) => {
  it("is stored as ending when Stripe's page only sets the last day", async () => {
    expect(await stored(product, { cancel_at_period_end: false, cancel_at: END })).toBe(true);
  });

  it("is stored as ending when Stripe sets the flag", async () => {
    expect(await stored(product, { cancel_at_period_end: true, cancel_at: END })).toBe(true);
  });

  it("goes back to renewing when they change their mind", async () => {
    expect(await stored(product, { cancel_at_period_end: false, cancel_at: null })).toBe(false);
  });

  it("still renews when the last day is after this period", async () => {
    expect(await stored(product, { cancel_at_period_end: false, cancel_at: END + 86_400 })).toBe(false);
  });
});
