import { requireRole, isDemoMode } from "@/lib/access/access";
import { currentSubscription } from "@/lib/billing/current-subscription";
import { paymentFailed } from "@/lib/billing/plan-change";
import { PageHeader } from "@/components/dashboard/stat-card";
import { StatusBadge } from "@/components/status-badge";
import { ActivateButton, ManageBillingButton } from "@/components/dashboard/billing-actions";
import { JustPaid, PaymentFailed, PlanDate } from "@/components/dashboard/plan-status";
import { TrialStartForm, canStartTrial } from "@/components/leads/trial";
import { annualSaving } from "@/lib/pricing/annual";
import { checkoutPricing, planFromPriceId, type CheckoutPricing } from "@/lib/billing/prices";
import { parsePlanIntent, type PlanIntent } from "@/lib/billing/plan-intent";
import type { Metadata } from "next";
import { getLang, getT, setLangFrom } from "@/i18n/server";
import { getDictionary } from "@/i18n/dictionaries";
import { hasLocale } from "@/i18n/config";
import { fmt, formatEndDay, plural } from "@/i18n/format";
import { isLifetimeSubscriptionId } from "@/lib/founding/config";
import { isSeoPriceId } from "@/lib/stripe/server";

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  return { title: getDictionary(hasLocale(lang) ? lang : "en").dash.meta.billing };
}

/** The plan-intent price for this page's language (English keeps parsePlanIntent's label). */
function intentPrice(intent: PlanIntent, price: CheckoutPricing, perMonth: string, perYear: string): string {
  const monthly = intent.interval === "monthly";
  const amount =
    intent.plan === "featured"
      ? monthly ? price.featuredMonthly : price.featuredAnnual
      : monthly ? price.proMonthly : price.proAnnual;
  return fmt(monthly ? perMonth : perYear, { amount, currency: price.currency });
}

