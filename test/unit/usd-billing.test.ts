import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { MARKETS, US_PRICE_PER_CAD, priceRate } from "@/lib/markets";
import { PRICING } from "@/lib/site";
import { checkoutPricing, planFromPriceId, tradePriceId } from "@/lib/billing/prices";
import { parsePlanIntent, planPrice } from "@/lib/billing/plan-intent";
import { BUILT_IN_PRICES, d1SubscriptionPlan, FEATURED_PRICE_SETTINGS } from "@/lib/stripe/d1-prices";

const env = {
  STRIPE_PRICE_TRADE_PRO_ANNUAL: "price_caAnnual",
  STRIPE_PRICE_TRADE_PRO_MONTHLY: "price_caMonthly",
  STRIPE_PRICE_FEATURED_MONTHLY: "price_caFeaturedMonthly",
  STRIPE_PRICE_FEATURED_ANNUAL: "price_caFeatured",
  STRIPE_PRICE_FEATURED_ANNUAL_LEGACY: "price_caFeatured599",
  STRIPE_PRICE_TRADE_PRO_ANNUAL_USD: "price_usAnnual",
  STRIPE_PRICE_TRADE_PRO_MONTHLY_USD: "price_usMonthly",
  STRIPE_PRICE_FEATURED_MONTHLY_USD: "price_usFeaturedMonthly",
  STRIPE_PRICE_FEATURED_ANNUAL_USD: "price_usFeatured",
};

const LADDER = { proAnnual: 249, proMonthly: 29, featuredMonthly: 129, featuredAnnual: 1290 };

describe("prices: the same numbers in Canada and the U.S.", () => {
  it("Trade Pro is $29 a month or $249 a year, Featured $129 a month or $1,290 a year, in both markets", () => {
    expect(MARKETS.CA.pricing).toEqual(LADDER);
    expect(MARKETS.US.pricing).toEqual(LADDER);
    expect(US_PRICE_PER_CAD).toBe(1);
    expect(PRICING).toMatchObject(LADDER);
  });

  it("U.S. billing is on, so a U.S. visitor sees the list price, not a converted one", () => {
    expect(MARKETS.US.hasNativeStripePrices).toBe(true);
    expect(priceRate(0.7194)).toBe(1);
    expect(priceRate(0.7194, false)).toBe(0.7194);
  });

  it("the plan summary carries the Featured price for the interval asked", () => {
    expect(planPrice("featured", "monthly")).toBe(129);
    expect(planPrice("featured", "annual")).toBe(1290);
    expect(planPrice("pro", "monthly")).toBe(29);
    expect(parsePlanIntent("featured", "monthly")).toMatchObject({ interval: "monthly", priceLabel: "$129 CAD/month" });
    expect(parsePlanIntent("featured", "annual")).toMatchObject({ interval: "annual", priceLabel: "$1,290 CAD/year" });
  });

  it("the old $599 Featured price is typed nowhere in the app", () => {
    for (const f of ["src/lib/site.ts", "src/lib/markets.ts", "src/lib/billing/prices.ts", "src/lib/billing/plan-intent.ts"]) {
      expect(readFileSync(f, "utf8"), f).not.toContain("599");
    }
  });
});

