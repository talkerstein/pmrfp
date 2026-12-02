import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "@/i18n/link";
import { SavePill } from "@/components/platform/save-pill";
import { TrackedLink } from "@/components/platform/tracked-link";
import { TrackListingView } from "@/components/track";
import { compactDollars, daysUntil } from "@/lib/data/fomo";
import { getRfpTeaser } from "@/lib/data/rfps";
import { isOpenListing } from "@/lib/data/site-counters";
import { listWinners, type Winner } from "@/lib/data/winners";
import { deadlineTone } from "@/lib/platform/deadline";
import { openTenders, platformContext } from "@/lib/platform/feed";
import { PLATFORM_HOME } from "@/lib/platform/nav";
import { ROLE_SIGNUP } from "@/lib/platform/prefs";
import { buyerFromSummary } from "@/lib/seo/rfp-meta";
import { SITE } from "@/lib/site";
import { publicTenderSource } from "@/lib/tenders/sources";
import { getT, setLangFrom } from "@/i18n/server";
import { getDictionary } from "@/i18n/dictionaries";
import { hasLocale, localizePath } from "@/i18n/config";
import { fmt, formatDate, formatNumber, plural } from "@/i18n/format";
import { regionName, tradeName } from "@/i18n/terms";

/** Canvas board "Tender detail with contextual upgrade". Shows the public teaser only; bidding stays on the full listing. */
export async function generateMetadata({ params }: { params: Promise<{ lang: string; slug: string }> }): Promise<Metadata> {
  const { lang, slug } = await params;
  const rfp = await getRfpTeaser(slug).catch(() => null);
  return { title: rfp?.title ?? getDictionary(hasLocale(lang) ? lang : "en").platformCore.tender.notFound };
}