export default async function BillingPage({
  searchParams, params }: {
  searchParams: Promise<{ plan?: string; interval?: string; checkout?: string; founding?: string }>;
} & { params: Promise<object> }) {
  await setLangFrom(params);
  const lang = getLang();
  const t = getT("dash").billing;
  const session = await requireRole(["trade", "supplier"]);
  const sp = await searchParams;
  const intent = parsePlanIntent(sp.plan, sp.interval);

  const sub = isDemoMode() ? null : await currentSubscription(session);
  // A plan whose last payment failed is still their plan: they fix the payment, nothing sells it to them again.
  const failed = paymentFailed(sub);
  const isActive = sub?.status === "active" || sub?.status === "comped" || failed;
  const isLifetime = isLifetimeSubscriptionId(sub?.stripe_subscription_id);
  // Founding 500 buyers come back with ?founding=1. Once it is on record that is an old address from their history.
  const justPaid = !isActive && (sp.checkout === "paid" || (sp.founding === "1" && !isLifetime));
  // Worth offering more to: not someone on the way out, whose plan Stripe would still end that day.
  const renewing = sub?.status === "active" && !sub.cancel_at_period_end;
  const tf = getT("founding");
  // A company sees the prices its own checkout charges (USD for a U.S. company once that is on).
  const PRICING = checkoutPricing(session.organization?.country);
  const { featured: isFeatured, monthly: isMonthly } = planFromPriceId(sub?.stripe_price_id);
  // SEO Listing is retired but grandfathered: name it as what they pay for,
  // never as Trade Pro (it does not include RFP access).
  const isLegacySeo = isSeoPriceId(sub?.stripe_price_id);
  const planName = isLifetime
    ? tf.billingBadge
    : isFeatured
    ? t.plans.featured
    : isLegacySeo
      ? t.plans.seo
      : isMonthly
        ? t.plans.proMonthly
        : t.plans.pro;
  // Inside a sentence: "Trade Pro", not "Trade Pro · Monthly".
  const shortName = planName === t.plans.proMonthly ? t.plans.pro : planName;
  // Without a plan, someone on the free trial reads that, not "Free".
  const trial = session.trial?.status === "active" ? session.trial : null;
  const trialWords = getT("leads").trial;
  const intentName = intent ? (lang === "en" ? intent.name : t.plans[intent.plan]) : "";
  const intentPriceLabel = intent ? intentPrice(intent, PRICING, t.perMonth, t.perYear) : "";
  // The real saving from the price constants; null (and no line) unless yearly is actually cheaper.
  const saving = annualSaving(PRICING);
  const annualSavingN = saving?.save ?? 0;
  const monthlyEnabled = Boolean(process.env.STRIPE_PRICE_TRADE_PRO_MONTHLY);

  return (
    <div>
      <PageHeader title={t.title} description={t.description} />

      {(sp.checkout === "failed" || sp.checkout === "company" || sp.checkout === "unavailable") && !isActive && (
        <div role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {sp.checkout === "failed" ? t.checkoutFailed : sp.checkout === "company" ? getT("dashClient").billing.company : t.checkoutUnavailable}
        </div>
      )}

      {justPaid && <JustPaid />}

      {/* No card, one click: the way in for a company that isn't ready to pay (14 days, once per company). */}
      {!isActive && !justPaid && canStartTrial({ paid: session.paid, trial: session.trial, organizationType: session.organization?.organization_type, organizationStatus: session.organization?.status, organizationProfileStatus: session.organization?.profile_status, riskFlagged: session.organization?.risk_flagged }) && (
        <div className="mb-4 rounded-lg border border-border bg-card p-5">
          <p className="font-semibold text-foreground">{t.trialHead}</p>
          <p className="mt-1 text-sm text-muted-foreground">{t.trialBody}</p>
          <div className="mt-4"><TrialStartForm source="billing" label={getT("trialFirst").cta.start} lang={lang} returnTo="/dashboard/billing" /></div>
        </div>
      )}

      {intent && !isActive && (
        <div className="mb-4 rounded-lg border border-teal-300 bg-teal-50/60 p-5">
          <p className="font-semibold text-foreground">
            {fmt(t.intentLine, { name: intentName, price: intentPriceLabel })}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">{t.intentNote}</p>
          <div className="mt-4">
            <ActivateButton
              plan={intent.plan}
              interval={intent.interval}
              variant="accent"
              label={fmt(t.continueWith, { name: intentName })}
            />
          </div>
        </div>
      )}

      <div className="rounded-lg border border-border bg-card p-6">
        {isActive && sub ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="eyebrow text-muted-foreground">{t.currentPlan}</div>
                <div className="mt-1 text-xl font-semibold">{planName}</div>
              </div>
              <StatusBadge status={sub.status} />
            </div>
            {failed ? (
              <PaymentFailed sub={sub} name={shortName} featured={isFeatured} />
            ) : isLifetime ? (
              <p className="mt-4 text-sm text-muted-foreground">{tf.billingBody}</p>
            ) : (<>
            {sub.status !== "comped" ? (
              <PlanDate sub={sub} name={shortName} />
            ) : sub.current_period_end && (
              <p className="mt-4 text-sm text-muted-foreground">{t.comped}</p>
            )}
            {sub.amount != null && (
              <p className="mt-1 text-sm text-muted-foreground">
                {fmt(isMonthly ? t.perMonth : t.perYear, {
                  amount: sub.amount.toFixed(0),
                  currency: sub.currency?.toUpperCase() ?? "CAD",
                })}
              </p>
            )}
            {renewing && isMonthly && (
              <p className="mt-3 text-xs text-muted-foreground">{fmt(t.switchAnnual, { n: annualSavingN })}</p>
            )}
            <div className="mt-5 flex flex-wrap gap-3">
              <ManageBillingButton />
              {renewing && !isFeatured && (
                <ActivateButton
                  plan="featured"
                  interval="monthly"
                  variant="accent"
                  label={fmt(t.upgradeFeatured, { n: PRICING.featuredMonthly })}
                />
              )}
            </div>
            {renewing && !isFeatured && (
              <p className="mt-3 text-xs text-muted-foreground">{t.featuredNote}</p>
            )}
            </>)}
          </>
        ) : (
          <>
            <div className="eyebrow text-muted-foreground">{t.currentPlan}</div>
            <div className="mt-1 text-xl font-semibold">{trial ? plural(trial.daysLeft, trialWords.active) : t.free}</div>
            <p className="mt-3 max-w-2xl text-sm text-muted-foreground">
              {trial?.endsAt ? fmt(trialWords.activeBody, { date: formatEndDay(trial.endsAt, lang) }) : t.freeBody}
            </p>
            {saving && monthlyEnabled && (
              <p className="mt-3 text-sm font-medium text-foreground" data-section="annual-compare">
                {fmt(getT("trialFirst").compare, { annual: saving.annual, yearly: saving.yearly, monthly: saving.monthly, save: saving.save })}
              </p>
            )}
            {monthlyEnabled ? (
              <div className="mt-5 grid gap-3 sm:grid-cols-2">
                {/* Annual — primary */}
                <div className="rounded-lg border border-teal-400 bg-teal-100/30 p-4 ring-2 ring-teal-400/40">
                  <div className="flex items-baseline gap-1">
                    <span className="text-2xl font-semibold text-foreground">
                      {fmt(t.price, { n: PRICING.proAnnual })}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {fmt(t.currencyYear, { currency: PRICING.currency })}
                    </span>
                  </div>
                  <p className="mt-1 text-xs font-medium text-teal-ink">{saving ? fmt(t.bestValue, { n: saving.save }) : null}</p>
                  <div className="mt-3">
                    <ActivateButton
                      label={t.activateAnnual}
                      interval="annual"
                      className="w-full"
                    />
                  </div>
                </div>
                {/* Monthly — try-before-you-buy */}
                <div className="rounded-lg border border-border bg-background p-4">
                  <div className="flex items-baseline gap-1">
                    <span className="text-2xl font-semibold text-foreground">
                      {fmt(t.price, { n: PRICING.proMonthly })}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {fmt(t.currencyMonth, { currency: PRICING.currency })}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">{t.monthlyNote}</p>
                  <div className="mt-3">
                    <ActivateButton
                      label={t.startMonthly}
                      interval="monthly"
                      variant="outline"
                      className="w-full"
                    />
                  </div>
                </div>
              </div>
            ) : (
              <>
                <p className="mt-2 text-sm font-medium text-foreground">
                  {fmt(t.annualPrice, { n: PRICING.proAnnual, currency: PRICING.currency })}
                </p>
                <div className="mt-5">
                  <ActivateButton />
                </div>
              </>
            )}
            {/* A plan that ended leaves its receipts with Stripe (a lifetime payment has no page there). */}
            {sub?.stripe_customer_id && !isLifetime && (
              <ManageBillingButton label={t.receipts} variant="link" className="mt-4 px-0" />
            )}
          </>
        )}
      </div>

      {/* "Your access runs to the end of your billing period": not of one whose payment failed. */}
      {!failed && <p className="mt-4 text-xs text-muted-foreground">{t.guaranteeNote}</p>}
    </div>
  );
}
