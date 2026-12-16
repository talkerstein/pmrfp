import "server-only";
import type { D1Binding } from "@/lib/d1/contracts";
import { vpsAppDatabase } from "@/lib/d1/http-binding";
import { isVpsLiveCustomerAuth } from "@/lib/d1/staging-config";
import { torontoDay } from "@/lib/attribution/cookie";
import { rangeEnding } from "@/lib/tracking/report-server";
import { QUOTE_CHECK_PATH, shapeUsage, type UsageRow } from "./steps";

/** The stored page views for /quote-check and its steps over a date range. Read only. */
export async function fetchQuoteCheckUsage(from: string, to: string, db: D1Binding = vpsAppDatabase()): Promise<UsageRow[]> {
  const res = await db
    .prepare("SELECT path,sum(views) AS views FROM site_page_views WHERE day BETWEEN ? AND ? AND (path=? OR path LIKE ?) GROUP BY path")
    .bind(from, to, QUOTE_CHECK_PATH, `${QUOTE_CHECK_PATH}/%`)
    .all<{ path: string; views: number }>();
  return shapeUsage(res.results ?? []);
}

/** For /admin/analytics (the caller checks the admin role first). Null where the live database isn't in use. */
export async function loadQuoteCheckUsage(days: number, now = new Date()): Promise<UsageRow[] | null> {
  if (!isVpsLiveCustomerAuth()) return null;
  const { from, to } = rangeEnding(torontoDay(now), days);
  return fetchQuoteCheckUsage(from, to);
}
