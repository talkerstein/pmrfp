/**
 * "First month free" on Trade Pro monthly. Pure rules, unit tested
 * (test/unit/free-month.test.ts).
 *
 * How it is charged: a Stripe coupon (100% off, once) on the monthly price.
 * The first invoice is $0, the card is kept, and the plan renews at the list
 * price a month later. It is NOT a Stripe trial on purpose: a trialing
 * subscription does not count as paid anywhere on this site (isPaidStatus is
 * active | comped, here and in SQL), so a trial would take a card and unlock
 * nothing for 30 days. With the coupon the subscription is "active" at once.
 *
 * Off until STRIPE_COUPON_FIRST_MONTH_FREE holds the coupon id: with it
 * unset, nothing on the site mentions the offer and checkout ignores it.
 */

export const FREE_MONTH_OFFER = "free-month";
export const FREE_MONTH_PATH = "/onboarding/free-month";
/** Where "not now" (and anyone the offer isn't for) goes: the listing steps. */
export const AFTER_FREE_MONTH_PATH = "/dashboard/company/finish?welcome=1";

export function parseOffer(v: unknown): typeof FREE_MONTH_OFFER | null {
  return v === FREE_MONTH_OFFER ? FREE_MONTH_OFFER : null;
}

/** The coupon id, or null when the offer is switched off. */
export function freeMonthCoupon(env: Record<string, string | undefined> = process.env): string | null {
  const id = env.STRIPE_COUPON_FIRST_MONTH_FREE?.trim();
  return id ? id : null;
}

/** The offer can be sold at all: Stripe, a monthly price and the coupon are all set. */
export function freeMonthOpen(env: Record<string, string | undefined> = process.env): boolean {
  return Boolean(env.STRIPE_SECRET_KEY && env.STRIPE_PRICE_TRADE_PRO_MONTHLY && freeMonthCoupon(env));
}

export interface FreeMonthWho {
  /** profiles.primary_role */
  role: string | null | undefined;
  hasOrganization: boolean;
  /** On a live paid plan now. */
  paid: boolean;
  /** The company has had a subscription before (any status). One free month per company, ever. */
  hadSubscription: boolean;
}

/** Is this member offered the free month? */
export function freeMonthEligible(who: FreeMonthWho, open: boolean): boolean {
  return open && who.role === "trade" && who.hasOrganization && !who.paid && !who.hadSubscription;
}

/** The day the first real charge lands: one calendar month on (Stripe's own rule for a monthly plan). */
export function firstChargeDate(from: Date = new Date()): Date {
  const d = new Date(from.getTime());
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + 1);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d;
}