describe("checkout price", () => {
  it("charges a Canadian company in CAD", () => {
    expect(tradePriceId("pro", "annual", "Canada", env, true)).toBe("price_caAnnual");
    expect(tradePriceId("pro", "monthly", null, env, true)).toBe("price_caMonthly");
    expect(tradePriceId("featured", "monthly", "Canada", env, true)).toBe("price_caFeaturedMonthly");
    expect(tradePriceId("featured", "annual", "Canada", env, true)).toBe("price_caFeatured");
  });

  it("keeps a U.S. company on CAD only if U.S. billing is switched off", () => {
    expect(tradePriceId("pro", "annual", "United States", env, false)).toBe("price_caAnnual");
  });

  it("charges a U.S. company in USD", () => {
    expect(tradePriceId("pro", "annual", "United States", env)).toBe("price_usAnnual");
    expect(tradePriceId("pro", "monthly", "USA", env)).toBe("price_usMonthly");
    expect(tradePriceId("featured", "monthly", "US", env)).toBe("price_usFeaturedMonthly");
    expect(tradePriceId("featured", "annual", "united states", env)).toBe("price_usFeatured");
  });

  it("refuses when the exact price is missing: never CAD for a U.S. company, never another plan or interval", () => {
    // A Stripe test key gets no built-in live prices, so a missing setting is a missing price.
    const test = { ...env, STRIPE_SECRET_KEY: "sk_test_x" };
    expect(tradePriceId("pro", "annual", "United States", { ...test, STRIPE_PRICE_TRADE_PRO_ANNUAL_USD: "" })).toBeUndefined();
    expect(tradePriceId("featured", "monthly", "Canada", { ...test, STRIPE_PRICE_FEATURED_MONTHLY: "" })).toBeUndefined();
    expect(tradePriceId("featured", "monthly", "United States", { ...test, STRIPE_PRICE_FEATURED_MONTHLY_USD: undefined })).toBeUndefined();
    expect(tradePriceId("featured", "annual", "Canada", { STRIPE_SECRET_KEY: "sk_test_x", STRIPE_PRICE_FEATURED_ANNUAL_LEGACY: "price_caFeatured599" })).toBeUndefined();
    // Trade Pro in CAD has no built-in price: it is refused on a live server too.
    expect(tradePriceId("pro", "monthly", "Canada", {})).toBeUndefined();
  });
});

describe("built-in live prices (no server setting needed)", () => {
  const OLD_599 = BUILT_IN_PRICES.STRIPE_PRICE_FEATURED_ANNUAL_LEGACY;
  // What the live server holds today: Trade Pro in CAD, and the old $599 id as Featured yearly.
  const server = { STRIPE_PRICE_TRADE_PRO_ANNUAL: "price_caAnnual", STRIPE_PRICE_TRADE_PRO_MONTHLY: "price_caMonthly", STRIPE_PRICE_FEATURED_ANNUAL: OLD_599 };

  it("fills in the Featured and USD prices a server has not set", () => {
    expect(tradePriceId("featured", "monthly", "Canada", server)).toBe(BUILT_IN_PRICES.STRIPE_PRICE_FEATURED_MONTHLY);
    expect(tradePriceId("featured", "monthly", "United States", server)).toBe(BUILT_IN_PRICES.STRIPE_PRICE_FEATURED_MONTHLY_USD);
    expect(tradePriceId("featured", "annual", "United States", server)).toBe(BUILT_IN_PRICES.STRIPE_PRICE_FEATURED_ANNUAL_USD);
    expect(tradePriceId("pro", "monthly", "United States", server)).toBe(BUILT_IN_PRICES.STRIPE_PRICE_TRADE_PRO_MONTHLY_USD);
    expect(tradePriceId("pro", "annual", "United States", server)).toBe(BUILT_IN_PRICES.STRIPE_PRICE_TRADE_PRO_ANNUAL_USD);
    expect(tradePriceId("pro", "annual", "Canada", server)).toBe("price_caAnnual");
  });

  it("never sells Featured yearly at the old $599 price, even where the server still holds that id", () => {
    expect(tradePriceId("featured", "annual", "Canada", server)).toBe(BUILT_IN_PRICES.STRIPE_PRICE_FEATURED_ANNUAL);
    expect(tradePriceId("featured", "annual", "Canada", server)).not.toBe(OLD_599);
  });

  it("a server setting still wins over a built-in price", () => {
    expect(tradePriceId("featured", "monthly", "Canada", { ...server, STRIPE_PRICE_FEATURED_MONTHLY: "price_override" })).toBe("price_override");
  });

  it("the payment writer grants the right plan and amount for each built-in price", () => {
    const plan = (id: string) => d1SubscriptionPlan(id, server);
    expect(plan(BUILT_IN_PRICES.STRIPE_PRICE_FEATURED_MONTHLY)).toEqual({ tier: "featured", amount: "129", currency: "CAD" });
    expect(plan(BUILT_IN_PRICES.STRIPE_PRICE_FEATURED_ANNUAL)).toEqual({ tier: "featured", amount: "1290", currency: "CAD" });
    expect(plan(OLD_599)).toEqual({ tier: "featured", amount: "599", currency: "CAD" });
    expect(plan(BUILT_IN_PRICES.STRIPE_PRICE_FEATURED_MONTHLY_USD)).toEqual({ tier: "featured", amount: "129", currency: "USD" });
    expect(plan(BUILT_IN_PRICES.STRIPE_PRICE_FEATURED_ANNUAL_USD)).toEqual({ tier: "featured", amount: "1290", currency: "USD" });
    expect(plan(BUILT_IN_PRICES.STRIPE_PRICE_TRADE_PRO_MONTHLY_USD)).toEqual({ tier: "pro", amount: "29", currency: "USD" });
    expect(plan(BUILT_IN_PRICES.STRIPE_PRICE_TRADE_PRO_ANNUAL_USD)).toEqual({ tier: "pro", amount: "249", currency: "USD" });
    expect(plan("price_caMonthly")).toEqual({ tier: "pro", amount: "29", currency: "CAD" });
    expect(planFromPriceId(BUILT_IN_PRICES.STRIPE_PRICE_FEATURED_MONTHLY_USD, server)).toEqual({ featured: true, monthly: true });
  });

  it("the seven built-in ids are all different", () => {
    expect(new Set(Object.values(BUILT_IN_PRICES)).size).toBe(7);
  });
});

