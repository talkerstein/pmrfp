import type { Metadata } from "next";
import Link from "@/i18n/link";
import { Money, PriceLine } from "@/components/v3-pages/price";
import { TrackedLink } from "@/components/platform/tracked-link";
import { checkoutPath } from "@/lib/billing/checkout-flow";
import { FOUNDING_PATH } from "@/lib/founding/config";
import { PRICING } from "@/lib/site";
import { getT, setLangFrom } from "@/i18n/server";
import { getDictionary } from "@/i18n/dictionaries";
import { hasLocale } from "@/i18n/config";

/**
 * Canvas board "Checkout - Trade Pro, website, sponsor slot". This is an
 * order review, not a payment form: card details are only ever entered on
 * Stripe's hosted page, reached through the live /checkout route (which
 * sends guests through sign-up first). Website and sponsor purchases have
 * their own flows and are linked, not sold here.
 */
export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  return { title: getDictionary(hasLocale(lang) ? lang : "en").platformMoney.checkout.metaTitle };
}

const PATH = "/platform/checkout";
type Pick = "yearly" | "monthly" | "featured";

export default async function PlatformCheckoutPage({ params, searchParams }: { params: Promise<object>; searchParams: Promise<{ plan?: string }> }) {
  const lang = await setLangFrom(params);
  const t = getT("platformMoney").checkout;
  const sp = await searchParams;
  // Monthly is offered only where the live checkout can sell it.
  const monthlyOn = Boolean(process.env.STRIPE_PRICE_TRADE_PRO_MONTHLY);
  const picks: Pick[] = monthlyOn ? ["yearly", "monthly", "featured"] : ["yearly", "featured"];
  const pick: Pick = picks.includes(sp.plan as Pick) ? (sp.plan as Pick) : "yearly";
  const cad = { yearly: PRICING.proAnnual, monthly: PRICING.proMonthly, featured: PRICING.featuredMonthly };
  const per = (p: Pick) => (p === "yearly" ? t.perYear : t.perMonth);
  const go = pick === "featured" ? checkoutPath("featured", "monthly") : checkoutPath("pro", pick === "monthly" ? "monthly" : "annual");
  const features = pick === "featured" ? [t.f1, t.f2, t.f3, t.f4, t.f5] : [t.f1, t.f2, t.f3, t.f4];

  return (
    <div className="pf-cols" style={{ alignItems: "flex-start", maxWidth: 1100 }}>
      <div className="pf-main" style={{ flex: "999 1 520px", gap: 20 }}>
        <div className="pf-mo">{t.secure}</div>
        <h1 className="pf-h" style={{ fontSize: 40, letterSpacing: -1.4 }}>{t.h1a} <span className="pf-hl">{t.h1b}</span></h1>

        <div className="pf-stack" style={{ gap: 10 }}>
          <div className="pf-mo">{t.pick}</div>
          {picks.map((p) => (
            <Link key={p} href={p === "yearly" ? PATH : `${PATH}?plan=${p}`} className="pf-plan" aria-current={pick === p ? "true" : undefined}>
              <i aria-hidden />
              <span className="pf-grow"><strong>{t[p].name}</strong><span>{t[p].b}</span></span>
              <strong className="price"><Money cad={cad[p]} lang={lang} /> <PriceLine tpl={per(p)} cad={{}} lang={lang} w="5em" /></strong>
            </Link>
          ))}
        </div>

        <section className="pf-card pf-stack" style={{ borderRadius: 20, padding: 24, gap: 12 }}>
          <div className="pf-mo">{t.pay}</div>
          <span className="pf-mu">{t.payBody}</span>
          <TrackedLink href={go} event="upgrade_clicked" props={{ from: "platform_checkout", plan: pick }} className="pf-btn" style={{ minHeight: 56, fontSize: 17 }}>{t.cta}</TrackedLink>
          <span className="pf-mu" style={{ fontSize: 14, textAlign: "center" }}>{t.terms}</span>
        </section>

        <div className="pf-mu">
          {t.other} <Link href="/platform/website-setup" style={{ fontWeight: 700 }}>{t.otherWebsite}</Link> · <Link href="/platform/advertise" style={{ fontWeight: 700 }}>{t.otherSponsor}</Link>
        </div>
      </div>

      <aside className="pf-rail" style={{ flex: "1 1 320px", maxWidth: 400 }}>
        <section className="pf-navy pf-stack" style={{ padding: 24, gap: 8 }}>
          <div className="pf-mo">{t.order}</div>
          <strong className="pf-h" style={{ fontSize: 24 }}>{t[pick].name}</strong>
          {features.map((f) => <span key={f}><span style={{ color: "var(--pf-mint)" }}>+</span> {f}</span>)}
          <div className="pf-row" style={{ justifyContent: "space-between", borderTop: "1px solid var(--pf-rule-navy)", paddingTop: 10 }}>
            <span className="pf-mu">{t.tax}</span><span className="pf-mu">{t.taxNote}</span>
          </div>
          <div className="pf-row" style={{ justifyContent: "space-between", borderTop: "1px solid var(--pf-rule-navy)", paddingTop: 10, alignItems: "baseline" }}>
            <span className="pf-mu">{t.due}</span>
            <span><span className="pf-h" style={{ fontSize: 36, color: "var(--pf-mint)" }}><Money cad={cad[pick]} lang={lang} /></span> <span className="pf-mu"><PriceLine tpl={per(pick)} cad={{}} lang={lang} w="5em" /></span></span>
          </div>
        </section>

        {pick === "yearly" && (
          <section className="pf-card strong pf-stack" style={{ borderRadius: 20, padding: 20, gap: 8 }}>
            <div className="pf-mo" style={{ color: "var(--pf-amber)" }}>{t.foundingTag}</div>
            <strong className="pf-h md" style={{ fontSize: 19 }}>{t.foundingTitle}</strong>
            <span className="pf-mu"><PriceLine tpl={t.foundingBody} cad={{}} lang={lang} /></span>
            <Link href={FOUNDING_PATH} className="pf-btn out sm" style={{ alignSelf: "flex-start" }}>{t.foundingCta}</Link>
          </section>
        )}

        <div className="pf-tip" style={{ color: "var(--pf-green-ink)", fontSize: 15, borderRadius: 18 }}><strong>{t.after}</strong> {t.afterBody}</div>
      </aside>
    </div>
  );
}
