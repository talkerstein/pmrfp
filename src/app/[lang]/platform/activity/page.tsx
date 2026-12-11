import type { Metadata } from "next";
import Link from "@/i18n/link";
import { isDemoMode } from "@/lib/access/access";
import { requirePlatformAdmin } from "@/lib/platform/admin";
import { SITE_EVENTS } from "@/lib/tracking/events";
import { EMPTY_REPORT, marketView, pct, type RawReport } from "@/lib/tracking/report";
import { loadSiteReport } from "@/lib/tracking/report-server";
import { setLangFrom } from "@/i18n/server";

/**
 * Canvas board "Admin - activity tracking". Admin-only, in English
 * (src/i18n/README.md). The funnel and the counts are the same first-party
 * numbers as /admin/analytics. The design's per-job table and live log need
 * per-person event rows the site does not keep, so they are named as not
 * recorded instead of being filled with sample rows.
 */
export const metadata: Metadata = { title: "Activity · Admin" };

const PATH = "/platform/activity";
const RANGES = [7, 30, 90] as const;
const MARKETS = [["CA", "Canada"], ["US", "United States"]] as const;
const num = (n: number) => n.toLocaleString("en-CA");

export default async function PlatformActivityPage({ params, searchParams }: { params: Promise<object>; searchParams: Promise<{ days?: string; market?: string }> }) {
  await setLangFrom(params);
  await requirePlatformAdmin();
  const sp = await searchParams;
  const days = RANGES.find((d) => String(d) === sp.days) ?? 30;
  const market = sp.market === "US" ? "US" : "CA";
  const marketName = market === "CA" ? "Canada" : "United States";
  let report: RawReport = EMPTY_REPORT;
  let failed = false;
  if (!isDemoMode()) {
    try {
      report = (await loadSiteReport(days)) ?? report;
    } catch {
      failed = true;
    }
  }
  const v = marketView(report, market);
  const steps = v.funnel.shared;
  const top = steps[0]?.n ?? 0;
  const href = (d: number, m: string) => `${PATH}?days=${d}&market=${m}`;
  const tiles = [
    { l: "VISITORS", n: v.visitors, s: `last ${days} days` },
    { l: "PAGE VIEWS", n: v.pageViews, s: `last ${days} days` },
    { l: "SIGN-UPS", n: v.signups, s: `last ${days} days` },
    { l: "ACCOUNTS", n: report.accounts?.total ?? 0, s: "all time, both countries" },
  ];

  return (
    <div className="pf-stack" style={{ gap: 20 }}>
      <div className="pf-wrap" style={{ gap: 10, alignItems: "center" }}>
        <h1 className="pf-h pf-grow" style={{ fontSize: 36, letterSpacing: -1.2 }}>Where people go. <span className="pf-hl" style={{ borderRadius: 12, padding: "0 10px" }}>Where they stop.</span></h1>
        {RANGES.map((d) => <Link key={d} href={href(d, market)} className={`pf-chip${d === days ? " on" : ""}`}>Last {d} days</Link>)}
        {MARKETS.map(([m, name]) => <Link key={m} href={href(days, m)} className={`pf-chip${m === market ? " on" : ""}`}>{name}</Link>)}
      </div>
      <p className="pf-mu"><a href="https://db-ip.com">IP Geolocation by DB-IP</a></p>
      {failed && <div className="pf-tag red" style={{ alignSelf: "flex-start" }}>The report could not be read. Numbers below are empty, not zero.</div>}

      <div className="pf-wrap" style={{ gap: 20, alignItems: "stretch" }}>
        <section className="pf-navy pf-stack" style={{ flex: "2 1 560px", borderRadius: 20, padding: 24, gap: 12 }}>
          <div className="pf-wrap" style={{ justifyContent: "space-between", gap: 8 }}>
            <h2 className="pf-h" style={{ fontSize: 20 }}>Signup funnel</h2>
            <span className="pf-mo" style={{ color: "var(--pf-lav)" }}>People - % of step before</span>
          </div>
          {steps.length === 0 && <span className="pf-mu">No funnel data for this range.</span>}
          {steps.map((s) => {
            const leak = v.leak?.to === s.label;
            return (
              <div key={s.key} className="pf-funnel">
                <span>{s.label}</span>
                <span className="tr"><i className={leak ? "leak" : undefined} style={{ width: `${top ? Math.round((s.n / top) * 100) : 0}%` }} /></span>
                <strong style={{ textAlign: "right", fontFamily: "var(--pf-fp)" }}>{num(s.n)}</strong>
                <span style={{ textAlign: "right", color: leak ? "#FFB4A8" : "var(--pf-lav)" }}>{s.fromPrev === null ? "" : pct(s.fromPrev)}</span>
              </div>
            );
          })}
          {v.leak && (
            <div style={{ background: "var(--pf-card)", border: "1px solid #5D60A6", borderRadius: 14, padding: "12px 14px" }}>
              <strong style={{ color: "var(--pf-mint)" }}>Biggest leak:</strong> {v.leak.from} to {v.leak.to}. {v.leak.toN} of {v.leak.fromN} went on ({pct(v.leak.kept)}).
            </div>
          )}
        </section>
        <section className="pf-steps" style={{ flex: "1 1 320px", gridTemplateColumns: "1fr 1fr", gap: 12, alignContent: "start" }}>
          {tiles.map((x) => (
            <div key={x.l} className="pf-card" style={{ padding: 18, borderRadius: 18 }}>
              <div className="pf-mo" style={{ fontSize: 11 }}>{x.l}</div>
              <div className="pf-h" style={{ fontSize: 34 }}>{num(x.n)}</div>
              <div className="pf-mu" style={{ fontSize: 13 }}>{x.s}</div>
            </div>
          ))}
        </section>
      </div>

      <section className="pf-card" style={{ borderRadius: 20, overflowX: "auto" }}>
        <table className="pf-table">
          <caption>Other activity <span>distinct people, {marketName}, last {days} days</span></caption>
          <thead><tr><th>Event</th><th>People</th></tr></thead>
          <tbody>
            {v.activity.length === 0 && <tr><td colSpan={2}>Nothing recorded in this range.</td></tr>}
            {v.activity.map((a) => <tr key={a.event}><td>{a.event.replace(/_/g, " ")}</td><td className="v">{num(a.n)}</td></tr>)}
          </tbody>
        </table>
      </section>

      <div className="pf-wrap" style={{ gap: 20, alignItems: "stretch" }}>
        <section className="pf-card pf-stack" style={{ flex: "2 1 560px", padding: 20, borderRadius: 20, gap: 8 }}>
          <div className="pf-wrap" style={{ justifyContent: "space-between", gap: 8 }}>
            <h2 className="pf-h" style={{ fontSize: 20 }}>Per job and live log</h2>
            <span className="pf-tag amber">Not recorded yet</span>
          </div>
          <span className="pf-mu">The design shows who viewed, saved and quoted on each job, and a live log by person. The site records events as counts by country and role, not as rows per person or per job, and it has no supplier quote events. Building this needs new tracking tables from Dev.</span>
          <Link href="/admin/analytics" style={{ fontWeight: 700 }}>Open the full site analytics</Link>
        </section>
        <section className="pf-card pf-stack" style={{ flex: "1 1 320px", padding: 20, borderRadius: 20, gap: 8 }}>
          <h2 className="pf-h" style={{ fontSize: 20 }}>What gets recorded</h2>
          <span className="pf-mu">Each event stores the country, the role group and a count. These are the events the site records today.</span>
          <div className="pf-wrap" style={{ gap: 6 }}>
            {SITE_EVENTS.map((e) => <span key={e} className="pf-mo" style={{ fontSize: 11, letterSpacing: 0, textTransform: "none", background: "var(--pf-chip)", borderRadius: 4, padding: "4px 8px" }}>{e.replace(/_/g, " ")}</span>)}
          </div>
        </section>
      </div>
    </div>
  );
}
