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
 * that fixes it. No date here: Stripe's period moves on to the next one before that one is paid.
 */
export function PaymentFailed({ name }: { name: string }) {
  const t = getT("dash").billing;
  return (
    <>
      <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
        <strong>{t.failedHead}</strong> {fmt(t.failedBody, { name })}
      </p>
      <ManageBillingButton label={t.fixPayment} variant="accent" size="lg" className="mt-5" />
    </>
  );
}

/**
 * The day the plan renews, or the day it ends for someone who asked to cancel. Stripe counts to the
 * minute it was bought, so the day is Toronto's: in UTC an evening purchase would end a day later.
 */
export function PlanDate({ sub, name }: { sub: MemberSubscription; name: string }) {
  if (!sub.current_period_end) return null;
  const t = getT("dash").billing;
  return (
    <>
      <p className="mt-4 text-sm text-muted-foreground">
        {sub.cancel_at_period_end ? t.ends : t.renews}{" "}
        <strong className="text-foreground">
          {formatDate(sub.current_period_end, getLang(), { month: "long", day: "numeric", year: "numeric", timeZone: "America/Toronto" })}
        </strong>
      </p>
      {sub.cancel_at_period_end && (
        <p className="mt-1 text-sm text-muted-foreground">{fmt(t.endsNote, { name, manage: getT("dashClient").billing.manage })}</p>
      )}
    </>
  );
}
