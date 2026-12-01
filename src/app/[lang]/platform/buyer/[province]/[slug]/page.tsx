import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "@/i18n/link";
import { TrackedLink } from "@/components/platform/tracked-link";
import { loadBuyers } from "@/lib/buyers/load";
import { findBuyerPage } from "@/lib/buyers/model";
import { compactDollars } from "@/lib/data/fomo";
import { getT, setLangFrom } from "@/i18n/server";
import { getDictionary } from "@/i18n/dictionaries";
import { hasLocale } from "@/i18n/config";
import { fmt, formatDate, formatNumber, plural } from "@/i18n/format";
import { tradeName } from "@/i18n/terms";

/**
 * Canvas board "Buyer intelligence and renewal radar". Open tenders, awards
 * and winners are the buyer's real record. The renewal radar is not built:
 * award notices rarely state an end date and PMRFP does not estimate one, so
 * that section says so instead of showing the design's sample rows.
 */
export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  return { title: getDictionary(hasLocale(lang) ? lang : "en").platformBets.buyers.profile };
}

const at = (d: string) => `${d.slice(0, 10)}T12:00:00Z`;

export default async function PlatformBuyerPage({ params }: { params: Promise<{ province: string; slug: string }> }) {
  const lang = await setLangFrom(params);
  const { province, slug } = await params;
  const t = getT("platformBets").buyers;
  const data = await loadBuyers().catch(() => null);
  const p = data ? findBuyerPage(data.pages, province, slug) : null;
  if (!p || !data) notFound();
  const names = new Map(data.categories.map((c) => [c.slug, tradeName(c.name, lang)]));
  const trades = p.awards.tradeSlugs.slice(0, 3).map((s) => names.get(s)).filter((s): s is string => !!s);
  const place = [p.municipality, p.province].filter(Boolean).join(", ");
  const avg = p.awards.valued > 0 ? p.awards.totalValue / p.awards.valued : 0;
  const top = p.awards.topWinners.slice(0, 5);
  const max = top[0]?.awards ?? 0;
  const tiles: { n: string; t: string; d: string; mint?: boolean }[] = [
    { n: formatNumber(p.openBids.length, lang), ...t.stats.open, mint: true },
    { n: formatNumber(p.awards.count, lang), t: t.stats.awards.t, d: p.awards.first ? fmt(t.stats.awards.d, { year: p.awards.first.slice(0, 4) }) : t.stats.awards.dNone },
    { n: avg > 0 ? compactDollars(avg, lang) : "—", ...t.stats.size },
    { n: "—", ...t.stats.renew },
  ];

  return (
    <div className="pf-stack" style={{ gap: 0 }}>
      <section className="pf-hero pf-wrap" style={{ borderRadius: 24, justifyContent: "space-between", alignItems: "flex-end", gap: 24, padding: "32px 24px 64px" }}>
        <div className="pf-stack" style={{ flex: "1 1 520px", gap: 10 }}>
          <Link href="/platform/buyers" style={{ color: "#fff", fontWeight: 700 }}>{t.back}</Link>
          <div className="pf-mo">{t.profile}</div>
          <h1 className="pf-h" style={{ fontSize: 52, lineHeight: 1, letterSpacing: -2 }}>{p.buyer.name}</h1>
          <span className="pf-mu" style={{ fontSize: 17 }}>{trades.length ? fmt(t.subTrades, { place, trades: trades.join(", ") }) : fmt(t.sub, { place })}</span>
        </div>
        <div className="pf-wrap" style={{ gap: 10 }}>
          <Link href={p.path} className="pf-btn mint" style={{ minHeight: 52, fontSize: 16 }}>{t.watch}</Link>
          <a href="#open" className="pf-btn out-navy" style={{ minHeight: 52 }}>{t.seeOpen}</a>
        </div>
      </section>

      <div className="pf-stack" style={{ gap: 24, marginTop: -36, padding: "0 16px" }}>
        <div className="pf-steps" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(240px, 100%), 1fr))", gap: 14 }}>
          {tiles.map((x) => (
            <div key={x.t} className={x.mint ? "pf-mint" : "pf-card"} style={{ padding: 20, borderRadius: 20 }}>
              <div className="pf-h" style={{ fontSize: 36, color: "inherit" }}>{x.n}</div>
              <strong>{x.t}</strong>
              <div className="pf-mu" style={{ fontSize: 14, color: x.mint ? "inherit" : undefined }}>{x.d}</div>
            </div>
          ))}
        </div>

        <div className="pf-wrap" style={{ gap: 24, alignItems: "flex-start" }}>
          <div className="pf-stack" style={{ flex: "3 1 520px", gap: 16 }}>
            <section id="open" className="pf-card" style={{ padding: 24, borderRadius: 24 }}>
              <h2 className="pf-h" style={{ fontSize: 26, marginBottom: 8 }}>{t.openTitle}</h2>
              {p.openBids.length === 0 && <span className="pf-mu">{t.noOpen}</span>}
              {p.openBids.slice(0, 8).map((b) => (
                <div key={b.slug} className="pf-lrow">
                  <span className="pf-grow">
                    <Link href={`/platform/tender/${b.slug}`} style={{ fontWeight: 700 }}>{b.title}</Link>
                    <br />
                    <span className="pf-mu" style={{ fontSize: 14 }}>{b.deadline ? fmt(t.closes, { date: formatDate(at(b.deadline), lang, { month: "short", day: "numeric" }) }) : t.noDate}</span>
                  </span>
                </div>
              ))}
            </section>

            <section className="pf-card" style={{ padding: 24, borderRadius: 24 }}>
              <div className="pf-wrap" style={{ justifyContent: "space-between", gap: 8, marginBottom: 8 }}>
                <h2 className="pf-h" style={{ fontSize: 26 }}>{t.recentTitle}</h2>
                <span className="pf-mu" style={{ fontSize: 14 }}>{t.recentSide}</span>
              </div>
              {p.awards.recent.length === 0 && <span className="pf-mu">{t.noAwards}</span>}
              {p.awards.recent.slice(0, 6).map((a) => (
                <div key={a.slug} className="pf-lrow">
                  <span className="pf-qtile">{a.date.slice(0, 4)}<small>{formatDate(at(a.date), lang, { month: "short" }).replace(".", "")}</small></span>
                  <span className="pf-grow">
                    <strong className="pf-h" style={{ fontSize: 17 }}>{a.title}</strong>
                    <br />
                    <span className="pf-mu" style={{ fontSize: 14 }}>{a.winner ?? t.individual}</span>
                  </span>
                  <span className={`pf-tag ${a.amount ? "green" : "line"}`}>{a.amount ? compactDollars(a.amount, lang) : t.undisclosed}</span>
                </div>
              ))}
            </section>

            <section className="pf-card pf-stack" style={{ padding: 24, borderRadius: 24, gap: 8 }}>
              <div className="pf-wrap" style={{ justifyContent: "space-between", gap: 8 }}>
                <h2 className="pf-h" style={{ fontSize: 26 }}>{t.radarTitle}</h2>
                <span className="pf-tag amber">{t.radarTag}</span>
              </div>
              <span className="pf-mu">{t.radarBody}</span>
            </section>
          </div>

          <aside className="pf-stack" style={{ flex: "2 1 320px", gap: 16 }}>
            {top.length > 0 && (
              <div className="pf-navy pf-stack" style={{ borderRadius: 24, padding: 22, gap: 12 }}>
                <h2 className="pf-h" style={{ fontSize: 22 }}>{t.winsTitle}</h2>
                {top.map((w) => (
                  <div key={w.name} className="pf-stack" style={{ gap: 4 }}>
                    <span className="pf-row" style={{ justifyContent: "space-between", gap: 8 }}>
                      <strong>{w.name}</strong>
                      <span className="pf-mo" style={{ letterSpacing: 0 }}>{plural(w.awards, t.winsCount)}</span>
                    </span>
                    <span className="pf-meter"><i style={{ width: `${max ? Math.max(4, Math.round((w.awards / max) * 100)) : 0}%` }} /></span>
                  </div>
                ))}
                <Link href="/platform/winners" style={{ color: "var(--pf-mint)", fontWeight: 700 }}>{t.winsAll}</Link>
              </div>
            )}
            <div className="pf-mint pf-stack" style={{ borderRadius: 24, padding: 22, gap: 8 }}>
              <span className="pf-mo" style={{ fontSize: 11, color: "inherit" }}>{t.proTag}</span>
              <strong className="pf-h" style={{ fontSize: 20, lineHeight: 1.2, color: "inherit" }}>{t.proT}</strong>
              <span>{t.proB}</span>
              <TrackedLink href="/platform/trade-pro" event="upgrade_clicked" props={{ from: "platform_buyer" }} className="pf-btn" style={{ alignSelf: "flex-start", minHeight: 48 }}>{t.proCta}</TrackedLink>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
