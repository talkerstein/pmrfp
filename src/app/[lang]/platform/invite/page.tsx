import type { Metadata } from "next";
import Link from "@/i18n/link";
import { getT, setLangFrom } from "@/i18n/server";
import { getDictionary } from "@/i18n/dictionaries";
import { hasLocale } from "@/i18n/config";

/**
 * Canvas board "Invite your vendors: the PM to trade loop" (a proposed flow).
 * Nothing sends invitations yet, so the page explains the flow, says so
 * plainly, and points at what works today: posting the job and sharing it.
 */
export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  return { title: getDictionary(hasLocale(lang) ? lang : "en").platformMoney.invite.metaTitle };
}

export default async function PlatformInvitePage({ params }: { params: Promise<object> }) {
  await setLangFrom(params);
  const t = getT("platformMoney").invite;
  return (
    <div className="pf-stack" style={{ gap: 22, maxWidth: 1240 }}>
      <span className="pf-tag amber" style={{ alignSelf: "flex-start" }}>{t.tag}</span>
      <h1 className="pf-h" style={{ fontSize: 44, letterSpacing: -1.6 }}>{t.h1a} <span className="pf-hl">{t.h1b}</span></h1>
      <p className="pf-mu" style={{ margin: 0, fontSize: 17, maxWidth: 760 }}>{t.lead}</p>
      <div className="pf-wrap">
        <Link href="/platform/post-job" className="pf-btn">{t.ctaPost}</Link>
        <Link href="/contact" className="pf-btn out">{t.ctaTell}</Link>
      </div>
      <div className="pf-cols" style={{ alignItems: "stretch" }}>
        <section className="pf-card strong pf-stack" style={{ flex: "1 1 460px", borderWidth: 2, borderRadius: 24, padding: 28, gap: 12 }}>
          <div className="pf-mo">{t.pmTag}</div>
          <strong>{t.pm1}</strong>
          <span className="pf-mu">{t.pm2}</span>
          <span className="pf-mu">{t.pm3}</span>
        </section>
        <section className="pf-navy pf-stack" style={{ flex: "1 1 460px", borderRadius: 24, padding: 28, gap: 12 }}>
          <div className="pf-mo">{t.tradeTag}</div>
          <strong>{t.trade1}</strong>
          <span className="pf-mu">{t.trade2}</span>
        </section>
      </div>
      <section className="pf-card pf-wrap" style={{ borderRadius: 24, padding: 24, gap: 20, alignItems: "flex-start" }}>
        {t.steps.map((s, i) => (
          <div key={s.t} className="pf-row" style={{ flex: "1 1 200px", alignItems: "flex-start" }}>
            <span className="pf-num">{String(i + 1).padStart(2, "0")}</span>
            <span><strong>{s.t}</strong><br /><span className="pf-mu" style={{ fontSize: 14 }}>{s.b}</span></span>
          </div>
        ))}
      </section>
    </div>
  );
}
