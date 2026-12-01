import type { Metadata } from "next";
import Link from "@/i18n/link";
import { QuoteBuilder } from "@/components/platform/money-widgets";
import { getSession } from "@/lib/access/access";
import { getRfpTeaser } from "@/lib/data/rfps";
import { getT, setLangFrom } from "@/i18n/server";
import { getDictionary } from "@/i18n/dictionaries";
import { LOCALE_TAG, hasLocale } from "@/i18n/config";

/**
 * Canvas board "Supplier sends a quote". There is nowhere to send a supply
 * quote yet, so this is a working quote builder the supplier prints or saves
 * as a PDF: totals are computed in the browser and nothing is stored or sent.
 */
export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  return { title: getDictionary(hasLocale(lang) ? lang : "en").platformMoney.quote.metaTitle };
}

export default async function PlatformSupplierQuotePage({ params, searchParams }: { params: Promise<object>; searchParams: Promise<{ job?: string }> }) {
  const lang = await setLangFrom(params);
  const t = getT("platformMoney").quote;
  const sp = await searchParams;
  const [session, job] = await Promise.all([
    getSession().catch(() => null),
    sp.job ? getRfpTeaser(sp.job).catch(() => null) : Promise.resolve(null),
  ]);
  return (
    <div className="pf-stack" style={{ gap: 16, maxWidth: 1200 }}>
      <Link href="/platform/supplier" className="pf-noprint" style={{ fontWeight: 700 }}>{t.back}</Link>
      <span className="pf-tag amber pf-noprint" style={{ alignSelf: "flex-start" }}>{t.tag}</span>
      <div className="pf-mo">{job ? `${t.forJob}: ${job.title}` : t.eyebrow}</div>
      <h1 className="pf-h" style={{ fontSize: 38, letterSpacing: -1.3 }}>{t.h1a} <span className="pf-hl" style={{ borderRadius: 12, padding: "0 10px" }}>{t.h1b}</span></h1>
      <p className="pf-mu pf-noprint" style={{ margin: 0, maxWidth: 760 }}>{t.lead}</p>
      <QuoteBuilder
        t={{ ...t, itemsOne: t.items.one, itemsOther: t.items.other }}
        company={session?.organization?.name ?? t.yourCompany}
        job={job?.title ?? null}
        locale={LOCALE_TAG[lang]}
      >
        <div className="pf-tip" style={{ color: "var(--pf-green-ink)", fontSize: 15, borderRadius: 18 }}><strong>{t.winBold}</strong> {t.winRest}</div>
      </QuoteBuilder>
    </div>
  );
}
