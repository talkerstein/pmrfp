import type { Metadata } from "next";
import Image from "next/image";
import Link from "@/i18n/link";
import { OpportunityCard } from "@/components/platform/opportunity-card";
import type { RfpListItem } from "@/lib/data/types";
import { PHOTOS } from "@/lib/photos";
import { openTenders, platformContext } from "@/lib/platform/feed";
import { ROLE_KIND, isPersonalized, splitMatches } from "@/lib/platform/prefs";
import { getT, setLangFrom } from "@/i18n/server";
import { getDictionary } from "@/i18n/dictionaries";
import { hasLocale } from "@/i18n/config";
import { fmt } from "@/i18n/format";

/**
 * Canvas board "Supplier view - job matches and quote requests". The matches
 * are real open jobs in the trades the supplier picked. Contractors asking a
 * supplier for a price, bidder counts and supplier alerts are not built, so
 * those blocks say so and point at the quote builder and the weekly digest.
 */
export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  return { title: getDictionary(hasLocale(lang) ? lang : "en").platformMoney.supplier.metaTitle };
}

const LIMIT = 12;

export default async function PlatformSupplierPage({ params }: { params: Promise<object> }) {
  await setLangFrom(params);
  const t = getT("platformMoney").supplier;
  const home = getT("platformCore").home;
  const ctx = await platformContext();
  const { prefs, country, categories } = ctx;
  const matched = isPersonalized(prefs) && ROLE_KIND[prefs.role] === "work";
  const open = await openTenders(country);
  let jobs: RfpListItem[] = open;
  if (matched) {
    const names = new Set(categories.filter((c) => prefs.picks.includes(c.slug)).map((c) => c.name));
    const inRegion = prefs.region === "all" ? open : await openTenders(country, prefs.region);
    jobs = splitMatches(open, inRegion, names).matches;
  }
  return (
    <>
      <section className="pf-hero pf-wrap" style={{ borderRadius: 20, padding: "32px 32px 48px", gap: 32, overflow: "hidden" }}>
        <div className="pf-stack" style={{ flex: "1 1 520px", gap: 12 }}>
          <div className="pf-mo">{t.eyebrow}</div>
          <h1 className="pf-h" style={{ fontSize: 52, letterSpacing: -1.9 }}>{t.h1a} <span style={{ color: "var(--pf-mint)" }}>{t.h1b}</span></h1>
          <p className="pf-mu" style={{ margin: 0, fontSize: 18, maxWidth: 600 }}>{t.lead}</p>
        </div>
        <div className="pf-winart" style={{ flex: "0 1 340px", height: 210 }}>
          <i aria-hidden style={{ width: 210, height: 210, left: "auto", right: 0, top: 0 }} />
          <Image src={PHOTOS.loadingDocks.src} alt={PHOTOS.loadingDocks.alt} width={270} height={175} style={{ width: 270, height: 175, left: 0, right: "auto", transform: "rotate(-3deg)" }} />
        </div>
      </section>

      <div className="pf-cols" style={{ alignItems: "flex-start" }}>
        <div className="pf-main" style={{ flex: "999 1 560px" }}>
          <div className="pf-wrap" style={{ justifyContent: "space-between" }}>
            <h2 className="pf-h md" style={{ fontSize: 22 }}>{matched ? t.matches : fmt(t.all, { country: home.country[country] })}</h2>
            <Link href={`/platform?setup=${matched ? "tailor" : "role"}`} className="pf-btn out xs">{matched ? t.edit : t.setCta}</Link>
          </div>
          {!matched && <div className="pf-card pf-mu">{t.set}</div>}
          {jobs.length === 0 && <div className="pf-card pf-mu" style={{ borderStyle: "dashed" }}>{t.empty}</div>}
          {jobs.slice(0, LIMIT).map((r) => (
            <OpportunityCard key={r.slug} item={r} action={<Link href={`/platform/supplier/quote?job=${r.slug}`} className="pf-btn sm">{t.quote}</Link>} />
          ))}
          {jobs.length > LIMIT && <Link href="/platform/search" className="pf-btn out sm" style={{ alignSelf: "flex-start" }}>{t.more}</Link>}

          <h2 className="pf-h md" style={{ fontSize: 22, marginTop: 12 }}>{t.quoteTitle}</h2>
          <div className="pf-card pf-wrap" style={{ borderRadius: 18, borderStyle: "dashed", gap: 12 }}>
            <span className="pf-mu" style={{ flex: "1 1 300px" }}>{t.quoteBody}</span>
            <Link href="/platform/supplier/quote" className="pf-btn out sm">{t.quote}</Link>
          </div>
        </div>

        <aside className="pf-rail" style={{ flex: "1 1 320px", maxWidth: 400 }}>
          <section className="pf-card pf-stack" style={{ borderRadius: 20, padding: 20, gap: 8 }}>
            <strong className="pf-h md" style={{ fontSize: 18 }}>{t.alertTitle}</strong>
            <span className="pf-mu">{t.alertBody}</span>
            <Link href="/weekly-email" className="pf-btn out sm" style={{ alignSelf: "flex-start" }}>{t.alertCta}</Link>
          </section>
          <section className="pf-mint pf-stack" style={{ padding: 20, gap: 8 }}>
            <div className="pf-mo" style={{ color: "var(--pf-card)" }}>{t.promoTag}</div>
            <strong className="pf-h" style={{ fontSize: 22, color: "var(--pf-card)" }}>{t.promoTitle}</strong>
            <span>{t.promoBody}</span>
            <Link href="/platform/advertise" className="pf-btn" style={{ alignSelf: "flex-start" }}>{t.promoCta}</Link>
          </section>
        </aside>
      </div>
    </>
  );
}
