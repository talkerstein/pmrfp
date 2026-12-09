import { PRICING } from "@/lib/site";

/**
 * Purchase intent carried from a pricing CTA through sign-up to billing
 * (audit F04: clicking "Get Featured" landed on a generic sign-up page with no
 * trace of the plan the visitor had just chosen).
 *
 * Only the plan/interval NAMES travel in the URL and they are re-validated
 * here against an allowlist — prices always come from PRICING server-side and
 * the checkout route resolves the Stripe price itself, so a tampered query
 * string can change nothing but which summary is displayed.
 */
/**
 * Plans a new buyer can start. "seo" (SEO Listing) is retired: old links and
 * bookmarks carrying plan=seo are steered to Trade Pro (and its 14-day trial)
 * instead of a plan we no longer sell. Existing SEO subscribers keep their
 * entitlement (subscriptions.tier = "seo"), handled in the access code.
 */
export type PlanId = "pro" | "featured";
export type PlanInterval = "annual" | "monthly";

export interface PlanIntent {
  plan: PlanId;
  interval: PlanInterval;
  name: string;
  priceLabel: string;
}

export function parsePlanIntent(
  plan: string | null | undefined,
  interval: string | null | undefined,
): PlanIntent | null {
  if (plan === "seo") plan = "pro";
  if (plan !== "pro" && plan !== "featured") return null;
  // Both plans sell monthly or yearly (mirrors /api/stripe/checkout).
  const iv: PlanInterval = interval === "monthly" ? "monthly" : "annual";
  const cur = PRICING.currency;
  return {
    plan,
    interval: iv,
    name: plan === "featured" ? "Featured" : "Trade Pro",
    priceLabel: `$${planPrice(plan, iv).toLocaleString("en-CA")} ${cur}/${iv === "monthly" ? "month" : "year"}`,
  };
}

/** The list price of a plan at an interval: the same number in CAD and USD. */
export function planPrice(plan: PlanId, interval: PlanInterval): number {
  if (plan === "featured") return interval === "monthly" ? PRICING.featuredMonthly : PRICING.featuredAnnual;
  return interval === "monthly" ? PRICING.proMonthly : PRICING.proAnnual;
}

/** Sign-up URL that remembers the chosen plan. Plans are trade-side products. */
export function signUpHrefForPlan(plan: PlanId, interval: PlanInterval = "annual"): string {
  return `/sign-up?role=trade&plan=${plan}&interval=${interval}`;
}

/** Where a new account lands to complete the purchase it started. */
export function billingPathForIntent(intent: PlanIntent): string {
  return `/dashboard/billing?plan=${intent.plan}&interval=${intent.interval}`;
}
