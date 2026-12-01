import type { Metadata } from "next";
import Image from "next/image";
import Link from "@/i18n/link";
import { compactDollars } from "@/lib/data/fomo";
import { awardTotals, listWinners, type Winner } from "@/lib/data/winners";
import { PHOTOS } from "@/lib/photos";
import { MemberWall } from "@/components/platform/member-wall";
import { visitorCut } from "@/lib/platform/nav";
import { platformContext } from "@/lib/platform/feed";
import { getT, setLangFrom } from "@/i18n/server";
import { getDictionary } from "@/i18n/dictionaries";
import { hasLocale } from "@/i18n/config";
import { fmt, formatNumber, plural } from "@/i18n/format";

/** Canvas board "Contract winners intelligence". Totals and ranking come from official award notices only. */
export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  return { title: getDictionary(hasLocale(lang) ? lang : "en").platformDaily.winners.metaTitle };
}

const PATH = "/platform/winners";
const TOP = 8;

export default async function PlatformWinnersPage({ params, searchParams }: { params: Promise<object>; searchParams: Promise<{ view?: string }> }) {
  const lang = await setLangFrom(params);
  const [sp, ctx] = await Promise.all([searchParams, platformContext()]);
  const t = getT("platformDaily").winners;
  const home = getT("platformCore").home;
  const { country, prefs, categories, regions } = ctx;
  const countryName = home.country[country];
  const all: Winner[] = await listWinners(country).catch(() => []);
  const totals = awardTotals(all);
  const repeat = all.filter((w) => w.awards.length >= 2).length;

  // "My trades" and "My region" come from what the visitor told the home feed.
  const myTrades = new Set(categories.filter((c) => prefs?.picks.includes(c.slug)).map((c) => c.name));
  const myRegion = regions.find((r) => r.slug === prefs?.region)?.name ?? null;
  const view = sp.view === "mine" && myTrades.size ? "mine" : sp.view === "region" && myRegion ? "region" : "all";
  const ranked = all
    .filter((w) => (view === "mine" ? w.categories.some((c) => myTrades.has(c)) : view === "region" ? w.regions.includes(myRegion as string) : true))
    .sort((a, b) => b.totalValue - a.totalValue);
  const cut = visitorCut(ranked.length, TOP, !!ctx.session);
  const shown = ranked.slice(0, cut.shown);
  const max = shown[0]?.totalValue ?? 0;
  const tab = (key: string, label: string) => (
    <Link key={key} href={key === "all" ? PATH : `${PATH}?view=${key}`} className={`pf-chip${view === key ? " on" : ""}`} aria-current={view === key ? "true" : undefined}>{label}</Link>
  );

  return (
    <div className="pf-dark pf-stack" style={{ gap: 32 }}>
      <section className="pf-wrap" style={{ gap: 32 }}>
        <div className="pf-stack" style={{ flex: "1 1 520px", gap: 14 }}>
          <div className="pf-mo">{fmt(t.eyebrow, { country: countryName })}</div>
          <h1 className="pf-h" style={{ fontSize: 64, lineHeight: 1, letterSpacing: -2.4 }}>{t.h1a} <span style={{ color: "var(--pf-mint)" }}>{t.h1b}</span></h1>
          <p className="pf-mu" style={{ margin: 0, fontSize: 18, maxWidth: 560 }}>{t.lead}</p>
          <div className="pf-wrap" style={{ gap: 10 }}>
            <Link href="/platform/buyers" className="pf-btn mint">{getT("platformBets").buyers.metaTitle}</Link>
            <Link href="/platform/projects" className="pf-btn out-navy">{getT("platformBets").projects.metaTitle}</Link>
          </div>
        </div>
        <div className="pf-winart">
          <i aria-hidden />
          <Image src={PHOTOS.retailAerial.src} alt={PHOTOS.retailAerial.alt} width={290} height={195} />
        </div>
      </section>

      <section className="pf-steps" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(240px, 100%), 1fr))" }}>
        <div className="pf-stat"><div className="n outline">{totals.value > 0 ? compactDollars(totals.value, lang) : "—"}</div><div className="pf-mu">{t.statValue}</div></div>
        <div className="pf-stat"><div className="n">{formatNumber(totals.contracts, lang)}</div><div className="pf-mu">{fmt(t.statContracts, { country: countryName })}</div></div>
        <div className="pf-stat"><div className="n outline">{formatNumber(repeat, lang)}</div><div className="pf-mu">{t.statRepeat}</div></div>
      </section>

      <section className="pf-light pf-stack" style={{ gap: 6 }}>
        <div className="pf-wrap" style={{ justifyContent: "space-between", gap: 12, paddingBottom: 8 }}>
          <h2 className="pf-h" style={{ fontSize: 28, letterSpacing: -1 }}>{t.topA} <span className="pf-hl">{t.topB}</span></h2>
          <div className="pf-wrap" style={{ gap: 8 }}>
            {tab("all", t.all)}
            {myTrades.size > 0 && tab("mine", t.mine)}
            {myRegion && tab("region", t.region)}
          </div>
        </div>
        {shown.length === 0 && <div className="pf-mu" style={{ padding: "12px 0" }}>{t.empty}</div>}
        {shown.map((w, i) => (
          <Link key={w.slug} href={`/contract-winners/${w.slug}`} className="pf-winrow">
            <span className="pf-num" style={{ width: 34, height: 34 }}>{String(i + 1).padStart(2, "0")}</span>
            <strong style={{ flex: "1 1 240px", minWidth: 0 }}>{w.name}</strong>
            <span className="bar"><i style={{ width: `${max > 0 ? Math.max(2, Math.round((100 * w.totalValue) / max)) : 0}%` }} /></span>
            <strong className="v">{w.totalValue > 0 ? compactDollars(w.totalValue, lang) : "—"}</strong>
            <span className="c">{plural(w.awards.length, t.contracts, { n: formatNumber(w.awards.length, lang) })}</span>
          </Link>
        ))}
        <MemberWall held={cut.held} />
        <span className="pf-mu" style={{ fontSize: 13, paddingTop: 8 }}>{t.note}</span>
      </section>

      <section className="pf-stack" style={{ padding: 28, borderRadius: 24, background: "var(--pf-card)", border: "1px solid var(--pf-rule-navy)", gap: 20 }}>
        <div className="pf-stack" style={{ gap: 6, maxWidth: 720 }}>
          <div className="pf-mo">{t.analysisEyebrow}</div>
          <h2 className="pf-h" style={{ fontSize: 36, lineHeight: 1.05, letterSpacing: -1.2 }}>{t.analysisA} <span style={{ color: "var(--pf-mint)" }}>{t.analysisB}</span></h2>
          <span className="pf-mu">{t.analysisLead}</span>
        </div>
        <div className="pf-steps" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(280px, 100%), 1fr))", gap: 12 }}>
          <div className="pf-deep"><div className="pf-mo">{t.decidedTag}</div><strong>{t.decidedTitle}</strong><div className="pf-mu" style={{ fontSize: 14 }}>{t.decidedBody}</div></div>
          <div className="pf-deep"><div className="pf-mo">{t.recordTag}</div><span>- {t.record1}</span><br /><span>- {t.record2}</span><br /><span>- {t.record3}</span><div className="pf-mu" style={{ fontSize: 14, paddingTop: 4 }}>{t.recordBody}</div></div>
          <div className="pf-deep" style={{ border: "1px dashed var(--pf-out-navy)" }}><div className="pf-mo" style={{ color: "var(--pf-lav)" }}>{t.privateTag}</div><strong>{t.privateTitle}</strong><div className="pf-mu" style={{ fontSize: 14 }}>{t.privateBody}</div></div>
        </div>
        <div className="pf-wrap" style={{ gap: 12 }}>
          <Link href="/intel" className="pf-btn mint">{t.analyse}</Link>
          <Link href="/buyers" className="pf-btn out-navy">{t.buyers}</Link>
        </div>
      </section>

      <section className="pf-mint pf-wrap" style={{ padding: 28, borderRadius: 24, gap: 24 }}>
        <svg aria-hidden width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="var(--pf-mint)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" style={{ flex: "none", padding: 16, borderRadius: "50%", background: "var(--pf-card)", boxSizing: "content-box", transform: "rotate(-8deg)" }}><path d="M6 3h9l4 4v14H6V3zM14 3v5h5M9 13h7M9 17h7" /></svg>
        <div style={{ flex: "1 1 340px" }}>
          <h2 className="pf-h" style={{ fontSize: 28, letterSpacing: -1, lineHeight: 1.1, color: "var(--pf-card)" }}>{t.reportTitle}</h2>
          <p style={{ margin: "6px 0 0" }}>{t.reportBody}</p>
        </div>
        <Link href="/reports/contract-winners" className="pf-btn" style={{ minHeight: 52, padding: "0 24px" }}>{t.reportCta}</Link>
      </section>
    </div>
  );
}
