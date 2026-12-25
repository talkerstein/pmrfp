import Link from "@/i18n/link";
import { ManageBillingButton } from "@/components/dashboard/billing-actions";
import type { MemberSubscription } from "@/lib/billing/plan-change";
import { planIsOn } from "@/lib/entitlement/plan-on";
import { getLang, getT } from "@/i18n/server";
import { fmt, formatEndDay } from "@/i18n/format";

/**
 * How a plan paid through Stripe is doing, in words. Shared by the two pages a plan is managed from:
 * Billing, and the trusted trades page for Realtor Pro.
 */

/**
 * The last payment failed (lib/billing/plan-change, paymentFailed): whether the plan is still on, and
 * the button that fixes it. No dates: Stripe's period moves on to the next one before that one is paid.
 */
export function PaymentFailed({ sub, name, featured = false }: { sub: MemberSubscription; name: string; featured?: boolean }) {
  const t = getT("dash").billing;
  const on = planIsOn(sub);
  return (
    <>
      <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
        <strong>{t.failedHead}</strong>{" "}
        {/* Only a paid Featured plan holds the spot (workers/d1-api/stripe-subscription.ts). What stays on is its Trade Pro. */}
        {on ? fmt(t.failedStillOn, { name: featured ? t.plans.pro : name }) : fmt(t.failedBody, { name })}
        {on && featured && ` ${t.failedSpot}`}
        {sub.cancel_at_period_end && ` ${t.failedCanceled}`}
      </p>
      <ManageBillingButton label={t.fixPayment} variant="accent" size="lg" className="mt-5" />
    </>
  );
}

/** The same on a dashboard's first screen, where they are sooner. The page it opens has the details. */
export function PaymentFailedNotice({ href }: { href: string }) {
  const t = getT("dash").billing;
  return (
    <p role="status" className="mb-4 rounded-md bg-amber-50 px-4 py-3 text-sm text-amber-900">
      <strong>{t.failedHead}</strong>{" "}
      <Link href={href} className="font-medium underline">{t.fixPayment}</Link>
    </p>
  );
}

/** For someone who has paid while Stripe's message about it is still on its way (lib/billing/payment-page). */
export function JustPaid() {
  return (
    <p role="status" className="mb-4 rounded-lg border border-teal-300 bg-teal-50/60 p-4 text-sm font-medium">
      {getT("dash").billing.checkoutPaid}
    </p>
  );
}

/** When a running plan renews. For someone who asked to cancel: when it ends, and how to keep it. */
export function PlanDate({ sub, name }: { sub: MemberSubscription; name: string }) {
  const t = getT("dash").billing;
  if (!sub.current_period_end) return null;
  return (
    <>
      <p className="mt-4 text-sm text-muted-foreground">
        {sub.cancel_at_period_end ? t.ends : t.renews}{" "}
        <strong className="text-foreground">
          {formatEndDay(sub.current_period_end, getLang(), { month: "long", day: "numeric", year: "numeric" })}
        </strong>
      </p>
      {sub.cancel_at_period_end && (
        <p className="mt-1 text-sm text-muted-foreground">{fmt(t.endsNote, { name, manage: getT("dashClient").billing.manage })}</p>
      )}
    </>
  );
}
