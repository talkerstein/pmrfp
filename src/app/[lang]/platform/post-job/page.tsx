import type { Metadata } from "next";
import Link from "@/i18n/link";
import { getSession } from "@/lib/access/access";
import { roleKind } from "@/lib/platform/nav";
import { getT, setLangFrom } from "@/i18n/server";
import { getDictionary } from "@/i18n/dictionaries";
import { hasLocale, localizePath } from "@/i18n/config";

/**
 * Canvas board "Property manager - free job post wizard". The questions are
 * asked by the live RFP writer, which already drafts, previews and publishes;
 * this page is the redesigned way in, so there is one posting flow, not two.
 */
export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  return { title: getDictionary(hasLocale(lang) ? lang : "en").platformMoney.postJob.metaTitle };
}

export default async function PlatformPostJobPage({ params }: { params: Promise<object> }) {
  const lang = await setLangFrom(params);
  const t = getT("platformMoney").postJob;
  const session = await getSession().catch(() => null);
  const poster = !!session && roleKind(session.profile.primary_role) === "hire";
  return (
    <div className="pf-cols" style={{ alignItems: "flex-start", maxWidth: 1240 }}>
      <div className="pf-main" style={{ flex: "999 1 520px", gap: 12 }}>
        <div className="pf-mo">{t.eyebrow}</div>
        <form action={localizePath("/rfp-writer", lang)} className="pf-card strong pf-stack" style={{ borderWidth: 2, padding: 24, gap: 14 }}>
          <label htmlFor="pf-job" className="pf-h" style={{ fontSize: 28 }}>{t.h1}</label>
          <span className="pf-mu">{t.body}</span>
          <input id="pf-job" name="need" type="text" placeholder={t.placeholder} className="pf-input" />
          <div className="pf-wrap">
            <button type="submit" className="pf-btn" style={{ flex: "1 1 220px", minHeight: 52, fontSize: 16 }}>{t.cta}</button>
            {poster && <Link href="/pm-dashboard/rfps/new" className="pf-btn out" style={{ minHeight: 52 }}>{t.signedIn}</Link>}
          </div>
        </form>
        <strong className="pf-h md" style={{ fontSize: 17, marginTop: 8 }}>{t.stepsTitle}</strong>
        {t.steps.map((s, i) => (
          <div key={s} className="pf-mu" style={{ padding: "14px 16px", border: "1px dashed var(--pf-field)", borderRadius: 14 }}>{i + 1}. {s}</div>
        ))}
      </div>

      <aside className="pf-rail" style={{ flex: "1 1 360px", maxWidth: 460, gap: 12 }}>
        <div className="pf-row" style={{ justifyContent: "space-between" }}>
          <strong className="pf-h md" style={{ fontSize: 17 }}>{t.previewTitle}</strong>
          <span className="pf-tag amber">{t.previewTag}</span>
        </div>
        <div className="pf-card strong pf-stack" style={{ padding: 20, gap: 10 }}>
          <div className="pf-tags"><span className="pf-tag navy">{t.exTag}</span></div>
          <strong className="pf-h" style={{ fontSize: 22 }}>{t.exTitle}</strong>
          <span className="pf-mu">{t.exBody}</span>
          <div className="pf-mu" style={{ fontSize: 14, padding: 12, border: "1px dashed var(--pf-field)", borderRadius: 14 }}>{t.exNote}</div>
        </div>
        <div className="pf-tip" style={{ background: "var(--pf-green-bg)", color: "var(--pf-green-ink)", fontSize: 15 }}><strong>{t.freeBold}</strong> {t.freeRest}</div>
        <div className="pf-card pf-stack" style={{ gap: 6 }}>
          <strong>{t.afterTitle}</strong>
          <span className="pf-mu">{t.afterBody}</span>
          <Link href="/bid-comparison" style={{ fontWeight: 700 }}>{t.afterCompare}</Link>
          <Link href="/vendor-insurance-tracker" style={{ fontWeight: 700 }}>{t.afterInsurance}</Link>
        </div>
      </aside>
    </div>
  );
}
