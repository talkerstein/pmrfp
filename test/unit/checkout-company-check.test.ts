import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Stripe charges first, and the plan is written after. The live billing writer
 * refuses some companies (taken off the site, a sample, an unpaid plan still
 * open), and until Dec 24, 2026 nothing asked it before the card was charged:
 * a company that had cancelled could pay again and never get Pro. Every
 * checkout that needs a company now asks first. Synthetic data only.
 */

const h = vi.hoisted(() => ({
  create: vi.fn(),
  canStart: vi.fn(),
  session: null as unknown,
  events: [] as { name: string; props: Record<string, unknown> }[],
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/access/access", () => ({ getSession: async () => h.session }));
vi.mock("@/lib/analytics", async (original) => ({
  ...(await original<typeof import("@/lib/analytics")>()),
  trackEvent: vi.fn(async (name: string, props: Record<string, unknown>) => void h.events.push({ name, props })),
}));
vi.mock("@/lib/rate-limit", () => ({ checkRateLimit: async () => null, rateLimitResponse: vi.fn() }));
vi.mock("@/lib/stripe/server", () => ({
  getStripe: () => ({ checkout: { sessions: { create: h.create } } }),
  isStripeConfigured: () => true,
  realtorPriceId: async () => "price_realtor",
  SITE_URL: "https://pmrfp.com",
}));
vi.mock("@/lib/billing/current-subscription", () => ({ currentSubscription: async () => null }));
vi.mock("@/lib/d1/http-binding", () => ({ vpsAppDatabase: () => "live database" }));
vi.mock("@/lib/founding/server", () => ({ countLifetimeOrgs: async () => 3, isOrgLifetime: async () => false }));
vi.mock("@/lib/visitor-geo.server", () => ({ getVisitorCountry: async () => ({ country: "CA", province: null }) }));
vi.mock("../../workers/d1-api/stripe-subscription", () => ({ canStartPlan: h.canStart }));

import { createTradeCheckout } from "@/lib/billing/checkout";
import { checkoutFailureMessage } from "@/lib/billing/checkout-flow";
import { POST as stripeCheckout } from "@/app/api/stripe/checkout/route";
import { POST as foundingCheckout } from "@/app/api/founding/checkout/route";
import { POST as intelCheckout } from "@/app/api/stripe/intel-checkout/route";

const member = (type = "trade_company", status = "active") => ({
  userId: "u1",
  profile: { primary_role: "trade", email: "pat@example.com" },
  organization: { id: "org-1", organization_type: type, status, country: "Canada" },
});
const post = (body: object) => new Request("https://pmrfp.com/api/x", { method: "POST", body: JSON.stringify(body) });
const intelForm = () => {
  const form = new FormData();
  form.set("interval", "monthly");
  return new Request("https://pmrfp.com/api/stripe/intel-checkout", { method: "POST", body: form });
};

beforeEach(() => {
  vi.stubEnv("PMRFP_VPS_LIVE_AUTH", "enabled");
  vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_fixture");
  vi.stubEnv("STRIPE_PRICE_TRADE_PRO_MONTHLY", "price_monthly");
  vi.stubEnv("INTEL_CHECKOUT_ENABLED", "1");
  vi.stubEnv("STRIPE_PRICE_INTEL_MONTHLY_CAD", "price_intel");
  h.session = member();
  h.events = [];
  h.canStart.mockReset().mockResolvedValue(true);
  h.create.mockReset().mockResolvedValue({ url: "https://checkout.stripe.com/c/pay/1" });
});
afterEach(() => vi.unstubAllEnvs());

describe("Trade Pro and Featured", () => {
  const buy = () => createTradeCheckout(h.session as never, { plan: "pro", interval: "monthly" }, "api");

  it("asks the billing writer's own rule about this company, person and plan, then opens Stripe", async () => {
    expect(await buy()).toEqual({ ok: true, url: "https://checkout.stripe.com/c/pay/1" });
    expect(h.canStart).toHaveBeenCalledExactlyOnceWith("live database", { organizationId: "org-1", userId: "u1", tier: "pro" });
  });

  it("never opens Stripe for a company the writer would refuse, and leaves a trace", async () => {
    h.canStart.mockResolvedValue(false);
    expect(await buy()).toEqual({ ok: false, reason: "company_unavailable" });
    expect(h.create).not.toHaveBeenCalled();
    expect(h.events).toEqual([{ name: "checkout_failed", props: { plan: "pro", interval: "monthly", reason: "company_unavailable", where: "api" } }]);
  });

  it("never opens Stripe when the question could not be answered", async () => {
    h.canStart.mockRejectedValue(new Error("database is away"));
    expect(await buy()).toEqual({ ok: false, reason: "stripe_error" });
    expect(h.create).not.toHaveBeenCalled();
  });

  it("tells the member that nothing was charged and who to write to", () => {
    const { status, error } = checkoutFailureMessage("company_unavailable");
    expect(status).toBe(409);
    expect(error).toMatch(/nothing was charged/i);
    expect(error).toContain("info@pmrfp.com");
  });
});

describe("the other plans that need a company", () => {
  it("Realtor Pro asks the same question", async () => {
    h.session = member("real_estate_agent");
    expect((await stripeCheckout(post({ plan: "realtor" }))).status).toBe(200);
    expect(h.canStart).toHaveBeenLastCalledWith("live database", { organizationId: "org-1", userId: "u1", tier: "realtor" });
    h.create.mockClear();
    h.canStart.mockResolvedValue(false);
    const refused = await stripeCheckout(post({ plan: "realtor" }));
    expect(refused.status).toBe(409);
    expect((await refused.json()).error).toMatch(/nothing was charged/i);
    expect(h.create).not.toHaveBeenCalled();
  });

  it("lifetime Pro is not sold to a company that is off the site", async () => {
    expect((await foundingCheckout(post({ market: "CA" }))).status).toBe(200);
    h.create.mockClear();
    h.session = member("trade_company", "suspended");
    const refused = await foundingCheckout(post({ market: "CA" }));
    expect(refused.status).toBe(409);
    expect((await refused.json()).error).toMatch(/nothing was charged/i);
    expect(h.create).not.toHaveBeenCalled();
  });

  it("neither is Award Intelligence", async () => {
    expect((await intelCheckout(intelForm())).headers.get("location")).toBe("https://checkout.stripe.com/c/pay/1");
    h.create.mockClear();
    h.session = member("trade_company", "suspended");
    expect((await intelCheckout(intelForm())).headers.get("location")).toContain("/intel?checkout=error");
    expect(h.create).not.toHaveBeenCalled();
  });
});
