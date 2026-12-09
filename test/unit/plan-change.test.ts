import { describe, expect, it, vi } from "vitest";
import { changeablePlan, createPlanChange, PLAN_CHANGE_CONFIG } from "@/lib/billing/plan-change";

/**
 * A member who already pays must never be sent to a new Stripe Checkout: that
 * opens a second subscription next to the first and bills both (found Dec 8
 * 2026 on the Featured upgrade button). Their plan is changed on the
 * subscription they have, on a Stripe page that shows what is due first.
 */

const sub = {
  status: "active",
  stripe_customer_id: "cus_1",
  stripe_subscription_id: "sub_1",
  stripe_price_id: "price_pro_monthly",
};

function fakeStripe(over: {
  items?: { id: string; price: { id: string } }[];
  configs?: { id: string; active: boolean; metadata: Record<string, string> }[];
} = {}) {
  const items = over.items ?? [{ id: "si_1", price: { id: "price_pro_monthly" } }];
  return {
    subscriptions: { retrieve: vi.fn(async () => ({ id: "sub_1", customer: "cus_1", status: "active", items: { data: items } })) },
    prices: { retrieve: vi.fn(async (id: string) => ({ id, product: `prod_of_${id}` })) },
    billingPortal: {
      configurations: {
        list: vi.fn(async () => ({ data: over.configs ?? [] })),
        // eslint-disable-next-line @typescript-eslint/no-explicit-any, @typescript-eslint/no-unused-vars
        create: vi.fn(async (_made: any) => ({ id: "bpc_new" })),
        // eslint-disable-next-line @typescript-eslint/no-explicit-any, @typescript-eslint/no-unused-vars
        update: vi.fn(async (id: string, _features: any) => ({ id })),
      },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any, @typescript-eslint/no-unused-vars
      sessions: { create: vi.fn(async (_made: any) => ({ url: "https://billing.stripe.com/p/session/x" })) },
    },
  };
}

const ask = { price: "price_featured_monthly", offered: ["price_pro_monthly", "price_pro_annual", "price_featured_monthly", "price_featured_annual"], returnUrl: "https://pmrfp.com/dashboard/billing" };

describe("who gets a plan change instead of a new checkout", () => {
  it("an active Stripe subscriber does", () => {
    expect(changeablePlan(sub)).toBe(true);
    expect(changeablePlan({ ...sub, status: "past_due" })).toBe(true);
    expect(changeablePlan({ ...sub, status: "trialing" })).toBe(true);
  });

  it("a free, comped, lifetime or cancelled member does not: they buy through checkout", () => {
    expect(changeablePlan(null)).toBe(false);
    expect(changeablePlan({ ...sub, status: "canceled" })).toBe(false);
    expect(changeablePlan({ ...sub, status: "comped", stripe_subscription_id: null })).toBe(false);
    expect(changeablePlan({ ...sub, stripe_subscription_id: "lifetime_cs_live_1" })).toBe(false);
    expect(changeablePlan({ ...sub, stripe_customer_id: null })).toBe(false);
  });
});

describe("changing the plan on the subscription a member already has", () => {
  it("opens Stripe's confirm page for that one subscription and the asked price, never a new checkout", async () => {
    const stripe = fakeStripe();
    const r = await createPlanChange(stripe as never, sub, ask);
    expect(r).toEqual({ ok: true, url: "https://billing.stripe.com/p/session/x" });
    const made = stripe.billingPortal.sessions.create.mock.calls[0][0];
    expect(made.customer).toBe("cus_1");
    expect(made.configuration).toBe("bpc_new");
    expect(made.flow_data.type).toBe("subscription_update_confirm");
    expect(made.flow_data.subscription_update_confirm).toEqual({
      subscription: "sub_1",
      items: [{ id: "si_1", price: "price_featured_monthly", quantity: 1 }],
    });
    expect(made.flow_data.after_completion).toEqual({ type: "redirect", redirect: { return_url: "https://pmrfp.com/dashboard/billing?changed=1" } });
  });

  it("says so when the member is already on that price", async () => {
    const stripe = fakeStripe({ items: [{ id: "si_1", price: { id: "price_featured_monthly" } }] });
    expect(await createPlanChange(stripe as never, sub, ask)).toEqual({ ok: false, reason: "already_on_plan" });
    expect(stripe.billingPortal.sessions.create).not.toHaveBeenCalled();
  });

  it("refuses a subscription that is not the member's, or has more than one line", async () => {
    const two = fakeStripe({ items: [{ id: "si_1", price: { id: "a" } }, { id: "si_2", price: { id: "b" } }] });
    expect(await createPlanChange(two as never, sub, ask)).toEqual({ ok: false, reason: "stripe_error" });
    const other = fakeStripe();
    other.subscriptions.retrieve.mockResolvedValue({ id: "sub_1", customer: "cus_OTHER", status: "active", items: { data: [{ id: "si_1", price: { id: "x" } }] } } as never);
    expect(await createPlanChange(other as never, sub, ask)).toEqual({ ok: false, reason: "stripe_error" });
    expect(other.billingPortal.sessions.create).not.toHaveBeenCalled();
  });

  it("a Stripe failure is reported, and still never falls back to a new checkout", async () => {
    const stripe = fakeStripe();
    stripe.billingPortal.sessions.create.mockRejectedValue(new Error("down"));
    expect(await createPlanChange(stripe as never, sub, ask)).toEqual({ ok: false, reason: "stripe_error" });
  });

  it("makes its own portal settings once, charging the difference at once, and reuses them", async () => {
    const first = fakeStripe();
    await createPlanChange(first as never, sub, ask);
    const made = first.billingPortal.configurations.create.mock.calls[0][0];
    expect(made.metadata).toEqual({ pmrfp: PLAN_CHANGE_CONFIG });
    expect(made.features.subscription_update).toMatchObject({ enabled: true, default_allowed_updates: ["price"], proration_behavior: "always_invoice" });
    // Every offered price, grouped under its own product.
    expect(made.features.subscription_update.products).toEqual(ask.offered.map((p) => ({ product: `prod_of_${p}`, prices: [p] })));

    const again = fakeStripe({ configs: [{ id: "bpc_old", active: true, metadata: { pmrfp: PLAN_CHANGE_CONFIG } }] });
    await createPlanChange(again as never, sub, ask);
    expect(again.billingPortal.configurations.create).not.toHaveBeenCalled();
    expect(again.billingPortal.configurations.update).toHaveBeenCalledWith("bpc_old", expect.objectContaining({ features: expect.anything() }));
    expect(again.billingPortal.sessions.create.mock.calls[0][0].configuration).toBe("bpc_old");
  });
});
