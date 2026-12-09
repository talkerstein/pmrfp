import type { Metadata } from "next";
import Image from "next/image";
import Link from "@/i18n/link";
import { Currency, Money, PriceLine } from "@/components/v3-pages/price";
import { TrackedLink } from "@/components/platform/tracked-link";
import { TrackOnMount } from "@/components/track";
import { checkoutPath } from "@/lib/billing/checkout-flow";
import { FOUNDING_PATH } from "@/lib/founding/config";
import { PHOTOS } from "@/lib/photos";
import { PLATFORM_HOME } from "@/lib/platform/nav";
import { PROFILE_PHOTOS } from "@/lib/pricing/plan-matrix";
import { FREE_PROJECT_LIMIT } from "@/lib/projects/limits";
import { PRICING } from "@/lib/site";
import { fmt } from "@/i18n/format";
import { getT, setLangFrom } from "@/i18n/server";
import { getDictionary } from "@/i18n/dictionaries";
import { hasLocale } from "@/i18n/config";

/** Canvas board "Trade Pro upgrade page". Prices come from lib/site, in the visitor's one currency. */
export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  return { title: getDictionary(hasLocale(lang) ? lang : "en").platformCore.pro.metaTitle };
}

export default async function PlatformTradeProPage({ params }: { params: Promise<object> }) {
  const lang = await setLangFrom(params);
  const t = getT("platformCore").pro;
  // /checkout decides the rest, exactly as on the live site: a guest goes to sign-up with the plan
  // remembered (which also syncs the new account to the CRM), a member goes to Stripe Checkout.
  const start = checkoutPath("pro", "annual");
  // The compare table quotes the limits the code enforces (lib/pricing/plan-matrix), so it cannot drift.
  const limits = { freePhotos: PROFILE_PHOTOS.free, paidPhotos: PROFILE_PHOTOS.paid, freeProjects: FREE_PROJECT_LIMIT };
  const photos = [
    [PHOTOS.hvac, t.photos.hvac, -1],
    [PHOTOS.electrical, t.photos.electrical, 1],
    [PHOTOS.snow, t.photos.snow, -0.5],
    [PHOTOS.lobby, t.photos.cleaning, 1.5],
  ] as const;
  return (
    <div className="pf-stack" style={{ gap: 24, maxWidth: 1160 }}>
      <TrackOnMount event="pricing_viewed" props={{ from: "platform_trade_pro" }} />
      <Link href={PLATFORM_HOME} style={{ fontWeight: 700 }}>{t.back}</Link>
      <div className="pf-stack" style={{ gap: 8, maxWidth: 820 }}>
        <div className="pf-mo">{t.eyebrow}</div>
        <h1 className="pf-h" style={{ fontSize: 40, letterSpacing: -0.5 }}>{t.h1}</h1>
        <p className="pf-mu" style={{ margin: 0, fontSize: 18 }}>{t.lead}</p>
      </div>

      <div className="pf-photos">
        {photos.map(([p, tag, tilt]) => (
          <div key={p.src} style={{ transform: `rotate(${tilt}deg)` }}>
            <Image src={p.src} alt={p.alt} width={280} height={180} />
            <span className="pf-sticker" style={{ position: "absolute", left: 12, bottom: 12, transform: "none" }}>{tag}</span>
          </div>
        ))}
      </div>

      <section className="pf-cols" style={{ alignItems: "stretch" }}>
        <div className="pf-card" style={{ flex: "999 1 520px", minWidth: 0, padding: 0, overflowX: "auto" }}>
          <table className="pf-table cmp">
            <thead><tr><th>{t.morning}</th><th>{t.free}</th><th className="pro">{t.proCol}</th></tr></thead>
            <tbody>
              {t.rows.map((r) => (
                <tr key={r.k}><td><strong>{r.k}</strong></td><td className="pf-mu">{fmt(r.free, limits)}</td><td className="pro">{fmt(r.pro, limits)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="pf-navy pf-stack" style={{ flex: "1 1 320px", maxWidth: 400, borderRadius: 14, padding: 24, gap: 12, background: "var(--pf-card)" }}>
          <div className="pf-mo" style={{ color: "var(--pf-lav)" }}>{t.planTag}</div>
          <div className="pf-row" style={{ alignItems: "baseline", gap: 8 }}>
            <span className="pf-h" style={{ fontSize: 52, lineHeight: 1 }}><Money cad={PRICING.proAnnual} lang={lang} /></span>
            <span className="pf-mu" style={{ fontWeight: 700 }}><PriceLine tpl={t.perYear} cad={{}} lang={lang} w="6em" /></span>
          </div>
          <div className="pf-mu"><PriceLine tpl={t.planNote} cad={{ eq: Math.round(PRICING.proAnnual / 12), monthly: PRICING.proMonthly }} lang={lang} /></div>
          <TrackedLink href={start} event="upgrade_clicked" props={{ from: "platform_trade_pro" }} className="pf-btn mint" style={{ minHeight: 56, fontSize: 17 }}>{t.planCta}</TrackedLink>
          <div className="pf-mu" style={{ fontSize: 13 }}>{t.planFine}</div>
        </div>
      </section>

      <section className="pf-card strong pf-wrap" style={{ padding: "20px 24px", gap: 16 }}>
        <div style={{ flex: "1 1 420px" }}>
          <div className="pf-mo" style={{ color: "var(--pf-amber)" }}>{t.foundingTag}</div>
          <strong className="pf-h md" style={{ fontSize: 22 }}>{t.foundingTitle}</strong>
          <div className="pf-mu"><PriceLine tpl={t.foundingBody} cad={{}} lang={lang} /></div>
        </div>
        <Link href={FOUNDING_PATH} className="pf-btn out" style={{ minHeight: 52 }}>{t.foundingCta}</Link>
      </section>

      <section className="pf-steps" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(260px, 100%), 1fr))" }}>
        <div className="pf-card pf-stack" style={{ padding: 20, gap: 6 }}>
          <strong className="pf-h md" style={{ fontSize: 18 }}>{t.freeName}</strong>
          <div className="pf-h" style={{ fontSize: 26 }}>{t.freePrice}</div>
          <span className="pf-mu">{t.freeBody}</span>
        </div>
        <div className="pf-card pf-stack" style={{ padding: 20, gap: 6 }}>
          <strong className="pf-h md" style={{ fontSize: 18 }}>{t.featuredName}</strong>
          <div className="pf-h" style={{ fontSize: 26 }}><PriceLine tpl={t.featuredPrice} cad={{ featured: PRICING.featuredMonthly }} lang={lang} w="8em" /></div>
          <span className="pf-mu">{t.featuredBody}</span>
        </div>
      </section>

      <div className="pf-tip" style={{ background: "var(--pf-green-bg)", color: "var(--pf-green-ink)", padding: "14px 16px", fontSize: 15 }}><strong>{t.pmBold}</strong> {t.pmRest}</div>
      <span className="pf-sr"><Currency lang={lang} /></span>
    </div>
  );
}
