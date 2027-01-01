import { getStripe, isStripeConfigured, SITE_URL } from "@/lib/stripe/server";
import { EVENT, trackEvent } from "@/lib/analytics";
import type { SessionContext } from "@/lib/access/access";
import { paymentPageUrl } from "@/lib/billing/payment-page";
import type { CheckoutAsk, CheckoutFailure } from "@/lib/billing/checkout-flow";
import { FREE_MONTH_OFFER, freeMonthCoupon, freeMonthEligible, freeMonthOpen } from "@/lib/billing/free-month";
import { hadSubscription } from "@/lib/billing/free-month-server";
import { tradePriceId } from "@/lib/billing/prices";
import { changeablePlan, createPlanChange, paymentFailed, type MemberSubscription } from "@/lib/billing/plan-change";
import { currentSubscription } from "@/lib/billing/current-subscription";
import { vpsAppDatabase } from "@/lib/d1/http-binding";
import { isVpsLiveCustomerAuth } from "@/lib/d1/staging-config";
import { canStartPlan } from "../../../workers/d1-api/stripe-subscription";

/**
 * Will this plan switch on once it is paid for? Stripe charges first and our
 * billing writer decides after, so Trade Pro, Featured and Realtor Pro ask the
 * writer's own rule before Stripe opens. False: do not take the money.
 */
export async function planCanStart(session: SessionContext, tier: CheckoutAsk["plan"] | "realtor"): Promise<boolean> {
  if (!isVpsLiveCustomerAuth()) return true; // the rule belongs to the live writer
  if (!session.organization) return false;
  return canStartPlan(vpsAppDatabase(), { organizationId: session.organization.id, userId: session.userId, tier });
}

/**
 * Creates the Stripe Checkout page for Trade Pro or Featured, for a signed-in
 * member with a company. Shared by the POST route behind the billing buttons
 * and by the /checkout page (an upgrade link in one move).
 *
 * `checkout_started` is recorded when Stripe has made the page, `checkout_failed`
 * (with the reason) when it could not be made: a failure used to leave no
 * trace at all, which is how three upgrade clicks produced no checkout and
 * no explanation.
 */
export async function createTradeCheckout(
  session: SessionContext | null,
  ask: CheckoutAsk,
  where: "api" | "link",
): Promise<{ ok: true; url: string } | { ok: false; reason: CheckoutFailure }> {
  const { plan, interval } = ask;
  const fail = async (reason: CheckoutFailure) => {
    await trackEvent(EVENT.CHECKOUT_FAILED, { plan, interval, reason, where }, session ? { userId: session.userId, role: session.profile.primary_role } : {});
    return { ok: false as const, reason };
  };

  if (!isStripeConfigured()) return fail("not_configured");
  if (!session) return fail("no_session");
  if (!session.organization) return fail("no_company");
  // The billing writer only starts these for trades and suppliers. It is not asked about a plan
  // change, so a Realtor Pro member would be billed for one that never switches on.
  if (!["trade_company", "supplier"].includes(session.organization.organization_type)) return fail("plan_unavailable");

  // Trade Pro and Featured both sell monthly or yearly. U.S. companies pay USD.
  const price = tradePriceId(plan, interval, session.organization.country);
  if (!price) return fail("plan_unavailable");

  // A member who already pays gets their plan changed on the subscription
  // they have. A new checkout would open a second subscription and bill both.
  // If we cannot tell, we stop: never a new checkout on a guess.
  let existing: MemberSubscription | null;
  try {
    existing = await currentSubscription(session);
  } catch (e) {
    console.error("[checkout] subscription read", e instanceof Error ? e.message : e);
    return fail("stripe_error");
  }
  // Their card failed, the plan is still theirs: the Billing page has the button that fixes it.
  if (paymentFailed(existing)) return { ok: true, url: "/dashboard/billing" };
  if (changeablePlan(existing)) {
    const country = session.organization.country;
    const offered = (["pro", "featured"] as const)
      .flatMap((p) => (["monthly", "annual"] as const).map((i) => tradePriceId(p, i, country)))
      .filter((id): id is string => Boolean(id));
    const change = await createPlanChange(getStripe(), existing, { price, offered, returnUrl: `${SITE_URL}/dashboard/billing` });
    if (!change.ok) return fail(change.reason);
    await trackEvent(EVENT.CHECKOUT_STARTED, { plan, interval, where, change: true }, { userId: session.userId, role: session.profile.primary_role });
    return change;
  }

  try {
    if (!(await planCanStart(session, plan))) return fail("company_unavailable");
  } catch (e) {
    console.error("[checkout] company check", e instanceof Error ? e.message : e);
    return fail("stripe_error");
  }

  // First month free: only when it was asked for, the offer is on, and this
  // company has never had a plan. Anyone else gets the ordinary checkout.
  // (A member who already pays never reaches here: their plan is changed above.)
  const coupon =
    ask.offer === FREE_MONTH_OFFER && plan === "pro" && interval === "monthly" &&
    freeMonthEligible({
      role: session.profile.primary_role,
      hasOrganization: true,
      paid: Boolean(session.paid),
      hadSubscription: await hadSubscription(session.organization.id),
    }, freeMonthOpen())
      ? freeMonthCoupon()
      : null;

  const metadata = {
    organization_id: session.organization.id,
    user_id: session.userId,
    plan,
    interval,
    ...(coupon ? { offer: FREE_MONTH_OFFER } : {}),
  };

  let url: string | null = null;
  try {
    url = await paymentPageUrl(getStripe(), {
      mode: "subscription",
      line_items: [{ price, quantity: 1 }],
      customer_email: session.profile.email,
      success_url: `${SITE_URL}/dashboard?welcome=1`,
      cancel_url: `${SITE_URL}/pricing`,
      // Stripe takes a fixed discount OR a promo-code box, never both.
      ...(coupon ? { discounts: [{ coupon }] } : { allow_promotion_codes: true }),
      metadata,
      subscription_data: { metadata },
    }, "/dashboard/billing?checkout=paid");
  } catch (e) {
    console.error("[checkout]", e instanceof Error ? e.message : e);
    return fail("stripe_error");
  }
  if (!url) return fail("stripe_error");

  await trackEvent(EVENT.CHECKOUT_STARTED, { plan, interval: metadata.interval, where, ...(coupon ? { offer: FREE_MONTH_OFFER } : {}) }, { userId: session.userId, role: session.profile.primary_role });
  return { ok: true, url };
}
