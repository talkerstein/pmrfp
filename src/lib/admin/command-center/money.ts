/**
 * Money from the subscriptions table: paying customers, monthly recurring
 * revenue (MRR) and the yearly run rate (ARR). Shared by /admin (overview) and
 * /admin/command-center so both pages count the same way. Pure: no database.
 *
 * Rules (docs/pmrfp/METRICS.md has the long version):
 *  - Paying customer: status "active", an amount above 0, and not a Founding
 *    lifetime purchase.
 *  - A monthly plan adds its price to MRR; a yearly plan adds price / 12.
 *    ARR = MRR x 12.
 *  - Comped rows (free access we granted) and active rows with a 0 amount
 *    are "free access": counted, never revenue.
 *  - Founding lifetime purchases (stripe_subscription_id "lifetime_...") are
 *    one-time money: counted on their own, never in MRR or ARR.
 *  - Payment failing (past_due, unpaid) and trialing rows are listed, not
 *    counted as paying.
 *  - Money is kept per currency and never added across currencies.
 *  - Plans bought from our own staff or test addresses (the lifecycle
 *    emails' list: pmrfp.com, talkerstein, example.com, test+ addresses...)
 *    are left out and counted on their own, so a test purchase never shows
 *    as revenue.
 *  - The amount is the plan's list price as the billing writer stored it.
 *    Promotion codes are not visible here, so a customer on a 100%-off code
 *    still counts at full price. Stripe's own figures are the cash check.
 */
import { LIFETIME_SUB_PREFIX } from "@/lib/founding/config";
import { isInternalEmail } from "@/lib/lifecycle/rescue";
import { PRICING } from "@/lib/site";

export { formatByCurrency, formatMoney } from "./format";

export interface SubscriptionRow {
  status: string;
  amount: number | string | null;
  stripe_price_id: string | null;
  stripe_subscription_id?: string | null;
  tier?: string | null;
  currency?: string | null;
  /** The address of the member who bought the plan, when known. */
  email?: string | null;
}

/** One of our own staff or test addresses. A missing address is not a test. */
export function isTestAddress(email: string | null | undefined): boolean {
  return Boolean(email && email.trim()) && isInternalEmail(email);
}

/** Stripe price ids that mean "billed monthly", when this server knows them. */
export interface MonthlyPriceIds {
  proMonthly?: string | null;
  seoMonthly?: string | null;
}

export function monthlyPriceIdsFromEnv(env: Record<string, string | undefined> = process.env): MonthlyPriceIds {
  return { proMonthly: env.STRIPE_PRICE_TRADE_PRO_MONTHLY || null, seoMonthly: env.STRIPE_PRICE_SEO_MONTHLY || null };
}

/**
 * Every subscription row the money numbers read, for one D1 query shared by
 * both admin pages. Demo companies are left out.
 */
export const MONEY_ROWS_SQL = `SELECT s.status,s.amount,s.stripe_price_id,s.stripe_subscription_id,s.tier,s.currency,
    (SELECT u.email FROM users_profile u WHERE u.id=s.user_id) AS email
  FROM subscriptions s JOIN organizations o ON o.id=s.organization_id
  WHERE o.is_demo=0 AND s.status IN ('active','comped','past_due','unpaid','trialing')`;

export function isLifetimeRow(row: Pick<SubscriptionRow, "stripe_subscription_id">): boolean {
  return (row.stripe_subscription_id ?? "").startsWith(LIFETIME_SUB_PREFIX);
}

