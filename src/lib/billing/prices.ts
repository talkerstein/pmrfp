import { MARKETS, marketForCountry } from "@/lib/markets";
import type { PlanId, PlanInterval } from "@/lib/billing/plan-intent";

/**
 * The Stripe price a company's checkout uses. Featured is annual only.
 * A U.S. company pays the USD price once U.S. billing is on
 * (MARKETS.US.hasNativeStripePrices); a missing USD price returns undefined
 * ("plan unavailable") instead of charging CAD next to a USD price on the page.
 */
export function tradePriceId(
  plan: PlanId,
  interval: PlanInterval,
  country: string | null | undefined,
  env: Record<string, string | undefined> = process.env,
  usdBilling: boolean = MARKETS.US.hasNativeStripePrices,
): string | undefined {
  const name = plan === "featured" ? "STRIPE_PRICE_FEATURED_ANNUAL"
    : interval === "monthly" ? "STRIPE_PRICE_TRADE_PRO_MONTHLY" : "STRIPE_PRICE_TRADE_PRO_ANNUAL";
  const usd = usdBilling && marketForCountry(country).code === "US";
  return env[usd ? `${name}_USD` : name] || undefined;
}

export interface CheckoutPricing {
  proAnnual: number;
  proMonthly: number;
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

/** Which plan a subscription's Stripe price is, counting the USD prices as their CAD twins. */
export function planFromPriceId(
  priceId: string | null | undefined,
  env: Record<string, string | undefined> = process.env,
): { featured: boolean; monthly: boolean } {
  const is = (name: string) => !!priceId && (priceId === env[name] || priceId === env[`${name}_USD`]);
  return { featured: is("STRIPE_PRICE_FEATURED_ANNUAL"), monthly: is("STRIPE_PRICE_TRADE_PRO_MONTHLY") };
}
