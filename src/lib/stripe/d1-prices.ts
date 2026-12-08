export interface D1BillingPrices {
  STRIPE_PRICE_TRADE_PRO_MONTHLY?: string;
  STRIPE_PRICE_TRADE_PRO_ANNUAL?: string;
  STRIPE_PRICE_FEATURED_ANNUAL?: string;
  STRIPE_PRICE_REALTOR_ANNUAL?: string;
  STRIPE_PRICE_SEO_MONTHLY?: string;
  STRIPE_PRICE_SEO_ANNUAL?: string;
  STRIPE_PRICE_TRADE_PRO_MONTHLY_USD?: string;
  STRIPE_PRICE_TRADE_PRO_ANNUAL_USD?: string;
  STRIPE_PRICE_FEATURED_ANNUAL_USD?: string;
}

export function d1LegacySeoPrice(priceId: string, prices: D1BillingPrices) {
  return Boolean(priceId && (priceId === prices.STRIPE_PRICE_SEO_MONTHLY || priceId === prices.STRIPE_PRICE_SEO_ANNUAL));
}

export interface D1SubscriptionPlan {
  tier: "pro" | "featured" | "realtor";
  amount: string;
  currency: "CAD" | "USD";
}

/**
 * The plan a Stripe price grants and what it costs. U.S. amounts match
 * MARKETS.US.pricing (test/unit/usd-billing). An unset price setting never
 * matches, because a Stripe price id is never empty.
 */
export function d1SubscriptionPlan(priceId: string, prices: D1BillingPrices): D1SubscriptionPlan | undefined {
  if (!priceId) return undefined;
  if (priceId === prices.STRIPE_PRICE_TRADE_PRO_MONTHLY) return { tier: "pro", amount: "29", currency: "CAD" };
  if (priceId === prices.STRIPE_PRICE_TRADE_PRO_ANNUAL) return { tier: "pro", amount: "249", currency: "CAD" };
  if (priceId === prices.STRIPE_PRICE_FEATURED_ANNUAL) return { tier: "featured", amount: "599", currency: "CAD" };
  if (priceId === prices.STRIPE_PRICE_REALTOR_ANNUAL) return { tier: "realtor", amount: "249", currency: "CAD" };
  if (priceId === prices.STRIPE_PRICE_TRADE_PRO_MONTHLY_USD) return { tier: "pro", amount: "29", currency: "USD" };
  if (priceId === prices.STRIPE_PRICE_TRADE_PRO_ANNUAL_USD) return { tier: "pro", amount: "249", currency: "USD" };
  if (priceId === prices.STRIPE_PRICE_FEATURED_ANNUAL_USD) return { tier: "featured", amount: "599", currency: "USD" };
  return undefined;
}
