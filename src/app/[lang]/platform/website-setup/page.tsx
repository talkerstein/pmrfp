import type { Metadata } from "next";
import Link from "@/i18n/link";
import { WebsiteWizard } from "@/components/platform/website-wizard";
import { Money } from "@/components/v3-pages/price";
import { getSession } from "@/lib/access/access";
import { PHOTOS } from "@/lib/photos";
import { WEBSITE_MONTHLY_CAD } from "@/lib/platform/website";
import { getT, setLangFrom } from "@/i18n/server";
import { getDictionary } from "@/i18n/dictionaries";
import { hasLocale, localizePath } from "@/i18n/config";

/**
 * Canvas board "Website onboarding - $49 / month". The walk-through is real;
 * the add-on has no checkout yet, so the last step is a request through the
 * contact page and nothing is charged or stored.
 */
export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  return { title: getDictionary(hasLocale(lang) ? lang : "en").platformAudience.website.metaTitle };
}

export default async function PlatformWebsiteSetupPage({ params }: { params: Promise<object> }) {
  const lang = await setLangFrom(params);
  const t = getT("platformAudience").website;
  const session = await getSession().catch(() => null);
  const org = session?.organization ?? null;
  const title = (
    <h1 className="pf-h" style={{ fontSize: 38, letterSpacing: -1.3 }}>{t.h1a} <span className="pf-hl" style={{ borderRadius: 12, padding: "0 10px" }}>{t.h1b}</span></h1>
  );
  if (!org) {
    return (
      <div className="pf-stack" style={{ gap: 16, maxWidth: 720 }}>
        {title}
        <div className="pf-card pf-stack" style={{ padding: 32, borderRadius: 20, gap: 12 }}>
          <strong className="pf-h md">{t.signInTitle}</strong>
          <span className="pf-mu">{t.signInBody}</span>
          <div className="pf-wrap">
            <a href={localizePath(`/platform/sign-in?next=${encodeURIComponent("/platform/website-setup")}`, lang)} className="pf-btn">{t.signIn}</a>
            <Link href="/sign-up?role=trade" className="pf-btn out">{t.list}</Link>
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="pf-stack" style={{ gap: 16, maxWidth: 1240 }}>
      {title}
      <WebsiteWizard
        t={t}
        company={org.name || t.yourCompany}
        line={org.short_description || org.name || t.yourCompany}
        address={`pmrfp.com/directory/${org.slug}`}
        photo={PHOTOS.roof.src}
        sendHref={localizePath("/contact", lang)}
      >
        <section className="pf-navy pf-stack" style={{ padding: 20, gap: 8 }}>
          <div><span className="pf-h" style={{ fontSize: 40, color: "var(--pf-mint)" }}><Money cad={WEBSITE_MONTHLY_CAD} lang={lang} /></span> <span className="pf-mu">{t.perMonth}</span></div>
          <span>- {t.f1}</span><span>- {t.f2}</span><span>- {t.f3}</span><span>- {t.f4}</span>
          <span className="pf-mu" style={{ fontSize: 14 }}>{t.priceNote}</span>
        </section>
      </WebsiteWizard>
    </div>
  );
}