function numeric(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/**
 * "month" or "year" for a recurring row. A known monthly price id settles it.
 * Otherwise the amount does: the live billing writer stores 29 only for the
 * Trade Pro monthly price (12 for the old SEO monthly), and every other plan
 * is yearly.
 */
export function billingInterval(row: SubscriptionRow, prices: MonthlyPriceIds = {}): "month" | "year" {
  const price = row.stripe_price_id;
  if (price && (price === prices.proMonthly || price === prices.seoMonthly)) return "month";
  const amount = numeric(row.amount);
  const tier = row.tier ?? "pro";
  if (tier === "pro" && amount === PRICING.proMonthly) return "month";
  if (tier === "seo" && amount === PRICING.seoMonthly) return "month";
  return "year";
}

const roundCents = (n: number) => Math.round(n * 100) / 100;

function add(map: Record<string, number>, currency: string, amount: number) {
  map[currency] = roundCents((map[currency] ?? 0) + amount);
}

export interface MoneySummary {
  /** Active plans with an amount above 0 (not lifetime). */
  paying: number;
  monthly: number;
  yearly: number;
  /** Monthly recurring revenue by currency, in dollars. */
  mrr: Record<string, number>;
  /** Comped rows plus active rows with a 0 amount. */
  free: number;
  lifetime: { count: number; amounts: Record<string, number> };
  /** past_due + unpaid: Stripe is retrying a failed payment. */
  paymentFailing: number;
  trialing: number;
  /** Rows with status active or comped (the overview's "active trade subscribers"). */
  withAccess: number;
  /** Plans from our own staff or test addresses: left out of every number above. */
  testLeftOut: number;
}

export function summarizeSubscriptions(rows: readonly SubscriptionRow[], prices: MonthlyPriceIds = {}): MoneySummary {
  const out: MoneySummary = {
    paying: 0, monthly: 0, yearly: 0, mrr: {}, free: 0,
    lifetime: { count: 0, amounts: {} }, paymentFailing: 0, trialing: 0, withAccess: 0, testLeftOut: 0,
  };
  for (const row of rows) {
    if (isTestAddress(row.email)) { out.testLeftOut += 1; continue; }
    const currency = (row.currency || "CAD").toUpperCase();
    if (row.status === "active" || row.status === "comped") out.withAccess += 1;
    if (row.status === "past_due" || row.status === "unpaid") { out.paymentFailing += 1; continue; }
    if (row.status === "trialing") { out.trialing += 1; continue; }
    if (row.status === "comped") { out.free += 1; continue; }
    if (row.status !== "active") continue;
    if (isLifetimeRow(row)) {
      out.lifetime.count += 1;
      const paid = numeric(row.amount);
      if (paid && paid > 0) add(out.lifetime.amounts, currency, paid);
      continue;
    }
    const interval = billingInterval(row, prices);
    // A missing amount falls back to today's Trade Pro price, as the overview always did.
    const amount = numeric(row.amount) ?? (interval === "month" ? PRICING.proMonthly : PRICING.proAnnual);
    if (amount <= 0) { out.free += 1; continue; }
    out.paying += 1;
    if (interval === "month") out.monthly += 1;
    else out.yearly += 1;
    add(out.mrr, currency, interval === "month" ? amount : amount / 12);
  }
  return out;
}

/** MRR in Canadian dollars (all live plans bill in CAD). */
export const mrrCad = (s: MoneySummary) => s.mrr.CAD ?? 0;

/** The yearly run rate: MRR x 12, per currency. */
export function arrOf(s: MoneySummary): Record<string, number> {
  return Object.fromEntries(Object.entries(s.mrr).map(([currency, value]) => [currency, roundCents(value * 12)]));
}

/** GROWTH.md: "$200 CAD in monthly recurring revenue by Dec 31, 2026." */
export const MRR_GOAL = { amountCad: 200, by: "2026-12-31", label: "CA$200 MRR by Dec 31, 2026" } as const;

export interface GoalProgress {
  /** 0 to 1. */
  share: number;
  gapCad: number;
  /** More CA$29 monthly subscribers needed to close the gap. */
  monthlySubscribersNeeded: number;
  reached: boolean;
}

export function goalProgress(mrr: number, goal: number = MRR_GOAL.amountCad, monthlyPrice: number = PRICING.proMonthly): GoalProgress {
  const safe = Number.isFinite(mrr) && mrr > 0 ? mrr : 0;
  const gap = roundCents(Math.max(0, goal - safe));
  return {
    share: goal > 0 ? Math.min(1, safe / goal) : 1,
    gapCad: gap,
    monthlySubscribersNeeded: gap > 0 ? Math.ceil(gap / monthlyPrice - 1e-9) : 0,
    reached: gap === 0,
  };
}
