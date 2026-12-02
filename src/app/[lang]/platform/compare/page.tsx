import type { Metadata } from "next";
import Link from "@/i18n/link";
import { getSession } from "@/lib/access/access";
import { roleKind } from "@/lib/platform/nav";
import { getT, setLangFrom } from "@/i18n/server";
import { getDictionary } from "@/i18n/dictionaries";
import { hasLocale, localizePath } from "@/i18n/config";

/**
 * Canvas board "Property manager compares responses". The responses, the
 * award decision and the notices to the other trades live in the property
 * manager dashboard; this page explains the comparison and opens it.
 */
export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  return { title: getDictionary(hasLocale(lang) ? lang : "en").platformMoney.compare.metaTitle };
}

export default async function PlatformComparePage({ params }: { params: Promise<object> }) {
  const lang = await setLangFrom(params);
  const t = getT("platformMoney").compare;
  const session = await getSession().catch(() => null);
  const poster = !!session && roleKind(session.profile.primary_role) === "hire";
  return (
    <div className="pf-stack" style={{ gap: 20, maxWidth: 1240 }}>
      <div className="pf-mo">{t.eyebrow}</div>
      <h1 className="pf-h" style={{ fontSize: 40, letterSpacing: -1.4 }}>{t.h1a} <span className="pf-hl">{t.h1b}</span></h1>
      <p className="pf-mu" style={{ margin: 0, fontSize: 17, maxWidth: 760 }}>{t.lead}</p>
      <div className="pf-wrap">
        {poster ? (
          <Link href="/pm-dashboard/rfps" className="pf-btn">{t.open}</Link>
        ) : session ? (
          <span className="pf-mu">{t.notPm}</span>
        ) : (
          <a href={localizePath(`/platform/sign-in?next=${encodeURIComponent("/platform/compare")}`, lang)} className="pf-btn">{t.signIn}</a>
        )}
        <Link href="/bid-comparison" className="pf-btn out">{t.sheet}</Link>
        <Link href="/platform/post-job" className="pf-btn out">{t.post}</Link>
      </div>
      <div className="pf-steps" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(320px, 100%), 1fr))", gap: 16 }}>
        {t.rows.map((r, i) => (
          <div key={r.t} className="pf-card pf-stack" style={{ borderRadius: 22, padding: 22, gap: 8, ...(i === 0 ? { border: "2px solid var(--pf-card)" } : {}) }}>
            <strong className="pf-h md" style={{ fontSize: 18 }}>{r.t}</strong>
            <span className="pf-mu">{r.b}</span>
          </div>
        ))}
      </div>
      <section className="pf-navy pf-stack" style={{ borderRadius: 22, padding: 24, gap: 6 }}>
        <strong className="pf-h md">{t.awardTitle}</strong>
        <span className="pf-mu">{t.awardBody}</span>
      </section>
    </div>
  );
}