/** A one-event .ics file for the closing date, as a data link (nothing is stored). */
function calendarHref(title: string, deadline: string, url: string): string {
  const day = deadline.slice(0, 10).replace(/-/g, "");
  const next = new Date(Date.parse(`${deadline.slice(0, 10)}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10).replace(/-/g, "");
  const esc = (s: string) => s.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\r?\n/g, " ");
  const ics = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//PMRFP//Tender deadline//EN", "BEGIN:VEVENT", `UID:${day}-${encodeURIComponent(url)}`, `DTSTAMP:${day}T000000Z`, `DTSTART;VALUE=DATE:${day}`, `DTEND;VALUE=DATE:${next}`, `SUMMARY:${esc(title)}`, `URL:${url}`, "END:VEVENT", "END:VCALENDAR"].join("\r\n");
  return `data:text/calendar;charset=utf-8,${encodeURIComponent(ics)}`;
}

export default async function PlatformTenderPage({ params }: { params: Promise<{ lang: string; slug: string }> }) {
  const lang = await setLangFrom(params);
  const { slug } = await params;
  const [rfp, ctx] = await Promise.all([getRfpTeaser(slug).catch(() => null), platformContext()]);
  if (!rfp) notFound();
  const t = getT("platformCore").tender;
  const home = getT("platformCore").home;
  const card = getT("platform").card;
  const sources = getT("board").detail.sources;
  const save = getT("boardClient").save;
  const { country } = ctx;

  const isPublic = rfp.sourceType === "public_source";
  const src = isPublic ? publicTenderSource(rfp.slug) : null;
  const portal = src ? (sources[src.key]?.portal ?? src.portal) : null;
  const open = isOpenListing(rfp);
  const days = daysUntil(rfp.deadline);
  const tone = open ? deadlineTone(days) : "later";
  const left = !open ? t.closed : days === null ? t.noDate : days <= 0 ? t.today : days === 1 ? t.tomorrow : fmt(t.daysLeft, { n: days });
  const at = (d: string) => `${d.slice(0, 10)}T12:00:00Z`;
  const place = regionName(rfp.city ? `${rfp.city}${rfp.province ? `, ${rfp.province}` : ""}` : (rfp.regionName ?? rfp.province ?? ""), lang);
  const buyer = buyerFromSummary(rfp.summary);
  const fullHref = `/rfps/${rfp.slug}`;
  const pageUrl = `${SITE.url}${localizePath(fullHref, lang)}`;
  const trade = rfp.categories[0];

  const [similarAll, winnersAll] = await Promise.all([
    openTenders(country),
    listWinners(country).catch(() => [] as Winner[]),
  ]);
  const similar = similarAll.filter((r) => r.slug !== rfp.slug && trade && r.categories.includes(trade)).slice(0, 3);
  const inTrade = winnersAll.filter((w) => trade && w.categories.includes(trade));
  const winners = (inTrade.length >= 3 ? inTrade : winnersAll).sort((a, b) => b.totalValue - a.totalValue).slice(0, 3);
  const join = localizePath(ctx.prefs ? ROLE_SIGNUP[ctx.prefs.role] : "/sign-up?role=trade", lang);

  return (
    <div className="pf-stack" style={{ gap: 20, maxWidth: 1200 }}>
      {/* Counts the view in rfp_views, the same counter the live tender page feeds. */}
      <TrackListingView slug={rfp.slug} />
      <Link href={PLATFORM_HOME} style={{ fontWeight: 700 }}>{t.back}</Link>
      <div className="pf-cols" style={{ alignItems: "flex-start" }}>
        <div className="pf-main" style={{ flex: "999 1 560px", gap: 20 }}>
          <section className="pf-card pf-stack" style={{ padding: 24, gap: 14 }}>
            <div className="pf-tags">
              {isPublic ? <span className="pf-tag line">{card.publicTender}</span> : <span className="pf-tag navy">{card.direct}</span>}
              {trade && <span className="pf-tag">{tradeName(trade, lang)}</span>}
              {place && <span className="pf-tag">{place}</span>}
              {rfp.isDemo && <span className="pf-tag amber">{card.demo}</span>}
            </div>
            <h1 className="pf-h" style={{ fontSize: 32, lineHeight: 1.15 }}>{rfp.title}</h1>
            <div className="pf-facts">
              <div className={`f ${tone}`}>
                <div className="pf-mo">{t.closes}</div>
                <div className="pf-h md" style={{ fontSize: 22, color: "inherit" }}>{rfp.deadline ? formatDate(at(rfp.deadline), lang) : "—"}</div>
                <strong>{left}</strong>
              </div>
              <div className="f"><div className="pf-mo">{t.buyer}</div><strong>{buyer ?? t.unknown}</strong></div>
              <div className="f"><div className="pf-mo">{t.value}</div><strong>{t.noValue}</strong></div>
              <div className="f"><div className="pf-mo">{t.published}</div><strong>{rfp.publishedAt ? formatDate(at(rfp.publishedAt), lang) : t.unknown}</strong></div>
            </div>
          </section>

          <section className="pf-card pf-stack" style={{ padding: 24, gap: 10 }}>
            <h2 className="pf-h md">{t.needTitle}</h2>
            <p className="pf-mu" style={{ margin: 0 }}>{rfp.summary || t.needEmpty}</p>
          </section>

          <section className="pf-card pf-stack" style={{ padding: 24, gap: 10 }}>
            <h2 className="pf-h md">{t.fromTitle}</h2>
            <div className="pf-steps">
              <div><div className="pf-mo">{t.source}</div><strong>{portal ? fmt(t.sourcePublic, { portal }) : t.sourcePm}</strong></div>
              <div><div className="pf-mo">{t.howTo}</div><strong>{isPublic ? t.howToPublic : t.howToPm}</strong></div>
            </div>
            <Link href={fullHref} className="pf-railink" style={{ fontWeight: 700 }}>{t.full}</Link>
            {isPublic && <span className="pf-mu" style={{ fontSize: 13 }}>{t.notAffiliated}</span>}
          </section>

          {winners.length > 0 && (
            <section className="pf-card pf-stack" style={{ padding: 24, gap: 12 }}>
              <h2 className="pf-h md">{t.winnersTitle}</h2>
              <span className="pf-mu">{fmt(t.winnersSub, { country: home.country[country] })}</span>
              <div>
                {winners.map((w) => (
                  <div key={w.slug} className="pf-line">
                    <strong>{w.name}</strong>
                    <span>
                      {w.totalValue > 0 && <strong style={{ color: "var(--pf-green)" }}>{compactDollars(w.totalValue, lang)}</strong>}
                      {w.totalValue > 0 && " - "}
                      {plural(w.awards.length, t.contracts, { n: formatNumber(w.awards.length, lang) })}
                    </span>
                  </div>
                ))}
              </div>
              <Link href="/platform/winners" className="pf-railink" style={{ fontWeight: 700 }}>{t.exploreWinners}</Link>
            </section>
          )}
        </div>

        <aside className="pf-rail" style={{ flex: "1 1 300px", maxWidth: 380 }}>
          <section className="pf-card strong pf-stack" style={{ padding: 20, gap: 10 }}>
            {ctx.canSave ? (
              <SavePill slug={rfp.slug} initialSaved={ctx.saved.has(rfp.slug)} label={t.save} savedLabel={t.saved} errorLabel={t.saveError} wide />
            ) : (
              <a href={join} className="pf-btn" style={{ minHeight: 52, fontSize: 16 }}>{ctx.session ? save.save : t.joinToSave}</a>
            )}
            {open && rfp.deadline && (
              <a href={calendarHref(fmt(t.calendarTitle, { title: rfp.title }), rfp.deadline, pageUrl)} download="pmrfp-tender-deadline.ics" className="pf-btn out">
                {fmt(t.calendar, { date: formatDate(at(rfp.deadline), lang, { month: "short", day: "numeric" }) })}
              </a>
            )}
            <a href={`mailto:?subject=${encodeURIComponent(fmt(t.shareSubject, { title: rfp.title }))}&body=${encodeURIComponent(pageUrl)}`} className="pf-btn out">{t.share}</a>
            {open && <Link href={`/platform/should-bid?tender=${rfp.slug}`} className="pf-btn out">{getT("platformBets").shouldBid.metaTitle}</Link>}
            <div className="pf-tip"><strong>{t.tipLabel}</strong> {t.tip}</div>
          </section>

          {!ctx.session?.hasTradeAccess && (
            <section className="pf-navy pf-stack" style={{ borderRadius: 14, padding: 20, gap: 10 }}>
              <div className="pf-mo" style={{ color: "var(--pf-lav)" }}>{t.proTag}</div>
              <strong className="pf-h md" style={{ lineHeight: 1.2 }}>{open && tone !== "later" ? t.proSoon : t.proTitle}</strong>
              <span className="pf-mu">{t.proBody}</span>
              <TrackedLink href="/platform/trade-pro" event="upgrade_clicked" props={{ from: "platform_tender" }} className="pf-btn mint">{t.proCta}</TrackedLink>
            </section>
          )}

          {similar.length > 0 && (
            <section className="pf-card pf-stack" style={{ padding: 20, gap: 10 }}>
              <strong className="pf-h md" style={{ fontSize: 17 }}>{t.similar}</strong>
              {similar.map((r) => (
                <Link key={r.slug} href={`/platform/tender/${r.slug}`} className="pf-simrow">
                  <strong className={deadlineTone(daysUntil(r.deadline))}>{r.deadline ? formatDate(at(r.deadline), lang, { month: "short", day: "numeric" }) : "—"}</strong>
                  <span>{r.title}</span>
                </Link>
              ))}
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}
