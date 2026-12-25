import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The one door to Stripe's own page (card, receipts, cancel). It opens for
 * every company Stripe has billed here: while the plan runs, when its card
 * failed, and after it ended. Whoever used it lands back on the page the
 * button was on; Realtor Pro is managed on the trusted trades page, which is
 * not the trade dashboard. Synthetic data only.
 */

const h = vi.hoisted(() => ({
  row: null as Record<string, unknown> | null,
  type: "trade_company",
  create: vi.fn(),
  settings: { list: vi.fn(), create: vi.fn() },
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/access/access", () => ({
  getSession: async () => ({ userId: "u1", profile: {}, organization: { id: "org-1", organization_type: h.type } }),
}));
vi.mock("@/lib/d1/staging-config", () => ({ isVpsLiveCustomerAuth: () => true, matchesCustomerOrigin: () => true }));
vi.mock("@/lib/d1/vps-billing-account", () => ({ readVpsBillingAccount: async () => h.row }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/stripe/server", () => ({
  isStripeConfigured: () => true,
  getStripe: () => ({ billingPortal: { sessions: { create: h.create }, configurations: h.settings } }),
  SITE_URL: "https://pmrfp.com",
}));

import Stripe from "stripe";
import { POST } from "@/app/api/stripe/portal/route";
import { POST as INTEL } from "@/app/api/stripe/intel-portal/route";

const press = async (body?: string) => {
  const answer = await POST(new Request("https://pmrfp.com/api/stripe/portal", { method: "POST", body }));
  return { status: answer.status, ...(await answer.json()) };
};
/** The same button for Award Intelligence, on its own page: a form that leads straight there. */
const pressIntel = async () => (await INTEL(new Request("https://pmrfp.com/api/stripe/intel-portal", { method: "POST", body: new URLSearchParams({ lang: "fr" }) }))).headers.get("location");

const PAGE = "https://billing.stripe.com/p/session/fixture";
const refusal = (more: object) => new Stripe.errors.StripeInvalidRequestError({ message: "synthetic refusal", ...more } as ConstructorParameters<typeof Stripe.errors.StripeInvalidRequestError>[0]);

beforeEach(() => {
  vi.stubEnv("STRIPE_SECRET_KEY", "sk_live_fixture");
  h.type = "trade_company";
  h.row = { status: "active", stripe_customer_id: "cus_fixture", stripe_subscription_id: "sub_fixture" };
  h.create.mockReset().mockResolvedValue({ url: PAGE });
  h.settings.list.mockReset().mockResolvedValue({ data: [{ id: "bpc_other", metadata: { pmrfp: "plan-change-v1" } }] });
  h.settings.create.mockReset().mockResolvedValue({ id: "bpc_ours" });
});
afterEach(() => vi.unstubAllEnvs());

describe("Stripe's page for a member", () => {
  it.each(["active", "past_due", "unpaid", "canceled"])("opens while the plan is %s", async (status) => {
    h.row = { ...h.row, status };
    expect(await press()).toEqual({ status: 200, url: "https://billing.stripe.com/p/session/fixture" });
    expect(h.create).toHaveBeenCalledExactlyOnceWith({ customer: "cus_fixture", return_url: "https://pmrfp.com/dashboard/billing" });
  });

  it.each(["property_manager", "owner"])("brings a buyer (%s) back to the page Realtor Pro is managed on", async (type) => {
    h.type = type;
    await press();
    expect(h.create).toHaveBeenCalledExactlyOnceWith({ customer: "cus_fixture", return_url: "https://pmrfp.com/pm-dashboard/saved-vendors" });
  });

  it.each([['{"lang":"fr"}', "/fr/dashboard/billing"], ['{"lang":"es"}', "/es/dashboard/billing"], ['{"lang":"//evil.example"}', "/dashboard/billing"], ["not json", "/dashboard/billing"]])(
    "brings them back in the language of the page they left (%s)", async (body, path) => {
      await press(body);
      expect(h.create).toHaveBeenCalledExactlyOnceWith({ customer: "cus_fixture", return_url: `https://pmrfp.com${path}` });
    });

  it("is not opened for a company Stripe has never billed, or one that paid once for life", async () => {
    h.row = null;
    expect((await press()).status).toBe(400);
    h.row = { status: "active", stripe_customer_id: "cus_fixture", stripe_subscription_id: "lifetime_cs_live_1" };
    expect((await press()).status).toBe(400);
    expect(h.create).not.toHaveBeenCalled();
  });
});

// Stripe shows its page with the settings saved in its dashboard, and refuses when nobody saved any in live mode.
describe("when Stripe has no saved settings for its page", () => {
  beforeEach(() => void h.create.mockRejectedValueOnce(refusal({})));

  it.each([["a member's plan", press, "https://pmrfp.com/dashboard/billing"], ["Award Intelligence", pressIntel, "https://pmrfp.com/fr/intel"]] as const)(
    "%s opens it with ours: card, receipts, and a cancel that keeps the paid period", async (_, open, return_url) => {
      expect(JSON.stringify(await open())).toContain(PAGE);
      expect(h.settings.create).toHaveBeenCalledExactlyOnceWith({
        features: { payment_method_update: { enabled: true }, invoice_history: { enabled: true }, subscription_cancel: { enabled: true, mode: "at_period_end" } },
        metadata: { pmrfp: "manage-billing-v1" },
      });
      expect(h.create).toHaveBeenLastCalledWith({ customer: "cus_fixture", return_url, configuration: "bpc_ours" });
    });

  it("makes ours once and uses it from then on", async () => {
    h.settings.list.mockResolvedValue({ data: [{ id: "bpc_other", metadata: {} }, { id: "bpc_before", metadata: { pmrfp: "manage-billing-v1" } }] });
    expect((await press()).url).toBe(PAGE);
    expect(h.settings.create).not.toHaveBeenCalled();
    expect(h.create).toHaveBeenLastCalledWith(expect.objectContaining({ configuration: "bpc_before" }));
  });
});

it.each([
  ["Stripe doesn't know the customer", refusal({ code: "resource_missing", param: "customer" })],
  ["Stripe can't be reached", new Stripe.errors.StripeConnectionError({ message: "synthetic outage" } as ConstructorParameters<typeof Stripe.errors.StripeConnectionError>[0])],
])("changes nothing at Stripe when %s", async (_, trouble) => {
  h.create.mockRejectedValue(trouble);
  await expect(press()).rejects.toBe(trouble);
  expect(await pressIntel()).toBe("https://pmrfp.com/fr/intel?checkout=portal");
  expect(h.settings.create).not.toHaveBeenCalled();
});
