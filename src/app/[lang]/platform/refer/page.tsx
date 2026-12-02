import type { Metadata } from "next";
import Link from "@/i18n/link";
import { ReferTradeForm } from "@/components/forms/refer-trade-form";
import { REFERRAL } from "@/lib/site";
import { getT, setLangFrom } from "@/i18n/server";
import { getDictionary } from "@/i18n/dictionaries";
import { hasLocale } from "@/i18n/config";
import { fmt } from "@/i18n/format";

/**
 * Canvas board "Refer a trade - earn up to $75". The form is the live
 * referral form (it records the referral and syncs it to the CRM); fees and
 * the payout rule come from lib/site REFERRAL. The design's sample tracker is
 * left out: there is no per-referrer status page to read from.
 */
export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  return { title: getDictionary(hasLocale(lang) ? lang : "en").platformMoney.refer.metaTitle };
}

export default async function PlatformReferPage({ params }: { params: Promise<object> }) {
  await setLangFrom(params);
  const t = getT("platformMoney").refer;
  const fee = `$${REFERRAL.tradeFee}`;
  const vars = { fee, feeMonthly: `$${REFERRAL.tradeFeeMonthly}`, currency: REFERRAL.currency };
  return (
    <>
      <section className="pf-hero pf-wrap" style={{ borderRadius: 20, padding: "48px 32px 56px", gap: 40, overflow: "hidden" }}>
        <div className="pf-stack" style={{ flex: "1 1 500px", gap: 16 }}>
          <div className="pf-mo">{t.eyebrow}</div>
          <h1 className="pf-h" style={{ fontSize: 72, lineHeight: 0.98, letterSpacing: -2.8 }}>{t.h1a} <span style={{ color: "var(--pf-mint)" }}>{fmt(t.h1b, { fee: `$${REFERRAL.maxFee}` })}</span></h1>
          <p className="pf-mu" style={{ margin: 0, fontSize: 19, maxWidth: 520 }}>{t.lead}</p>
        </div>
        <div aria-hidden style={{ flex: "0 1 300px", position: "relative", height: 250 }}>
          <div style={{ width: 250, height: 250, borderRadius: "50%", background: "var(--pf-mint)", color: "var(--pf-card)", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "var(--pf-fp)", fontWeight: 700, fontSize: 96, transform: "rotate(-8deg)" }}>{fee}</div>
          <span className="pf-sticker" style={{ position: "absolute", right: 0, bottom: 8, background: "#FFD98A", transform: "rotate(5deg)" }}>{t.sticker}</span>
        </div>
      </section>

      <section className="pf-steps" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(300px, 100%), 1fr))", gap: 16 }}>
        {([["01", t.s1t, t.s1b, false], ["02", t.s2t, t.s2b, false], ["03", t.s3t, fmt(t.s3b, vars), true]] as const).map(([num, title, body, mint]) => (
          <div key={num} className={mint ? "pf-mint pf-stack" : "pf-card pf-stack"} style={{ borderRadius: 24, padding: 26, gap: 10 }}>
            <span className="pf-num">{num}</span>
            <strong className="pf-h md" style={{ color: mint ? "var(--pf-card)" : undefined }}>{title}</strong>
            <span className={mint ? undefined : "pf-mu"}>{body}</span>
          </div>
        ))}
      </section>

      <div className="pf-cols" style={{ alignItems: "flex-start" }}>
        <section id="form" className="pf-card strong pf-stack" style={{ flex: "1 1 420px", borderWidth: 2, borderRadius: 24, padding: 28, gap: 12 }}>
          <h2 className="pf-h" style={{ fontSize: 30, letterSpacing: -1 }}>{t.formTitle}</h2>
          <ReferTradeForm />
        </section>
        <section className="pf-navy pf-stack" style={{ flex: "1 1 380px", borderRadius: 24, padding: 28, gap: 12 }}>
          <h2 className="pf-h" style={{ fontSize: 24 }}>{t.stagesTitle}</h2>
          <div className="pf-flow">{t.stages.map((s, i) => <span key={s} className={i === t.stages.length - 1 ? "last" : undefined}>{s}</span>)}</div>
          <span className="pf-mu" style={{ fontSize: 14 }}>{t.stagesBody}</span>
          <Link href="/refer-a-trade" className="pf-onnavy" style={{ fontWeight: 700 }}>{t.terms}</Link>
        </section>
      </div>
    </>
  );
}
