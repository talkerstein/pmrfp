import type { Metadata } from "next";
import Link from "@/i18n/link";
import { Money } from "@/components/v3-pages/price";
import { TrackedLink } from "@/components/platform/tracked-link";
import { checkoutPath } from "@/lib/billing/checkout-flow";
import { daysUntil } from "@/lib/data/fomo";
import { deadlineTone } from "@/lib/platform/deadline";
import { openTenders, platformContext } from "@/lib/platform/feed";
import { ALL_REGION, isPersonalized, splitMatches } from "@/lib/platform/prefs";
import { PRICING } from "@/lib/site";
import { getT, setLangFrom } from "@/i18n/server";
import { getDictionary } from "@/i18n/dictionaries";
import { hasLocale } from "@/i18n/config";
import { fmt, formatNumber, plural } from "@/i18n/format";
import { tradeName } from "@/i18n/terms";

/**
 * Canvas board "Your opportunity report". The counts are the visitor's own:
 * open tenders in the trades and area they picked on the home feed. The
 * design's "already closed, you were not told in time" tile needs a history
 * the board does not keep per visitor, so it is replaced by what else is open.
 */
export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  return { title: getDictionary(hasLocale(lang) ? lang : "en").platformBets.report.metaTitle };
}

const TONE = { now: "red", soon: "amber", later: "green" } as const;

export default async function PlatformReportPage({ params, searchParams }: { params: Promise<object>; searchParams: Promise<{ plan?: string }> }) {
  const lang = await setLangFrom(params);
  const [sp, ctx] = await Promise.all([searchParams, platformContext()]);
  const t = getT("platformBets").report;
  const home = getT("platformCore").home;
  const { prefs, country, categories, regions } = ctx;

  if (!isPersonalized(prefs) || prefs.role === "realestate") {
    return (
      <div className="pf-dark pf-stack" style={{ gap: 14, maxWidth: 720 }}>
        <h1 className="pf-h" style={{ fontSize: 44, letterSpacing: -1.6 }}>{t.setupT}</h1>
        <p className="pf-mu" style={{ margin: 0, fontSize: 18 }}>{t.setupB}</p>
        <Link href="/platform" className="pf-btn mint" style={{ alignSelf: "flex-start", minHeight: 52 }}>{t.setupCta}</Link>
      </div>
    );
  }

  const picked = categories.filter((c) => prefs.picks.includes(c.slug));
  const region = regions.find((r) => r.slug === prefs.region);
  const [inCountry, inRegion] = await Promise.all([
    openTenders(country),
    prefs.region === ALL_REGION ? openTenders(country) : openTenders(country, prefs.region),
  ]);
  const { matches, others } = splitMatches(inCountry, inRegion, new Set(picked.map((c) => c.name)));
  const week = matches.filter((r) => {
    const d = daysUntil(r.deadline);
    return d !== null && d <= 7;
  }).length;
  const monthly = sp.plan === "month";
  const tiles: { n: number; t: string; d: string; mint?: boolean }[] = [
    { n: matches.length, ...t.tiles.match, mint: true },
    { n: week, ...t.tiles.week },
    { n: others.length, t: fmt(t.tiles.other.t, { country: home.country[country] }), d: t.tiles.other.d },
  ];

  return (
    <div className="pf-dark pf-wrap" style={{ gap: 32, alignItems: "flex-start" }}>
      <div className="pf-stack" style={{ flex: "999 1 560px", gap: 20 }}>
        <div className="pf-mo">{fmt(t.eyebrow, { trades: picked.slice(0, 2).map((c) => tradeName(c.name, lang)).join(", "), place: region?.name ?? home.country[country] })}</div>
        <h1 className="pf-h" style={{ fontSize: 64, lineHeight: 0.98, letterSpacing: -2.5 }}>{t.h1a} <span style={{ color: "var(--pf-mint)" }}>{t.h1b}</span> {t.h1c}</h1>
        <div className="pf-steps" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(220px, 100%), 1fr))", gap: 14 }}>
          {tiles.map((x) => (
            <div key={x.t} className={x.mint ? "pf-mint" : "pf-stat"} style={{ padding: 22, borderRadius: 22 }}>
              <div className="pf-h" style={{ fontSize: 60, letterSpacing: -2.5, color: x.mint ? "var(--pf-card)" : "#fff" }}>{formatNumber(x.n, lang)}</div>
              <strong>{x.t}</strong>
              <div style={{ fontSize: 14, opacity: 0.8 }}>{x.d}</div>
            </div>
          ))}
        </div>
        <section className="pf-stat" style={{ padding: 24, borderRadius: 24 }}>
          <h2 className="pf-h" style={{ fontSize: 22, marginBottom: 8 }}>{t.threeTitle}</h2>
          {matches.length === 0 && <span className="pf-mu">{t.none}</span>}
          {matches.slice(0, 3).map((r) => {
            const d = daysUntil(r.deadline);
            return (
              <div key={r.slug} className="pf-lrow">
                <span className="pf-grow">
                  <strong className="pf-h" style={{ fontSize: 17 }}>{r.title}</strong>
                  <br />
                  <span className="pf-mu" style={{ fontSize: 14 }}>{[r.city, r.province].filter(Boolean).join(", ")}</span>
                </span>
                <span className={`pf-tag ${TONE[deadlineTone(d)]}`}>{d === null ? t.noDate : d <= 0 ? t.closesToday : plural(d, t.closesIn)}</span>
                <Link href={`/platform/tender/${r.slug}`} style={{ color: "var(--pf-mint)", fontWeight: 700 }}>{t.open}</Link>
              </div>
            );
          })}
          {matches.length > 3 && <div className="pf-lrow pf-mu">{fmt(t.more, { n: formatNumber(matches.length - 3, lang) })}</div>}
        </section>
      </div>

      <aside className="pf-mint pf-stack" style={{ flex: "1 1 320px", maxWidth: 400, borderRadius: 28, padding: 28, gap: 12 }}>
        <span className="pf-mo" style={{ color: "inherit" }}>{t.proTag}</span>
        <strong className="pf-h" style={{ fontSize: 30, lineHeight: 1.05, letterSpacing: -1, color: "inherit" }}>{t.proT}</strong>
        {t.points.map((p) => <span key={p}>- {p}</span>)}
        <div className="pf-row" style={{ gap: 8, alignItems: "stretch" }}>
          <Link href="/platform/report" className={`pf-pick${monthly ? "" : " on"}`} aria-current={monthly ? undefined : "true"}>
            <strong className="pf-h" style={{ fontSize: 22, color: "inherit" }}><Money cad={PRICING.proAnnual} lang={lang} /></strong>
            <br />
            <span style={{ fontSize: 13 }}>{t.year}</span>
          </Link>
          <Link href="/platform/report?plan=month" className={`pf-pick${monthly ? " on" : ""}`} aria-current={monthly ? "true" : undefined}>
            <strong className="pf-h" style={{ fontSize: 22, color: "inherit" }}><Money cad={PRICING.proMonthly} lang={lang} /></strong>
            <br />
            <span style={{ fontSize: 13 }}>{t.month}</span>
          </Link>
        </div>
        <TrackedLink href={checkoutPath("pro", monthly ? "monthly" : "annual")} event="upgrade_clicked" props={{ from: "platform_report" }} className="pf-btn" style={{ minHeight: 56, fontSize: 17 }}>{t.start}</TrackedLink>
        <Link href="/platform" style={{ textAlign: "center", fontWeight: 700, color: "var(--pf-card)" }}>{t.stay}</Link>
      </aside>
    </div>
  );
}
