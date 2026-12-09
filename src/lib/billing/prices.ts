import { MARKETS, marketForCountry } from "@/lib/markets";
import type { PlanId, PlanInterval } from "@/lib/billing/plan-intent";
import { FEATURED_PRICE_SETTINGS, MONTHLY_PRICE_SETTINGS, withBuiltInPrices } from "@/lib/stripe/d1-prices";

/**
 * The Stripe price a company's checkout uses. Trade Pro and Featured each have
 * a monthly and a yearly price. A U.S. company pays the USD price while U.S.
 * billing is on (MARKETS.US.hasNativeStripePrices). A missing price returns
 * undefined ("plan unavailable"): never another plan's price, never the other
 * interval, never CAD next to a USD price on the page.
 */
export function tradePriceId(
  plan: PlanId,
  interval: PlanInterval,
  country: string | null | undefined,
  env: Record<string, string | undefined> = process.env,
  usdBilling: boolean = MARKETS.US.hasNativeStripePrices,
): string | undefined {
  const name = `STRIPE_PRICE_${plan === "featured" ? "FEATURED" : "TRADE_PRO"}_${interval === "monthly" ? "MONTHLY" : "ANNUAL"}`;
  const usd = usdBilling && marketForCountry(country).code === "US";
  return withBuiltInPrices(env)[usd ? `${name}_USD` : name] || undefined;
}

export interface CheckoutPricing {
  proAnnual: number;
  proMonthly: number;
  featuredMonthly: number;
  featuredAnnual: number;
  currency: "CAD" | "USD";
}

/** The prices a company's own checkout charges, for the signed-in billing page. */
export function checkoutPricing(
  country: string | null | undefined,
  usdBilling: boolean = MARKETS.US.hasNativeStripePrices,
): CheckoutPricing {
  const market = usdBilling && marketForCountry(country).code === "US" ? MARKETS.US : MARKETS.CA;
  return { ...market.pricing, currency: market.currency };
}

/** Which plan a subscription's Stripe price is: Featured or not, billed monthly or yearly. */
export function planFromPriceId(
  priceId: string | null | undefined,
  env: Record<string, string | undefined> = process.env,
): { featured: boolean; monthly: boolean } {
  const prices = withBuiltInPrices(env);
  const among = (names: readonly string[]) => !!priceId && names.some((n) => priceId === prices[n]);
  return { featured: among(FEATURED_PRICE_SETTINGS), monthly: among(MONTHLY_PRICE_SETTINGS) };
}
