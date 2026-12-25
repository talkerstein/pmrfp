/**
 * Is a company's plan switched on?
 *
 * Yes while it is paid for, or given by an admin. And when a renewal's card fails, yes for as long as
 * Stripe keeps trying that card (past_due): an expired card shouldn't cost a member their Pro. Stripe
 * then cancels the plan or marks it unpaid, and either one switches it off.
 *
 * The month is our own limit: Stripe can be set to leave such a plan past due for good, and its last
 * message can get lost. updated_at is when the plan went past due, because the billing writer
 * (workers/d1-api/stripe-subscription) leaves it alone while the retries go on.
 *
 * What follows the money instead has its own check and stops at the first failed payment: followed
 * website links (lib/links/sync), the Featured spot (workers/d1-api/stripe-subscription) and the
 * revenue counts (the admin pages).
 */
const RETRY_DAYS = 31;

export function planIsOn(plan: { status?: string | null; updated_at?: string | null } | null | undefined, now = new Date()): boolean {
  if (plan?.status === "active" || plan?.status === "comped") return true;
  return plan?.status === "past_due" && Date.parse(plan.updated_at ?? "") > now.getTime() - RETRY_DAYS * 86_400_000;
}

/** The same rule for a query that reads `subscriptions s`. */
export const planIsOnSql = `(s.status IN ('active','comped') OR (s.status='past_due' AND julianday(s.updated_at)>julianday('now','-${RETRY_DAYS} days')))`;
