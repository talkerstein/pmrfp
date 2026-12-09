/**
 * Advertiser report and CSV. Counts come straight from decisions, events and
 * inquiries of ONE advertiser's campaign, in the current environment only
 * (test data never mixes with live). See docs/ads/README.md for the metric
 * dictionary.
 */
import type { D1Binding } from "@/lib/d1/contracts";
import type { AdsEnvironment } from "./config";
import { breakdownRow, COHORT_MIN, forecast, rate, type ReportedRow } from "./metrics";
import { all, first } from "./store";

export interface CampaignReport {
  environment: AdsEnvironment;
  from: string;
  to: string;
  served: number;
  rendered: number;
  measurable: number;
  viewable: number;
  clicks: number;
  invalidEvents: number;
  inquiries: number;
  qualified: number;
  salesReported: number;
  salesValueMinor: number | null;
  salesCurrency: string | null;
  measurableRate: number | null;
  viewableRate: number | null;
  clickRate: number | null;
  inquiryRate: number | null;
  byPlacement: ReportedRow[];
  byRegion: ReportedRow[];
  forecast: ReturnType<typeof forecast>;
  daily: { day: string; served: number; viewable: number; clicks: number }[];
}

type Count = { k: string; n: number };

export async function campaignReport(db: D1Binding, advertiserId: string, campaignId: string, env: AdsEnvironment, range: { from: string; to: string }): Promise<CampaignReport | null> {
  const own = await first(db, "SELECT 1 AS x FROM ad_campaigns WHERE id = ? AND advertiser_id = ?", campaignId, advertiserId);
  if (!own) return null;
  const toEnd = `${range.to}T23:59:59.999Z`;
  const [served, events, invalid, inq, sales, placements, regions, daily] = await Promise.all([
    first<{ n: number }>(db, "SELECT COUNT(*) AS n FROM ad_decisions WHERE campaign_id = ? AND advertiser_id = ? AND environment = ? AND preview = 0 AND created_at BETWEEN ? AND ?", campaignId, advertiserId, env, range.from, toEnd),
    all<Count>(db, "SELECT kind AS k, COUNT(*) AS n FROM ad_events WHERE campaign_id = ? AND advertiser_id = ? AND environment = ? AND valid = 1 AND received_at BETWEEN ? AND ? GROUP BY kind", campaignId, advertiserId, env, range.from, toEnd),
    first<{ n: number }>(db, "SELECT COUNT(*) AS n FROM ad_events WHERE campaign_id = ? AND advertiser_id = ? AND environment = ? AND valid = 0 AND received_at BETWEEN ? AND ?", campaignId, advertiserId, env, range.from, toEnd),
    all<Count>(db, "SELECT status AS k, COUNT(*) AS n FROM ad_inquiries WHERE campaign_id = ? AND advertiser_id = ? AND environment = ? AND valid = 1 AND created_at BETWEEN ? AND ? GROUP BY status", campaignId, advertiserId, env, range.from, toEnd),
    first<{ n: number; total: number | null; known: number; currency: string | null }>(db, `SELECT COUNT(*) AS n, SUM(net_amount_minor) AS total, COUNT(net_amount_minor) AS known, MAX(currency) AS currency
      FROM ad_sales_reports s JOIN ad_inquiries i ON i.id = s.inquiry_id WHERE i.campaign_id = ? AND s.advertiser_id = ? AND i.environment = ? AND s.outcome_date BETWEEN ? AND ?`, campaignId, advertiserId, env, range.from.slice(0, 10), range.to),
    breakdown(db, "placement", campaignId, advertiserId, env, range.from, toEnd),
    breakdown(db, "region_code", campaignId, advertiserId, env, range.from, toEnd),
    all<{ day: string; served: number }>(db, "SELECT substr(created_at, 1, 10) AS day, COUNT(*) AS served FROM ad_decisions WHERE campaign_id = ? AND advertiser_id = ? AND environment = ? AND preview = 0 AND created_at BETWEEN ? AND ? GROUP BY day ORDER BY day", campaignId, advertiserId, env, range.from, toEnd),
  ]);
  const ev = new Map(events.map((e) => [e.k, Number(e.n)]));
  const iq = new Map(inq.map((e) => [e.k, Number(e.n)]));
  const inquiries = [...iq.values()].reduce((a, b) => a + b, 0);
  const qualified = ["qualified", "quoted", "won"].reduce((a, k) => a + (iq.get(k) ?? 0), 0);
  const s = {
    served: Number(served?.n ?? 0), rendered: ev.get("rendered") ?? 0, measurable: ev.get("measurable") ?? 0, viewable: ev.get("viewable") ?? 0, clicks: ev.get("click_valid") ?? 0,
  };
  const dayEvents = await all<{ day: string; kind: string; n: number }>(db, "SELECT substr(received_at, 1, 10) AS day, kind, COUNT(*) AS n FROM ad_events WHERE campaign_id = ? AND advertiser_id = ? AND environment = ? AND valid = 1 AND kind IN ('viewable','click_valid') AND received_at BETWEEN ? AND ? GROUP BY day, kind", campaignId, advertiserId, env, range.from, toEnd);
  const dayMap = new Map(daily.map((d) => [d.day, { day: d.day, served: Number(d.served), viewable: 0, clicks: 0 }]));
  for (const d of dayEvents) {
    const row = dayMap.get(d.day) ?? { day: d.day, served: 0, viewable: 0, clicks: 0 };
    if (d.kind === "viewable") row.viewable = Number(d.n);
    else row.clicks = Number(d.n);
    dayMap.set(d.day, row);
  }
  const dailyRows = [...dayMap.values()].sort((a, b) => a.day.localeCompare(b.day));
  return {
    environment: env, from: range.from.slice(0, 10), to: range.to, ...s, invalidEvents: Number(invalid?.n ?? 0), inquiries, qualified,
    salesReported: Number(sales?.n ?? 0),
    salesValueMinor: sales && Number(sales.known) > 0 ? Number(sales.total) : null,
    salesCurrency: sales?.currency ?? null,
    measurableRate: rate(s.measurable, s.rendered),
    viewableRate: rate(s.viewable, s.measurable),
    // Per rendered ad, not per viewable: a valid quick click needs no view event (scenario 6).
    clickRate: rate(s.clicks, s.rendered),
    inquiryRate: rate(inquiries, s.clicks),
    byPlacement: placements,
    byRegion: regions,
    forecast: forecast(dailyRows.filter((d) => d.served > 0).length, dailyRows.map((d) => d.served)),
    daily: dailyRows,
  };
}

