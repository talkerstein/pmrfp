import "server-only";
import type { D1Binding } from "@/lib/d1/contracts";
import { vpsAppDatabase } from "@/lib/d1/http-binding";
import { isVpsLiveCustomerAuth } from "@/lib/d1/staging-config";
import { torontoDay } from "@/lib/attribution/cookie";
import { rangeEnding } from "@/lib/tracking/report-server";
import { HOME_PATH, shapeHomeUsage, type HomeUsageRow } from "./steps";

/** The stored page views for the new home and its taps over a date range. Read only. */
export async function fetchHomeUsage(from: string, to: string, db: D1Binding = vpsAppDatabase()): Promise<HomeUsageRow[]> {
  const res = await db
    .prepare("SELECT path,sum(views) AS views FROM site_page_views WHERE day BETWEEN ? AND ? AND (path IN (?,?,?) OR path LIKE ?) GROUP BY path")
    .bind(from, to, HOME_PATH, `/fr${HOME_PATH}`, `/es${HOME_PATH}`, `${HOME_PATH}/%`)
    .all<{ path: string; views: number }>();
  return shapeHomeUsage(res.results ?? []);
}

/** For /admin/analytics (the caller checks the admin role first). Null where the live database isn't in use. */
export async function loadHomeUsage(days: number, now = new Date()): Promise<HomeUsageRow[] | null> {
  if (!isVpsLiveCustomerAuth()) return null;
  const { from, to } = rangeEnding(torontoDay(now), days);
  return fetchHomeUsage(from, to);
}
