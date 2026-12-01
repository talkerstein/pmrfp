import type { Metadata } from "next";
import Link from "@/i18n/link";
import { ShouldBid } from "@/components/platform/bets-widgets";
import { getRfpTeaser } from "@/lib/data/rfps";
import { getLang, getT, setLangFrom } from "@/i18n/server";
import { getDictionary } from "@/i18n/dictionaries";
import { hasLocale, localizePath } from "@/i18n/config";

/**
 * Canvas board "Should I bid?" (a proposed tool). It counts the visitor's own
 * six answers in the browser. The design's "Bidding / Still deciding /
 * Passed" statuses do not exist, so the button opens the tender, where it can
 * be saved, or the search.
 */
export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  return { title: getDictionary(hasLocale(lang) ? lang : "en").platformBets.shouldBid.metaTitle };
}

export default async function PlatformShouldBidPage({ params, searchParams }: { params: Promise<object>; searchParams: Promise<{ tender?: string }> }) {
  await setLangFrom(params);
  const lang = getLang();
  const t = getT("platformBets").shouldBid;
  const slug = (await searchParams).tender;
  const rfp = slug && /^[a-z0-9-]{1,200}$/.test(slug) ? await getRfpTeaser(slug).catch(() => null) : null;
  const tenderPath = rfp ? `/platform/tender/${rfp.slug}` : "/platform/search";
  return (
    <div className="pf-stack" style={{ gap: 12, maxWidth: 1160 }}>
      <div className="pf-wrap" style={{ justifyContent: "space-between", gap: 12 }}>
        {rfp ? <Link href={`/platform/tender/${rfp.slug}`} style={{ fontWeight: 700 }}>{t.back}</Link> : <span />}
        <span className="pf-tag amber">{t.tag}</span>
      </div>
      <div className="pf-mo">{rfp ? [rfp.title, ...rfp.categories.slice(0, 1)].join(" - ") : t.eyebrowNone}</div>
      <h1 className="pf-h" style={{ fontSize: 48, letterSpacing: -1.8, lineHeight: 1 }}>{t.h1a} <span className="pf-hl" style={{ borderRadius: 12, padding: "0 10px" }}>{t.h1b}</span></h1>
      <ShouldBid t={t} tenderHref={localizePath(tenderPath, lang)} searchHref={localizePath("/platform/search", lang)} />
    </div>
  );
}
