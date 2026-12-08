import { describe, expect, it } from "vitest";
import { MARKETS, US_PRICE_PER_CAD, priceRate } from "@/lib/markets";
import { checkoutPricing, planFromPriceId, tradePriceId } from "@/lib/billing/prices";
import { d1SubscriptionPlan } from "@/lib/stripe/d1-prices";

const env = {
  STRIPE_PRICE_TRADE_PRO_ANNUAL: "price_caAnnual",
  STRIPE_PRICE_TRADE_PRO_MONTHLY: "price_caMonthly",
  STRIPE_PRICE_FEATURED_ANNUAL: "price_caFeatured",
  STRIPE_PRICE_TRADE_PRO_ANNUAL_USD: "price_usAnnual",
  STRIPE_PRICE_TRADE_PRO_MONTHLY_USD: "price_usMonthly",
  STRIPE_PRICE_FEATURED_ANNUAL_USD: "price_usFeatured",
};

describe("U.S. prices", () => {
  it("are the Canadian ladder times one fixed rate, so every derived amount on the page matches the charge", () => {
    const ca = MARKETS.CA.pricing;
    const us = MARKETS.US.pricing;
    expect(us).toEqual({
      proAnnual: Math.round(ca.proAnnual * US_PRICE_PER_CAD),
      proMonthly: Math.round(ca.proMonthly * US_PRICE_PER_CAD),
      featuredAnnual: Math.round(ca.featuredAnnual * US_PRICE_PER_CAD),
    });
    expect(us).toEqual({ proAnnual: 199, proMonthly: 23, featuredAnnual: 479 });
  });

  it("show today's rate while U.S. billing is off, and the fixed U.S. rate once it is on", () => {
    expect(priceRate(0.7194, false)).toBe(0.7194);
    expect(priceRate(0.7194, true)).toBe(US_PRICE_PER_CAD);
  });

  it("are off until the USD Stripe prices exist", () => {
    expect(MARKETS.US.hasNativeStripePrices).toBe(false);
  });
});

describe("checkout price", () => {
  it("charges a Canadian company in CAD, whether or not U.S. billing is on", () => {
    expect(tradePriceId("pro", "annual", "Canada", env, true)).toBe("price_caAnnual");
    expect(tradePriceId("pro", "monthly", null, env, true)).toBe("price_caMonthly");
    expect(tradePriceId("featured", "monthly", "Canada", env, true)).toBe("price_caFeatured");
  });

  it("keeps a U.S. company on CAD while U.S. billing is off", () => {
    expect(tradePriceId("pro", "annual", "United States", env, false)).toBe("price_caAnnual");
  });

  it("charges a U.S. company in USD once U.S. billing is on", () => {
    expect(tradePriceId("pro", "annual", "United States", env, true)).toBe("price_usAnnual");
    expect(tradePriceId("pro", "monthly", "USA", env, true)).toBe("price_usMonthly");
    expect(tradePriceId("featured", "annual", "united states", env, true)).toBe("price_usFeatured");
  });

  it("never falls back to CAD for a U.S. company when a USD price is missing", () => {
    expect(tradePriceId("pro", "annual", "United States", { ...env, STRIPE_PRICE_TRADE_PRO_ANNUAL_USD: "" }, true))
      .toBeUndefined();
  });
});

describe("signed-in billing page", () => {
  it("shows a company the prices its checkout will charge", () => {
    expect(checkoutPricing("Canada", true)).toEqual({ proAnnual: 249, proMonthly: 29, featuredAnnual: 599, currency: "CAD" });
    expect(checkoutPricing("United States", false)).toEqual({ proAnnual: 249, proMonthly: 29, featuredAnnual: 599, currency: "CAD" });
    expect(checkoutPricing("United States", true)).toEqual({ proAnnual: 199, proMonthly: 23, featuredAnnual: 479, currency: "USD" });
  });

  it("names a USD subscription's plan the same as its CAD twin", () => {
    expect(planFromPriceId("price_usFeatured", env)).toEqual({ featured: true, monthly: false });
    expect(planFromPriceId("price_caFeatured", env)).toEqual({ featured: true, monthly: false });
    expect(planFromPriceId("price_usMonthly", env)).toEqual({ featured: false, monthly: true });
    expect(planFromPriceId("price_usAnnual", env)).toEqual({ featured: false, monthly: false });
    expect(planFromPriceId(null, env)).toEqual({ featured: false, monthly: false });
  });
});

describe("billing writer plans", () => {
  it("records each USD price at its U.S. amount and currency", () => {
    expect(d1SubscriptionPlan("price_usAnnual", env)).toEqual({ tier: "pro", amount: "199", currency: "USD" });
    expect(d1SubscriptionPlan("price_usMonthly", env)).toEqual({ tier: "pro", amount: "23", currency: "USD" });
    expect(d1SubscriptionPlan("price_usFeatured", env)).toEqual({ tier: "featured", amount: "479", currency: "USD" });
  });

  it("keeps the Canadian prices in CAD", () => {
    expect(d1SubscriptionPlan("price_caAnnual", env)).toEqual({ tier: "pro", amount: "249", currency: "CAD" });
    expect(d1SubscriptionPlan("price_caFeatured", env)).toEqual({ tier: "featured", amount: "599", currency: "CAD" });
  });

  it("matches the U.S. amounts the site shows", () => {
    const us = MARKETS.US.pricing;
    expect(d1SubscriptionPlan("price_usAnnual", env)?.amount).toBe(String(us.proAnnual));
    expect(d1SubscriptionPlan("price_usMonthly", env)?.amount).toBe(String(us.proMonthly));
    expect(d1SubscriptionPlan("price_usFeatured", env)?.amount).toBe(String(us.featuredAnnual));
  });

  it("does not match a price id when its USD setting is unset", () => {
    expect(d1SubscriptionPlan("price_unset", { STRIPE_PRICE_TRADE_PRO_ANNUAL: "price_caAnnual" })).toBeUndefined();
  });
});
