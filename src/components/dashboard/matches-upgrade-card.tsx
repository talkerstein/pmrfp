import Link from "@/i18n/link";
import { buttonVariants } from "@/components/ui/button";
import { Nudge } from "@/components/growth/nudge";
import type { SessionContext } from "@/lib/access/access";
import { upgradeInterval } from "@/lib/billing/checkout-flow";
import { freeTradeOnly } from "@/lib/growth/nudge";
import { PRICING } from "@/lib/site";
import { getLang, getT } from "@/i18n/server";
import { fmt, formatNumber, plural } from "@/i18n/format";

/** Names the card's cookie and its upgrade_clicked `where`. */
export const MATCHES_UPGRADE_ID = "matches-upgrade";

/**
 * One plain Trade Pro card under a free trade's matches: the real number of
 * open tenders that match it, what Pro adds and the real price. Free trade
 * companies only (not Pro, comped or on a trial), at most once a day, hidden
 * for 7 days on "hide" (components/growth/nudge). Nothing at all when the
 * count is 0 or could not be read.
 */
export async function MatchesUpgradeCard({ session, count }: { session: SessionContext; count: number | null }) {
  if (count == null || count <= 0) return null;
  const t = getT("dash").home;
  const billing = getT("dash").billing;
  const lang = getLang();
  // Monthly is on sale only when its Stripe price is set (same check as /pricing and billing).
  const monthlyEnabled = Boolean(process.env.STRIPE_PRICE_TRADE_PRO_MONTHLY);
  const annual = fmt(billing.perYear, { amount: PRICING.proAnnual, currency: PRICING.currency });
  const price = monthlyEnabled
    ? fmt(t.upgradePrice, { monthly: fmt(billing.perMonth, { amount: PRICING.proMonthly, currency: PRICING.currency }), annual })
    : fmt(t.upgradePriceAnnual, { annual });
  return (
    <Nudge
      id={MATCHES_UPGRADE_ID}
      audience={freeTradeOnly(session)}
      hideLabel={t.upgradeHide}
      className="mt-6 rounded-lg border border-teal-300 bg-teal-50/60 p-6 pr-14"
    >
      <h2 className="text-base font-semibold">{plural(count, t.upgradeTitle, { n: formatNumber(count, lang) })}</h2>
      <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
        {t.upgradeBody} {price}
      </p>
      <Link
        href={`/dashboard/billing?plan=pro&interval=${upgradeInterval(monthlyEnabled)}`}
        className={buttonVariants({ className: "mt-4" })}
        data-track="upgrade_clicked"
        data-plan="pro"
        data-where="dashboard_matches"
      >
        {t.upgradeCta}
      </Link>
    </Nudge>
  );
}
