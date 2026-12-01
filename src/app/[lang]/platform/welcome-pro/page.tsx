import type { Metadata } from "next";
import Link from "@/i18n/link";
import { getSession } from "@/lib/access/access";
import { listOrgProjects } from "@/lib/data/projects";
import { REFERRAL } from "@/lib/site";
import { getT, setLangFrom } from "@/i18n/server";
import { getDictionary } from "@/i18n/dictionaries";
import { hasLocale } from "@/i18n/config";
import { fmt } from "@/i18n/format";

/**
 * Canvas board "Payment success and first steps". Stripe still returns
 * members to /dashboard?welcome=1; this page is ready to take that role when
 * it is swapped in. The ticks come from the member's real profile.
 */
export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  return { title: getDictionary(hasLocale(lang) ? lang : "en").platformMoney.success.metaTitle };
}

const HREF = ["/dashboard/settings", "/dashboard/company", "/dashboard/projects/new"];

export default async function PlatformWelcomeProPage({ params }: { params: Promise<object> }) {
  await setLangFrom(params);
  const t = getT("platformMoney").success;
  const session = await getSession().catch(() => null);
  if (!session?.hasTradeAccess) {
    return (
      <div className="pf-card pf-stack" style={{ padding: 32, borderRadius: 20, gap: 12, maxWidth: 640 }}>
        <strong className="pf-h md">{t.notPro}</strong>
        <Link href="/platform/trade-pro" className="pf-btn" style={{ alignSelf: "flex-start" }}>{t.seePro}</Link>
      </div>
    );
  }
  const org = session.organization;
  const projects = org ? (await listOrgProjects(org.id, 1).catch(() => [])).length : 0;
  // The first step has no stored "confirmed" state, so it is never shown as done.
  const done = [false, !!org?.insurance_status, projects > 0];
  return (
    <div className="pf-stack" style={{ gap: 12, maxWidth: 860, margin: "0 auto", width: "100%" }}>
      <section className="pf-hero pf-stack" style={{ borderRadius: 20, alignItems: "center", textAlign: "center", padding: "40px 24px 56px", gap: 14 }}>
        <span className="pf-okbadge" aria-hidden>✓</span>
        <h1 className="pf-h" style={{ fontSize: 60, lineHeight: 1, letterSpacing: -2.3 }}>{t.h1a} <span style={{ color: "var(--pf-mint)" }}>{t.h1b}</span></h1>
        <span className="pf-mu" style={{ fontSize: 18 }}>{t.sub}</span>
      </section>
      {t.items.map((it, i) => (
        <Link key={it.t} href={HREF[i]} className={`pf-todo2${done[i] ? " done" : ""}`}>
          <span className="o" aria-hidden>{done[i] ? "✓" : String(i + 1).padStart(2, "0")}</span>
          <span className="pf-grow"><strong className="pf-h md">{it.t}</strong><br /><span className="pf-mu">{it.b}</span></span>
          <span className="pf-mo" style={{ letterSpacing: 0 }}>{it.time}</span>
        </Link>
      ))}
      <div className="pf-row" style={{ justifyContent: "flex-end" }}>
        <Link href="/platform" className="pf-btn" style={{ minHeight: 52 }}>{t.cta}</Link>
      </div>
      <span className="pf-mu" style={{ fontSize: 14 }}>{t.note} <Link href="/platform/refer" style={{ fontWeight: 700 }}>{fmt(t.refer, { fee: `$${REFERRAL.maxFee}` })}</Link></span>
    </div>
  );
}
