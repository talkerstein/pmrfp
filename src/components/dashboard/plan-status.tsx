import { ManageBillingButton } from "@/components/dashboard/billing-actions";
import type { MemberSubscription } from "@/lib/billing/plan-change";
import { getLang, getT } from "@/i18n/server";
import { fmt, formatDate } from "@/i18n/format";

/**
 * How a plan paid through Stripe is doing, in words. Shared by the two pages a plan is managed from:
 * Billing, and the trusted trades page for Realtor Pro.
 */

/**
 * The last payment failed (lib/billing/plan-change, paymentFailed): what that means and the button
 * that fixes it. No renewal date: Stripe's period moves on to the next one before that one is paid.
 */
export function PaymentFailed({ sub, name }: { sub: MemberSubscription; name: string }) {
  const t = getT("dash").billing;
  return (
    <>
      <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
        <strong>{t.failedHead}</strong> {fmt(t.failedBody, { name })}
      </p>
      {sub.cancel_at_period_end && <LastOrNextDay sub={sub} />}
      <ManageBillingButton label={t.fixPayment} variant="accent" size="lg" className="mt-5" />
    </>
  );
}

/** When a running plan renews. For someone who asked to cancel: when it ends, and how to keep it. */
export function PlanDate({ sub, name }: { sub: MemberSubscription; name: string }) {
  if (!sub.current_period_end) return null;
  return (
    <>
      <LastOrNextDay sub={sub} />
      {sub.cancel_at_period_end && (
        <p className="mt-1 text-sm text-muted-foreground">{fmt(getT("dash").billing.endsNote, { name, manage: getT("dashClient").billing.manage })}</p>
      )}
    </>
  );
}

/**
 * "Ends January 24, 2027" or "Renews". Stripe counts to the minute the plan was bought, so the day is
 * Toronto's: in UTC an evening purchase would end a day later.
 */
function LastOrNextDay({ sub }: { sub: MemberSubscription }) {
  const t = getT("dash").billing;
  if (!sub.current_period_end) return null;
  return (
    <p className="mt-4 text-sm text-muted-foreground">
      {sub.cancel_at_period_end ? t.ends : t.renews}{" "}
      <strong className="text-foreground">
        {formatDate(sub.current_period_end, getLang(), { month: "long", day: "numeric", year: "numeric", timeZone: "America/Toronto" })}
      </strong>
    </p>
  );
}
