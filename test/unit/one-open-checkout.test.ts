import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A Stripe payment page stays open for a day. Pressing "Activate" twice (two
 * tabs, or Back and again) left two of them for one company, and paying both
 * started two plans that were both billed every month; the billing writer
 * takes the first and refuses the second, after the money is gone. Now the
 * newest page is the only one that can be paid. Synthetic data only.
 */

type Page = { id: string; status: string; mode: string; metadata: Record<string, string> };
const h = vi.hoisted(() => ({
  pages: [] as { id: string; status: string; mode: string; metadata: Record<string, string> }[],
  listFails: false,
  type: "trade_company",
  plan: null as Record<string, unknown> | null,
}));

/** Stripe as far as payment pages go: it keeps them, lists the open ones, and closes one on request. */
const sessions = vi.hoisted(() => ({
  create: vi.fn(async (made: { mode: string; metadata: Record<string, string> }) => {
    const page = { id: `cs_${h.pages.length + 1}`, status: "open", mode: made.mode, metadata: made.metadata };
    h.pages.push(page);
    return { ...page, url: `https://checkout.stripe.com/c/pay/${page.id}` };
  }),
  list: vi.fn(async (q: { status?: string }) => {
    if (h.listFails) throw new Error("not allowed");
    return { data: h.pages.filter((p) => !q.status || p.status === q.status), has_more: false };
  }),
  expire: vi.fn(async (id: string) => {
    const page = h.pages.find((p) => p.id === id);
    if (page?.status !== "open") throw new Error("Only Checkout Sessions with a status in [\"open\"] can be expired.");
    page.status = "expired";
    return page;
  }),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/stripe/server", () => ({
  getStripe: () => ({ checkout: { sessions } }),
  isStripeConfigured: () => true,
  realtorPriceId: async () => "price_realtor",
  SITE_URL: "https://pmrfp.com",
}));
vi.mock("@/lib/analytics", async (original) => ({
  ...(await original<typeof import("@/lib/analytics")>()),
  trackEvent: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("@/lib/rate-limit", () => ({ checkRateLimit: async () => null, rateLimitResponse: vi.fn() }));
vi.mock("@/lib/access/access", () => ({ getSession: async () => session() }));
vi.mock("@/lib/billing/current-subscription", () => ({ currentSubscription: async () => h.plan }));

vi.mock("@/lib/visitor-geo.server", () => ({ getVisitorCountry: async () => ({ country: "CA" }) }));

import type { SessionContext } from "@/lib/access/access";
import { POST } from "@/app/api/stripe/checkout/route";
import { POST as intelPost } from "@/app/api/stripe/intel-checkout/route";
import { createTradeCheckout } from "@/lib/billing/checkout";
import { INTEL_PRODUCT } from "@/lib/intel/pricing";

const session = () => ({
  userId: "u1",
  organization: { id: "org-1", organization_type: h.type, status: "active", country: "Canada" },
  profile: { primary_role: "trade", email: "checkout@example.invalid" },
}) as unknown as SessionContext;
const press = (plan: "pro" | "featured" = "pro") => createTradeCheckout(session(), { plan, interval: "annual" }, "api");
const open = () => h.pages.filter((p) => p.status === "open").map((p) => p.id);
const page = (id: string, metadata: Record<string, string>, mode = "subscription"): Page => ({ id, status: "open", mode, metadata });

beforeEach(() => {
  h.pages = [];
  h.listFails = false;
  h.type = "trade_company";
  h.plan = null;
  for (const call of Object.values(sessions)) call.mockClear();
  vi.stubEnv("STRIPE_PRICE_TRADE_PRO_ANNUAL", "price_annual");
  vi.stubEnv("STRIPE_PRICE_FEATURED_ANNUAL", "price_featured");
});
afterEach(() => vi.unstubAllEnvs());

describe("two payment pages for one company", () => {
  it("the first one closes when the second opens, whichever plan each was for", async () => {
    expect((await press()).ok).toBe(true);
    expect(open()).toEqual(["cs_1"]);
    expect(await press("featured")).toEqual({ ok: true, url: "https://checkout.stripe.com/c/pay/cs_2" });
    expect(open()).toEqual(["cs_2"]);
  });

  it("so does an earlier Realtor Pro page", async () => {
    h.type = "property_manager";
    const buy = () => POST(new Request("https://pmrfp.com/api/stripe/checkout", { method: "POST", body: JSON.stringify({ plan: "realtor" }) }));
    expect((await buy()).status).toBe(200);
    expect(await (await buy()).json()).toEqual({ url: "https://checkout.stripe.com/c/pay/cs_2" });
    expect(open()).toEqual(["cs_2"]);
  });

  it("so does an earlier Award Intelligence page, which is its own plan: the Trade Pro page stays", async () => {
    vi.stubEnv("INTEL_CHECKOUT_ENABLED", "true");
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_fixture");
    vi.stubEnv("STRIPE_PRICE_INTEL_MONTHLY_CAD", "price_intel");
    const buy = () => intelPost(new Request("https://pmrfp.com/api/stripe/intel-checkout", { method: "POST", body: new URLSearchParams({ interval: "monthly" }) }));
    await press();
    await buy();
    expect((await buy()).headers.get("location")).toBe("https://checkout.stripe.com/c/pay/cs_3");
    expect(open()).toEqual(["cs_1", "cs_3"]);
  });

  it("leaves other companies' pages and the other things we sell alone", async () => {
    h.pages = [
      page("cs_other", { organization_id: "org-2", plan: "pro" }),
      page("cs_intel", { organization_id: "org-1", product: INTEL_PRODUCT }),
      page("cs_founding", { organization_id: "org-1", product: "founding_500" }, "payment"),
      page("cs_ad", { product: "supplier_ad", advertiser_id: "a1" }),
    ];
    await press();
    expect(sessions.expire).not.toHaveBeenCalled();
    expect(open()).toEqual(["cs_other", "cs_intel", "cs_founding", "cs_ad", "cs_5"]);
  });

  it("stops when the first page can't be closed: it may have just been paid", async () => {
    await press();
    sessions.expire.mockRejectedValueOnce(new Error("Only Checkout Sessions with a status in [\"open\"] can be expired."));
    expect(await press()).toEqual({ ok: false, reason: "stripe_error" });
    expect(sessions.create).toHaveBeenCalledTimes(1);
  });

  it("still sells when Stripe won't list the open pages", async () => {
    h.listFails = true;
    expect(await press()).toEqual({ ok: true, url: "https://checkout.stripe.com/c/pay/cs_1" });
  });
});

describe("a pay button pressed by a member whose card failed", () => {
  it.each(["past_due", "unpaid"])("leads to the page that fixes the card, never to a second plan (%s)", async (status) => {
    h.plan = { status, stripe_customer_id: "cus_1", stripe_subscription_id: "sub_1", stripe_price_id: "price_annual" };
    for (const plan of ["pro", "featured"] as const) expect(await press(plan)).toEqual({ ok: true, url: "/dashboard/billing" });
    expect(sessions.create).not.toHaveBeenCalled();
  });
});
