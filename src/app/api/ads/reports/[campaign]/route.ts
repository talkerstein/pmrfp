import { NextResponse } from "next/server";
import { advertiserForRequest } from "@/lib/ads/auth";
import { adsEnvironment } from "@/lib/ads/config";
import { campaignReport, reportCsv } from "@/lib/ads/report";
import { first } from "@/lib/ads/store";

/** CSV export of one campaign's report. Only members of the campaign's own advertiser get a file. */
export async function GET(request: Request, { params }: { params: Promise<{ campaign: string }> }) {
  const auth = await advertiserForRequest();
  if (!auth) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const { campaign } = await params;
  const url = new URL(request.url);
  const day = (v: string | null, fallback: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : fallback);
  const to = day(url.searchParams.get("to"), new Date().toISOString().slice(0, 10));
  const from = day(url.searchParams.get("from"), new Date(Date.now() - 29 * 86_400_000).toISOString().slice(0, 10));
  const report = await campaignReport(auth.db, auth.membership.advertiserId, campaign, adsEnvironment(), { from, to });
  if (!report) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const row = await first<{ name: string }>(auth.db, "SELECT name FROM ad_campaigns WHERE id = ? AND advertiser_id = ?", campaign, auth.membership.advertiserId);
  return new NextResponse(reportCsv(report, row?.name ?? campaign), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="pmrfp-ad-report-${from}-to-${to}${report.environment === "test" ? "-TEST" : ""}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
