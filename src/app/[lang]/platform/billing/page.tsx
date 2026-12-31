import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Link from "@/i18n/link";
import { CancelPanel, PortalButton } from "@/components/platform/money-widgets";
import { TrackedLink } from "@/components/platform/tracked-link";
import { getSession } from "@/lib/access/access";
import { checkoutPath } from "@/lib/billing/checkout-flow";
import { currentSubscription } from "@/lib/billing/current-subscription";
import { paymentFailed } from "@/lib/billing/plan-change";
import { roleKind } from "@/lib/platform/nav";
import { getT, setLangFrom } from "@/i18n/server";
import { getDictionary } from "@/i18n/dictionaries";
import { hasLocale, localizePath } from "@/i18n/config";
import type { UserRole } from "@/types/db";

/**
 * Canvas board "Billing, receipts and cancel flow". Card, receipts and
 * cancellation live in Stripe's billing portal, opened by the same endpoint
 * the dashboard uses. The "before you go" panel only offers things that
 * exist today (no pause, which the design marked as needing a decision).
 */
export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  return { title: getDictionary(hasLocale(lang) ? lang : "en").platformMoney.billing.metaTitle };
}

const OFFER_HREF = ["/platform?setup=tailor", "/platform/trade-pro", "/dashboard/settings", "/contact"];
/** The page each account manages its plan on. Other roles have none. */
const PLAN_PAGE: Partial<Record<UserRole, string>> = {
  trade: "/dashboard/billing", supplier: "/dashboard/billing",
  property_manager: "/pm-dashboard/saved-vendors", real_estate_agent: "/pm-dashboard/saved-vendors",
};

export default async function PlatformBillingPage({ params }: { params: Promise<object> }) {
  const lang = await setLangFrom(params);
  const t = getT("platformMoney").billing;
  const session = await getSession().catch(() => null);
  if (!session) {
    return (
      <div className="pf-card pf-stack" style={{ padding: 32, borderRadius: 20, gap: 12, maxWidth: 640 }}>
        <h1 className="pf-h lg">{t.signIn}</h1>
        <a href={localizePath(`/platform/sign-in?next=${encodeURIComponent("/platform/billing")}`, lang)} className="pf-btn" style={{ alignSelf: "flex-start" }}>{getT("platformPeople").account.signIn}</a>
      </div>
    );
  }
  const sells = roleKind(session.profile.primary_role) === "work";
  const paid = !!session.paid;
  const trial = session.hasTradeAccess && !paid;
  // This page only knows Trade Pro, on or off. A plan that is ending, that ended or whose payment failed
  // has more to say, and Realtor Pro is a plan too: each has a page that shows it, with its receipts.
  // A manager can belong to a trade company. Its plan is not theirs, and their own page doesn't show it.
  const theirs = sells || !["trade_company", "supplier"].includes(session.organization?.organization_type ?? "");
  const planPage = theirs ? PLAN_PAGE[session.profile.primary_role] : undefined;
  const sub = planPage ? await currentSubscription(session) : null;
  if (planPage && sub?.stripe_customer_id && (!paid || sub.cancel_at_period_end || paymentFailed(sub))) redirect(localizePath(planPage, lang));
  return (
    <div className="pf-cols" style={{ alignItems: "flex-start", maxWidth: 1160 }}>
      <div className="pf-main" style={{ flex: "999 1 560px", gap: 20 }}>
        <Link href="/platform/account" style={{ fontWeight: 700 }}>{t.back}</Link>
        <h1 className="pf-h" style={{ fontSize: 44, letterSpacing: -1.6 }}>{t.h1}</h1>
        {!sells ? (
          <div className="pf-card pf-mu">{t.notSeller}</div>
        ) : (
          <>
            <section className="pf-navy pf-wrap" style={{ borderRadius: 24, padding: 24, gap: 16 }}>
              <div className="pf-stack" style={{ flex: "1 1 300px", gap: 4 }}>
                <div className="pf-mo">{t.planTag}</div>
                <strong className="pf-h" style={{ fontSize: 30 }}>{paid ? t.pro : trial ? t.trial : t.free}</strong>
                <span className="pf-mu">{paid ? t.proBody : trial ? t.trialBody : t.freeBody}</span>
              </div>
              {paid ? (
                <PortalButton>{t.manage}</PortalButton>
              ) : (
                <TrackedLink href={checkoutPath("pro", "annual")} event="upgrade_clicked" props={{ from: "platform_billing" }} className="pf-btn mint">{t.upgrade}</TrackedLink>
              )}
            </section>

            {paid && (
              <section className="pf-card pf-stack" style={{ borderRadius: 24, padding: 24, gap: 8 }}>
                <h2 className="pf-h md" style={{ fontSize: 22 }}>{t.receipts}</h2>
                <span className="pf-mu">{t.receiptsBody}</span>
                <PortalButton className="pf-btn out sm">{t.manage}</PortalButton>
              </section>
            )}

            {paid && (
              <CancelPanel
                link={t.cancelLink}
                title={t.cancelTitle}
                cancel={t.cancelAnyway}
                note={t.cancelNote}
                reasons={t.reasons.map((r, i) => ({ ...r, href: localizePath(OFFER_HREF[i], lang) }))}
              />
            )}
          </>
        )}
      </div>

      <aside className="pf-rail" style={{ flex: "1 1 300px", maxWidth: 360 }}>
        <section className="pf-card pf-stack" style={{ borderRadius: 20, padding: 20, gap: 8 }}>
          <strong className="pf-h md" style={{ fontSize: 18 }}>{t.alsoTitle}</strong>
          <span>{t.alsoWebsite} - <Link href="/platform/website-setup" style={{ fontWeight: 700 }}>{t.claim}</Link></span>
          <span>{t.alsoSponsor} - <Link href="/platform/advertise" style={{ fontWeight: 700 }}>{t.slots}</Link></span>
          <span>{t.alsoSeats} - <Link href="/platform/teams" style={{ fontWeight: 700 }}>{t.team}</Link></span>
        </section>
      </aside>
    </div>
  );
}