async function breakdown(db: D1Binding, col: "placement" | "region_code", campaignId: string, advertiserId: string, env: string, from: string, to: string): Promise<ReportedRow[]> {
  const [served, ev, inq] = await Promise.all([
    all<{ k: string; n: number }>(db, `SELECT ${col} AS k, COUNT(*) AS n FROM ad_decisions WHERE campaign_id = ? AND advertiser_id = ? AND environment = ? AND preview = 0 AND created_at BETWEEN ? AND ? GROUP BY ${col}`, campaignId, advertiserId, env, from, to),
    all<{ k: string; kind: string; n: number }>(db, `SELECT ${col} AS k, kind, COUNT(*) AS n FROM ad_events WHERE campaign_id = ? AND advertiser_id = ? AND environment = ? AND valid = 1 AND kind IN ('measurable','viewable','click_valid') AND received_at BETWEEN ? AND ? GROUP BY ${col}, kind`, campaignId, advertiserId, env, from, to),
    all<{ k: string; n: number }>(db, `SELECT ${col === "placement" ? "placement" : "json_extract(attribution, '$.region')"} AS k, COUNT(*) AS n FROM ad_inquiries WHERE campaign_id = ? AND advertiser_id = ? AND environment = ? AND valid = 1 AND created_at BETWEEN ? AND ? GROUP BY k`, campaignId, advertiserId, env, from, to),
  ]);
  const keys = new Set([...served.map((r) => r.k), ...ev.map((r) => r.k)]);
  return [...keys].sort().map((k) => {
    const get = (kind: string) => Number(ev.find((r) => r.k === k && r.kind === kind)?.n ?? 0);
    return breakdownRow({ label: k || "No region", served: Number(served.find((r) => r.k === k)?.n ?? 0), viewable: get("viewable"), clicks: get("click_valid"), inquiries: Number(inq.find((r) => r.k === k)?.n ?? 0) }, get("measurable"), COHORT_MIN);
  });
}

const csvCell = (v: unknown) => {
  const s = v === null || v === undefined ? "" : String(v);
  // Neutralise spreadsheet formulas in exported text.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

export function reportCsv(r: CampaignReport, campaignName: string): string {
  const pct = (x: number | null) => (x === null ? "" : (x * 100).toFixed(1));
  const lines = [
    ["PMRFP supplier ad report", campaignName],
    ["Environment", r.environment === "test" ? "TEST (not real delivery or money)" : "live"],
    ["From", r.from], ["To", r.to], [],
    ["Metric", "Value"],
    ["Served", r.served], ["Rendered", r.rendered], ["Measurable", r.measurable], ["Viewable", r.viewable], ["Valid clicks", r.clicks],
    ["Filtered (invalid) events", r.invalidEvents], ["Inquiries", r.inquiries], ["Qualified or better", r.qualified],
    ["Measurable rate %", pct(r.measurableRate)], ["Viewable rate %", pct(r.viewableRate)], ["Clicks per rendered ad %", pct(r.clickRate)], ["Inquiries per click %", pct(r.inquiryRate)],
    ["Supplier-reported sales", r.salesReported], ["Supplier-reported value", r.salesValueMinor === null ? "Not reported" : `${r.salesCurrency} ${(r.salesValueMinor / 100).toFixed(2)}`],
    [], ["Day", "Served", "Viewable", "Valid clicks"],
    ...r.daily.map((d) => [d.day, d.served, d.viewable, d.clicks]),
    [], ["Placement", "Served", "Viewable", "Valid clicks", "Inquiries", "Note"],
    ...r.byPlacement.map((p) => (p.suppressed ? [p.label, "", "", "", "", p.note] : [p.label, p.served, p.viewable, p.clicks, p.inquiries, ""])),
    [], ["Province/state", "Served", "Viewable", "Valid clicks", "Inquiries", "Note"],
    ...r.byRegion.map((p) => (p.suppressed ? [p.label, "", "", "", "", p.note] : [p.label, p.served, p.viewable, p.clicks, p.inquiries, ""])),
  ];
  return lines.map((l) => l.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