describe("signed-in billing page", () => {
  it("shows a company the prices its checkout will charge", () => {
    expect(checkoutPricing("Canada")).toEqual({ ...LADDER, currency: "CAD" });
    expect(checkoutPricing("United States")).toEqual({ ...LADDER, currency: "USD" });
    expect(checkoutPricing("United States", false)).toEqual({ ...LADDER, currency: "CAD" });
  });

  it("names a subscription's plan from any of its prices", () => {
    expect(planFromPriceId("price_usFeatured", env)).toEqual({ featured: true, monthly: false });
    expect(planFromPriceId("price_caFeatured", env)).toEqual({ featured: true, monthly: false });
    expect(planFromPriceId("price_caFeaturedMonthly", env)).toEqual({ featured: true, monthly: true });
    expect(planFromPriceId("price_usFeaturedMonthly", env)).toEqual({ featured: true, monthly: true });
    expect(planFromPriceId("price_caFeatured599", env)).toEqual({ featured: true, monthly: false });
    expect(planFromPriceId("price_usMonthly", env)).toEqual({ featured: false, monthly: true });
    expect(planFromPriceId("price_usAnnual", env)).toEqual({ featured: false, monthly: false });
    expect(planFromPriceId(null, env)).toEqual({ featured: false, monthly: false });
    expect(planFromPriceId("", {})).toEqual({ featured: false, monthly: false });
  });
});

describe("billing writer plans", () => {
  it("records each price at the amount and currency the site shows", () => {
    const want: [string, "pro" | "featured", number, "CAD" | "USD"][] = [
      ["price_caAnnual", "pro", MARKETS.CA.pricing.proAnnual, "CAD"],
      ["price_caMonthly", "pro", MARKETS.CA.pricing.proMonthly, "CAD"],
      ["price_caFeaturedMonthly", "featured", MARKETS.CA.pricing.featuredMonthly, "CAD"],
      ["price_caFeatured", "featured", MARKETS.CA.pricing.featuredAnnual, "CAD"],
      ["price_usAnnual", "pro", MARKETS.US.pricing.proAnnual, "USD"],
      ["price_usMonthly", "pro", MARKETS.US.pricing.proMonthly, "USD"],
      ["price_usFeaturedMonthly", "featured", MARKETS.US.pricing.featuredMonthly, "USD"],
      ["price_usFeatured", "featured", MARKETS.US.pricing.featuredAnnual, "USD"],
    ];
    for (const [id, tier, amount, currency] of want) {
      expect(d1SubscriptionPlan(id, env), id).toEqual({ tier, amount: String(amount), currency });
    }
  });

  it("still grants Featured on the retired $599 price", () => {
    expect(d1SubscriptionPlan("price_caFeatured599", env)).toEqual({ tier: "featured", amount: "599", currency: "CAD" });
  });

  it("every Featured price setting grants Featured", () => {
    for (const name of FEATURED_PRICE_SETTINGS) {
      expect(d1SubscriptionPlan(`price_${name}`, { [name]: `price_${name}` })?.tier, name).toBe("featured");
    }
  });

  it("does not match a price id when its setting is unset", () => {
    expect(d1SubscriptionPlan("price_unset", { STRIPE_PRICE_TRADE_PRO_ANNUAL: "price_caAnnual" })).toBeUndefined();
  });
});
