import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Realtor Pro could be switched on from Stripe alone: a price with a lookup key, no server setting.
 * The live billing writer only knows the price in STRIPE_PRICE_REALTOR_ANNUAL. A price found by its
 * key was charged and the plan never started, so on the live site it is not for sale until the
 * setting holds it. The trusted-trades page then shows its email link instead of the button.
 */

const list = vi.hoisted(() => vi.fn());
vi.mock("server-only", () => ({}));
vi.mock("stripe", () => ({ default: class { prices = { list }; } }));

import { d1SubscriptionPlan } from "@/lib/stripe/d1-prices";

/** Loaded fresh each time: the answer is remembered for five minutes. */
const forSale = async () => (await import("@/lib/stripe/server")).realtorPriceId();
/** What the billing writer makes of a price, with the server setting as it stands. */
const planFor = (price: string) => d1SubscriptionPlan(price, { STRIPE_PRICE_REALTOR_ANNUAL: process.env.STRIPE_PRICE_REALTOR_ANNUAL });

beforeEach(() => {
  vi.resetModules();
  list.mockReset().mockResolvedValue({ data: [{ id: "price_foundByKey" }] });
  vi.stubEnv("PMRFP_VPS_LIVE_AUTH", "enabled");
  vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_fixture");
  vi.stubEnv("STRIPE_PRICE_REALTOR_ANNUAL", "");
});
afterEach(() => vi.unstubAllEnvs());

describe("the Realtor Pro price", () => {
  it("is not for sale on the live site when only Stripe knows it: the plan could not start after paying", async () => {
    expect(planFor("price_foundByKey")).toBeUndefined();
    expect(await forSale()).toBeNull();
  });

  it("is for sale there once the server setting holds it, and the billing writer knows that price", async () => {
    vi.stubEnv("STRIPE_PRICE_REALTOR_ANNUAL", "price_realtor");
    expect(await forSale()).toBe("price_realtor");
    expect(planFor("price_realtor")).toMatchObject({ tier: "realtor" });
  });

  it("can still be found by its key off the live server", async () => {
    vi.stubEnv("PMRFP_VPS_LIVE_AUTH", "");
    expect(await forSale()).toBe("price_foundByKey");
  });
});
