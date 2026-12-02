import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "@/i18n/link";
import { PriceLine } from "@/components/v3-pages/price";
import { TrackedLink } from "@/components/platform/tracked-link";
import { getSession } from "@/lib/access/access";
import { checkoutPath } from "@/lib/billing/checkout-flow";
import { listOrgProjects } from "@/lib/data/projects";
import { getRfpTeaser } from "@/lib/data/rfps";
import { insuranceText } from "@/lib/organizations/insurance";
import { PRICING } from "@/lib/site";
import { getT, setLangFrom } from "@/i18n/server";
import { getDictionary } from "@/i18n/dictionaries";
import { hasLocale, localizePath } from "@/i18n/config";
import { fmt, formatDate, formatNumber, plural } from "@/i18n/format";
import { tradeName } from "@/i18n/terms";

/**
 * Canvas board "Trade responds to a job". The response itself is sent from
 * the live listing (the express-interest form, which owns the Trade Pro check
 * and the property manager's inbox); this page shows what goes with it.
 */
export async function generateMetadata({ params }: { params: Promise<{ lang: string; slug: string }> }): Promise<Metadata> {
  const { lang, slug } = await params;
  const rfp = await getRfpTeaser(slug).catch(() => null);
  return { title: rfp?.title ?? getDictionary(hasLocale(lang) ? lang : "en").platformMoney.respond.notFound };
}

export default async function PlatformRespondPage({ params }: { params: Promise<{ lang: string; slug: string }> }) {
  const lang = await setLangFrom(params);
  const { slug } = await params;
  const [rfp, session] = await Promise.all([getRfpTeaser(slug).catch(() => null), getSession().catch(() => null)]);
  if (!rfp) notFound();
  const t = getT("platformMoney").respond;
  const org = session?.organization ?? null;
  const projects = org ? (await listOrgProjects(org.id, 12).catch(() => [])).length : 0;
  const isPublic = rfp.sourceType === "public_source";
  const full = `/rfps/${rfp.slug}`;
  const at = rfp.deadline ? `${rfp.deadline.slice(0, 10)}T12:00:00Z` : null;
  const row = (ok: boolean, label: string) => (
    <div className="pf-row" style={{ alignItems: "flex-start" }}>
      <strong style={{ color: ok ? "var(--pf-green)" : "var(--pf-red)" }}>{ok ? "✓" : "!"}</strong>
      <span className="pf-grow">{label}{!ok && <> <Link href="/dashboard/company" style={{ fontWeight: 700 }}>{t.fix}</Link></>}</span>
    </div>
  );

  return (
    <div className="pf-cols" style={{ alignItems: "flex-start", maxWidth: 1160 }}>
      <div className="pf-main" style={{ flex: "999 1 520px" }}>
        <section className="pf-navy pf-row" style={{ padding: 20, gap: 16, alignItems: "flex-start" }}>
          <div className="pf-tile" style={{ background: "var(--pf-mint)", color: "var(--pf-card)" }}>
            <div className="k" style={{ fontSize: 10 }}>{isPublic ? t.closes : t.quotesBy}</div>
            <div className="n">{rfp.deadline ? Number(rfp.deadline.slice(8, 10)) : "—"}</div>
            <div className="m">{at ? formatDate(at, lang, { month: "short" }).replace(".", "") : ""}</div>
          </div>
          <div className="pf-stack pf-grow" style={{ gap: 6 }}>
            <div className="pf-mo" style={{ fontSize: 11 }}>{[isPublic ? t.publicTender : t.direct, rfp.categories[0] ? tradeName(rfp.categories[0], lang) : null].filter(Boolean).join(" - ")}</div>
            <strong className="pf-h" style={{ fontSize: 22 }}>{rfp.title}</strong>
            {rfp.summary && <span className="pf-mu">{rfp.summary}</span>}
          </div>
        </section>

        <h1 className="pf-h lg">{t.h1a} <span className="pf-hl">{t.h1b}</span></h1>

        <section className="pf-card pf-stack" style={{ borderRadius: 20, padding: 24, gap: 12 }}>
          <strong className="pf-h md">{t.how}</strong>
          <span className="pf-mu">{isPublic ? t.howPublic : t.howPm}</span>
          {session ? (
            <Link href={full} className="pf-btn" style={{ minHeight: 56, fontSize: 17 }}>{isPublic ? t.ctaPublic : t.cta}</Link>
          ) : (
            <a href={localizePath(`/platform/sign-in?next=${encodeURIComponent(`/platform/respond/${rfp.slug}`)}`, lang)} className="pf-btn" style={{ minHeight: 56, fontSize: 17 }}>{t.signIn}</a>
          )}
        </section>
      </div>

      <aside className="pf-rail" style={{ flex: "1 1 320px", maxWidth: 400 }}>
        <section className="pf-card pf-stack" style={{ borderRadius: 20, padding: 20, gap: 10 }}>
          <strong className="pf-h md" style={{ fontSize: 18 }}>{t.sentTitle}</strong>
          {org ? (
            <>
              {row(true, `${t.sentProfile}: ${org.name}`)}
              {row(!!org.insurance_status, org.insurance_status ? fmt(t.sentInsurance, { status: insuranceText(org.insurance_status, lang) ?? "" }) : t.sentNoInsurance)}
              {row(projects > 0, projects > 0 ? plural(projects, t.sentProjects, { n: formatNumber(projects, lang) }) : t.sentNoProjects)}
            </>
          ) : (
            <>
              <span className="pf-mu">{t.noCompany}</span>
              <Link href="/sign-up?role=trade" className="pf-btn out sm" style={{ alignSelf: "flex-start" }}>{t.listCompany}</Link>
            </>
          )}
        </section>

        {!isPublic && !session?.hasTradeAccess && (
          <section className="pf-mint pf-stack" style={{ padding: 20, gap: 8 }}>
            <div className="pf-mo" style={{ color: "var(--pf-card)" }}>{t.proTag}</div>
            <strong className="pf-h md" style={{ color: "var(--pf-card)" }}>{t.proTitle}</strong>
            <span><PriceLine tpl={t.proBody} cad={{ annual: PRICING.proAnnual }} lang={lang} /></span>
            <TrackedLink href={checkoutPath("pro", "annual")} event="upgrade_clicked" props={{ from: "platform_respond" }} className="pf-btn" style={{ alignSelf: "flex-start" }}>{t.proCta}</TrackedLink>
          </section>
        )}
      </aside>
    </div>
  );
}
