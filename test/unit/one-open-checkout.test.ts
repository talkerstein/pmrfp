import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A Stripe payment page stays open for a day. Pressing "Activate" twice (two
 * tabs, or Back and again) left two of them for one company, and paying both
 * started two plans that were both billed every month; the billing writer
 * takes the first and refuses the second, after the money is gone. Now there
 * is one page to pay on: the same plan gives back the page that is already
 * open, another plan closes it first. Synthetic data only.
 */

type Page = { id: string; status: string; mode: string; metadata: Record<string, string>; url: string; expires_at: number };
const h = vi.hoisted(() => ({
  pages: [] as { id: string; status: string; mode: string; metadata: Record<string, string>; url: string; expires_at: number }[],
  listFails: false,
  live: false,
  user: "u1",
  type: "trade_company",
  plan: null as Record<string, unknown> | null,
}));

/** Stripe as far as payment pages go: it keeps them, lists the open ones, and closes one on request. */
const sessions = vi.hoisted(() => ({
  create: vi.fn(async (made: { mode: string; metadata: Record<string, string> }) => {
    const id = `cs_${h.pages.length + 1}`;
    const page = { id, status: "open", mode: made.mode, metadata: made.metadata, url: `https://checkout.stripe.com/c/pay/${id}`, expires_at: Date.now() / 1000 + 86_400 };
    h.pages.push(page);
    return page;
  }),
  list: vi.fn(async (q: { status?: string }) => {
    if (h.listFails) throw new Error("not allowed");
    return { data: h.pages.filter((p) => !q.status || p.status === q.status), has_more: false };
  }),
  retrieve: vi.fn(async (id: string) => h.pages.find((p) => p.id === id)),
  expire: vi.fn(async (id: string) => {
    const page = h.pages.find((p) => p.id === id);
    if (page?.status !== "open") throw new Error("Only Checkout Sessions with a status in [\"open\"] can be expired.");
    page.status = "expired";
    return page;
  }),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/stripe/server", () => ({
  getStripe: () => ({
    checkout: { sessions },
    billingPortal: { sessions: { create: async (ask: { customer: string }) => ({ url: `https://billing.stripe.com/p/session/${ask.customer}` }) } },
  }),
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
vi.mock("@/lib/d1/vps-billing-account", () => ({ readVpsBillingAccount: async () => h.plan }));
vi.mock("@/lib/d1/staging-config", async (original) => ({
  ...(await original<typeof import("@/lib/d1/staging-config")>()),
  isVpsLiveCustomerAuth: () => h.live,
}));
vi.mock("@/lib/visitor-geo.server", () => ({ getVisitorCountry: async () => ({ country: "CA" }) }));

import type { SessionContext } from "@/lib/access/access";
import { POST } from "@/app/api/stripe/checkout/route";
import { POST as intelPost } from "@/app/api/stripe/intel-checkout/route";
import { createTradeCheckout } from "@/lib/billing/checkout";
import { INTEL_PRODUCT } from "@/lib/intel/pricing";

const session = () => ({
  userId: h.user,
  organization: { id: "org-1", organization_type: h.type, status: "active", country: "Canada" },
  profile: { primary_role: "trade", email: "checkout@example.invalid" },
}) as unknown as SessionContext;
const press = (plan: "pro" | "featured" = "pro", interval: "annual" | "monthly" = "annual") => createTradeCheckout(session(), { plan, interval }, "api");
const pressRealtor = async () => {
  h.type = "property_manager";
  return (await (await POST(new Request("https://pmrfp.com/api/stripe/checkout", { method: "POST", body: JSON.stringify({ plan: "realtor" }) }))).json()).url;
};
const pressIntel = async (lang = "en") => (await intelPost(new Request("https://pmrfp.com/api/stripe/intel-checkout", { method: "POST", body: new URLSearchParams({ interval: "monthly", lang }) }))).headers.get("location");
const at = (id: string) => `https://checkout.stripe.com/c/pay/${id}`;
const open = () => h.pages.filter((p) => p.status === "open").map((p) => p.id);
const page = (id: string, metadata: Record<string, string>, mode = "subscription"): Page => ({ id, status: "open", mode, metadata, url: at(id), expires_at: Date.now() / 1000 + 86_400 });

beforeEach(() => {
  Object.assign(h, { pages: [], listFails: false, live: false, user: "u1", type: "trade_company", plan: null });
  for (const call of Object.values(sessions)) call.mockClear();
  vi.stubEnv("STRIPE_PRICE_TRADE_PRO_ANNUAL", "price_annual");
  vi.stubEnv("STRIPE_PRICE_TRADE_PRO_MONTHLY", "price_monthly");
  vi.stubEnv("STRIPE_PRICE_FEATURED_ANNUAL", "price_featured");
  vi.stubEnv("INTEL_CHECKOUT_ENABLED", "true");
  vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_fixture");
  vi.stubEnv("STRIPE_PRICE_INTEL_MONTHLY_CAD", "price_intel");
});
afterEach(() => vi.unstubAllEnvs());

describe("two payment pages for one company", () => {
  // Someone who presses twice may already be on the first page: closing it would lose the sale.
  it.each([
    ["Trade Pro", async () => { const made = await press(); return made.ok && made.url; }],
    ["Realtor Pro", pressRealtor],
    ["Award Intelligence", () => pressIntel()],
  ])("%s pressed again gives back the page that is already open", async (_, buy) => {
    expect(await buy()).toBe(at("cs_1"));
    expect(await buy()).toBe(at("cs_1"));
    expect(open()).toEqual(["cs_1"]);
    expect(sessions.create).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["for another plan", () => press("featured")],
    ["to pay by the month instead", () => press("pro", "monthly")],
    ["after the price changed", () => { vi.stubEnv("STRIPE_PRICE_TRADE_PRO_ANNUAL", "price_new"); return press(); }],
    ["by a colleague, who gets their own receipt", () => { h.user = "u2"; return press(); }],
    ["a day later, minutes before the first runs out", () => { h.pages[0].expires_at = Date.now() / 1000 + 300; return press(); }],
  ])("the first page closes when the next one is %s", async (_, next) => {
    await press();
    expect(await next()).toEqual({ ok: true, url: at("cs_2") });
    expect(open()).toEqual(["cs_2"]);
  });

  it("Award Intelligence in another language gets a page of its own: the way back is part of it", async () => {
    await pressIntel("fr");
    expect(await pressIntel("en")).toBe(at("cs_2"));
    expect(open()).toEqual(["cs_2"]);
  });

  it("a double click on another plan opens it, though only one of the two could close the first page", async () => {
    await press();
    expect(await Promise.all([press("featured"), press("featured")])).toEqual([{ ok: true, url: at("cs_2") }, { ok: true, url: at("cs_3") }]);
    expect(h.pages[0].status).toBe("expired");
  });

  it("stops when the first page was just paid", async () => {
    await press();
    sessions.expire.mockImplementationOnce(async (id) => {
      h.pages.find((p) => p.id === id)!.status = "complete";
      throw new Error("Only Checkout Sessions with a status in [\"open\"] can be expired.");
    });
    expect(await press("featured")).toEqual({ ok: false, reason: "stripe_error" });
    expect(sessions.create).toHaveBeenCalledTimes(1);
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

  it("still sells when Stripe won't list the open pages", async () => {
    h.listFails = true;
    expect(await press()).toEqual({ ok: true, url: at("cs_1") });
  });
});

describe("a pay button pressed by a member whose card failed", () => {
  it.each(["past_due", "unpaid"])("leads to the page that fixes the card, never to a second plan (%s)", async (status) => {
    h.plan = { status, stripe_customer_id: "cus_1", stripe_subscription_id: "sub_1", stripe_price_id: "price_annual" };
    for (const plan of ["pro", "featured"] as const) expect(await press(plan)).toEqual({ ok: true, url: "/dashboard/billing" });
    h.live = true;
    expect(await pressIntel()).toBe("https://billing.stripe.com/p/session/cus_1");
    expect(sessions.create).not.toHaveBeenCalled();
  });

  it("Award Intelligence can be bought again once it has ended", async () => {
    h.live = true;
    h.plan = { status: "canceled", stripe_customer_id: "cus_1", stripe_subscription_id: "sub_1" };
    expect(await pressIntel()).toBe(at("cs_1"));
  });
});
