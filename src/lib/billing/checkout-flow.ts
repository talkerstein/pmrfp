import { FREE_MONTH_OFFER, parseOffer } from "@/lib/billing/free-month";
import { parsePlanIntent, signUpHrefForPlan, type PlanId, type PlanInterval } from "@/lib/billing/plan-intent";

/**
 * "Upgrade" in one move. /checkout?plan=pro&interval=annual is where every
 * upgrade link points. It decides, from who is asking, the next page:
 *
 *   signed out            -> /sign-up for that plan (the plan rides through the
 *                            emailed link as `next=/checkout…`)
 *   not onboarded yet     -> /onboarding?next=/checkout…  (finish, then pay)
 *   signed in, can buy    -> Stripe Checkout (created on the server)
 *   anything unusual      -> /dashboard/billing, which explains and offers the choice
 *
 * Before this, "Unlock" sent a signed-in trade to a billing page where they
 * pressed a second button, and sent a signed-out visitor to a sign-up whose
 * plan was lost whenever the page was opened twice (one trade clicked
 * upgrade three times in 30 minutes and never reached Stripe). Pure and
 * unit-tested; the page is app/[lang]/checkout/page.tsx.
 */

export const CHECKOUT_PATH = "/checkout";

/** The page every upgrade link points to. Plan names only: prices are resolved on the server. */
export function checkoutPath(plan: PlanId = "pro", interval: PlanInterval = "annual"): string {
  return `${CHECKOUT_PATH}?plan=${plan}&interval=${interval}`;
}

/** The "first month free" checkout link: always Trade Pro, monthly. */
export const FREE_MONTH_CHECKOUT_PATH = `${CHECKOUT_PATH}?plan=pro&interval=monthly&offer=${FREE_MONTH_OFFER}`;

export interface CheckoutAsk {
  plan: PlanId;
  interval: PlanInterval;
  /** "First month free" was asked for. Only honoured on Trade Pro monthly, and only if the company qualifies. */
  offer?: typeof FREE_MONTH_OFFER | null;
}

/** `?plan=&interval=` -> a valid ask, or null (unknown plans are never guessed). */
export function parseCheckoutAsk(plan: unknown, interval: unknown, offer?: unknown): CheckoutAsk | null {
  const i = parsePlanIntent(typeof plan === "string" ? plan : null, typeof interval === "string" ? interval : null);
  if (!i) return null;
  const freeMonth = parseOffer(offer) && i.plan === "pro" && i.interval === "monthly";
  return freeMonth ? { plan: i.plan, interval: i.interval, offer: FREE_MONTH_OFFER } : { plan: i.plan, interval: i.interval };
}

export interface CheckoutWho {
  signedIn: boolean;
  onboarded: boolean;
  role: string | null;
  hasOrganization: boolean;
  /** Already on an active paid plan. */
  paid: boolean;
  stripeConfigured: boolean;
}

export type CheckoutDecision =
  | { go: "stripe" }
  | { go: "redirect"; to: string; why: "bad_plan" | "signed_out" | "onboarding" | "wrong_role" | "paid" | "unavailable" };

/** Where /checkout sends this person. `to` is an app path (the caller adds the language). */
export function decideCheckout(ask: CheckoutAsk | null, who: CheckoutWho): CheckoutDecision {
  if (!ask) return { go: "redirect", to: who.signedIn ? "/dashboard/billing" : "/pricing", why: "bad_plan" };
  if (!who.signedIn) return { go: "redirect", to: signUpHrefForPlan(ask.plan, ask.interval), why: "signed_out" };
  if (!who.onboarded || !who.hasOrganization) {
    return { go: "redirect", to: `/onboarding?next=${encodeURIComponent(checkoutPath(ask.plan, ask.interval))}`, why: "onboarding" };
  }
  // Suppliers hold Trade Pro too, and buy it (or fix its payment) on Billing.
  if (who.role === "supplier") return { go: "redirect", to: `/dashboard/billing?plan=${ask.plan}&interval=${ask.interval}`, why: "wrong_role" };
  if (who.role !== "trade") return { go: "redirect", to: "/dashboard", why: "wrong_role" };
  if (who.paid) return { go: "redirect", to: "/dashboard/billing", why: "paid" };
  if (!who.stripeConfigured) return { go: "redirect", to: `/dashboard/billing?plan=${ask.plan}&interval=${ask.interval}&checkout=unavailable`, why: "unavailable" };
  return { go: "stripe" };
}

/**
 * /sign-up opened by someone already signed in, with a plan in the link. The
 * /pricing buttons and most "Start Trade Pro" links point at /sign-up, so a
 * signed-in free trade used to get a second sign-up form instead of a way to
 * pay. Send them to /checkout for that plan, which decides the rest. Null: no
 * plan in the link, or signed out (the sign-up form is the right page).
 */
export function signedInSignUpRedirect(ask: CheckoutAsk | null, signedIn: boolean): string | null {
  return ask && signedIn ? checkoutPath(ask.plan, ask.interval) : null;
}

/** Why a checkout could not be created, for the event and for the page that explains it. */
export type CheckoutFailure = "not_configured" | "no_session" | "no_company" | "company_unavailable" | "plan_unavailable" | "already_on_plan" | "stripe_error";

export function checkoutFailureMessage(reason: CheckoutFailure): { status: number; error: string } {
  switch (reason) {
    case "not_configured":
      return { status: 400, error: "Billing is not configured yet." };
    case "no_session":
      return { status: 401, error: "Sign in required" };
    case "no_company":
      return { status: 400, error: "Complete your company profile first." };
    case "company_unavailable":
      return { status: 409, error: "We can't start this plan for your company right now, so nothing was charged. Write to info@pmrfp.com and we'll sort it out." };
    case "plan_unavailable":
      return { status: 400, error: "That plan isn't available yet." };
    case "already_on_plan":
      return { status: 400, error: "You're already on this plan." };
    default:
      return { status: 502, error: "We couldn't reach the payment page. Please try again in a moment." };
  }
}

/**
 * Monthly is only offered when a monthly Stripe price exists (billing page,
 * pricing). Upgrade links ask for it only then: a "monthly" link with no
 * monthly price used to end in "That plan isn't available yet".
 */
export function upgradeInterval(monthlyEnabled: boolean): PlanInterval {
  return monthlyEnabled ? "monthly" : "annual";
}
