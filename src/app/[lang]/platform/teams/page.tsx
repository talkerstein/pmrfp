import type { Metadata } from "next";
import Link from "@/i18n/link";
import { getT, setLangFrom } from "@/i18n/server";
import { getDictionary } from "@/i18n/dictionaries";
import { hasLocale } from "@/i18n/config";

/**
 * Canvas board "Team and brokerage plans" (proposed, prices to be set).
 * Seats do not exist: an account is one login. The page shows what is
 * available today and takes interest for the rest; no seat counts, prices or
 * team members are invented.
 */
export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  return { title: getDictionary(hasLocale(lang) ? lang : "en").platformMoney.teams.metaTitle };
}

export default async function PlatformTeamsPage({ params }: { params: Promise<object> }) {
  await setLangFrom(params);
  const t = getT("platformMoney").teams;
  const cards = [
    { ...t.solo, cls: "pf-card", h: undefined as string | undefined, soon: false },
    { ...t.team, cls: "pf-navy", h: "#fff", soon: true },
    { ...t.office, cls: "pf-mint", h: "var(--pf-card)", soon: true },
  ];
  return (
    <div className="pf-stack" style={{ gap: 24, maxWidth: 1160 }}>
      <Link href="/platform/account" style={{ fontWeight: 700 }}>{t.back}</Link>
      <span className="pf-tag amber" style={{ alignSelf: "flex-start" }}>{t.tag}</span>
      <h1 className="pf-h" style={{ fontSize: 44, letterSpacing: -1.6 }}>{t.h1a} <span className="pf-hl" style={{ borderRadius: 12, padding: "0 10px" }}>{t.h1b}</span></h1>
      <p className="pf-mu" style={{ margin: 0, fontSize: 17, maxWidth: 760 }}>{t.lead}</p>
      <div className="pf-steps" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(300px, 100%), 1fr))", gap: 16 }}>
        {cards.map((c) => (
          <div key={c.name} className={`${c.cls} pf-stack`} style={{ borderRadius: 24, padding: 26, gap: 8 }}>
            <div className="pf-mo" style={c.cls === "pf-mint" ? { color: "var(--pf-card)" } : undefined}>{c.tag}</div>
            <strong className="pf-h" style={{ fontSize: 24, color: c.h }}>{c.name}</strong>
            <div className="pf-h" style={{ fontSize: 34, color: c.cls === "pf-navy" ? "var(--pf-mint)" : c.h }}>{c.big}</div>
            {c.soon && <span className={c.cls === "pf-navy" ? "pf-mu" : undefined}>{t.noPrice}</span>}
            {c.f.map((f) => <span key={f}>- {f}</span>)}
            {c.soon && <Link href="/contact" className={`pf-btn${c.cls === "pf-navy" ? " mint" : ""}`} style={{ marginTop: "auto" }}>{t.cta}</Link>}
          </div>
        ))}
      </div>
    </div>
  );
}
