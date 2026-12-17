/**
 * How often each scheduled import job runs (see vercel.json, which
 * deploy/vps/render-cron-units.mjs turns into VPS timers), and when a feed
 * that has not succeeded counts as stale. A feed is stale once it has gone
 * one and a half schedule periods without a good run.
 */
import type { FeedHealthRow } from "./health";

export type Cadence = "daily" | "weekly" | "monthly";

/** Every data-import job, by cron route under /api/cron/. */
export const IMPORT_JOBS: Record<string, Cadence> = {
  "public-tenders": "daily",
  "us-tenders": "daily",
  "sc-tenders": "daily",
  "us-state-tenders": "daily",
  "us-local-tenders": "daily",
  "unc-system-tenders": "daily",
  "canada-local-tenders": "daily",
  "periscope-tenders": "daily",
  "closed-tenders": "weekly",
  "award-history/weekly": "weekly",
  "award-history/monthly": "monthly",
  "award-history/federal": "monthly",
  "open-data/weekly": "weekly",
  "open-data/monthly": "monthly",
  "major-projects": "weekly",
  "major-projects/funding": "weekly",
  "major-projects/local": "weekly",
  "major-projects/corridor": "weekly",
  // Building work on Canadian council agendas (eScribe portals); skipped until Dev applies the tables.
  "council-agendas": "daily",
  // Ontario completion notices (Form 9); off until CSP_OCN_ENABLED=1, so it shows as skipped, never stale.
  "csp-notices": "daily",
};

const HOUR = 3_600_000;
const STALE_AFTER: Record<Cadence, number> = { daily: 36 * HOUR, weekly: 8 * 24 * HOUR, monthly: 35 * 24 * HOUR };

export function staleAfterMs(job: string): number {
  return STALE_AFTER[IMPORT_JOBS[job] ?? "daily"];
}

/** Stale = no good run within the job's window (a "skipped" feed is switched off, never stale). */
export function isStale(row: Pick<FeedHealthRow, "job" | "last_status" | "last_success_at">, now = new Date()): boolean {
  if (row.last_status === "skipped") return false;
  if (!row.last_success_at) return true;
  return now.getTime() - Date.parse(row.last_success_at) > staleAfterMs(row.job);
}
