/**
 * Feed health: one row per data feed (a tender, award, permit or project
 * source), written by every scheduled import on the live D1 stack.
 *
 *   last_run_at / last_status      the latest run, whatever happened
 *   last_success_at                the latest run that wrote what it read
 *   rows_seen                      rows the feed gave us that PMRFP keeps
 *   rows_added / rows_updated      new rows, and existing rows that changed
 *   rows_removed                   rows archived (left the feed) or pruned (aged out)
 *   last_note                      why the latest run was partial, skipped or failed
 *   last_error / last_error_at     the latest failure and when it happened (kept after a good run)
 *   consecutive_failures           failed runs in a row (0 after any good run)
 *
 * Status meanings:
 *   ok       downloaded and written
 *   partial  written, but a safety rule held something back (e.g. too few
 *            rows to trust the feed, so nothing was archived or pruned)
 *   error    the download or the write failed; earlier rows are untouched
 *   skipped  the job ran but this feed is switched off (e.g. a robots rule)
 *
 * Recording never fails an import: before the feed_health table exists (Dev
 * applies deploy/vps/feed-health.sql by hand), every write is a no-op.
 * Only the D1 stack records; the Supabase recovery copy is not read live.
 */
import type { D1Binding } from "@/lib/d1/contracts";

export type FeedStatus = "ok" | "partial" | "error" | "skipped";

export interface FeedRun {
  /** Stable feed key, the same key the importer uses (e.g. "seao", "sam", "ca-toronto-awards"). */
  feed: string;
  /** The scheduled job that ran it, e.g. "public-tenders" or "award-history/weekly". */
  job: string;
  /** "CA" or "US" (Canada and the US are never mixed in reports). */
  country?: "CA" | "US" | null;
  status: FeedStatus;
  seen?: number;
  added?: number;
  updated?: number;
  removed?: number;
  /** Error text, or the reason for "partial"/"skipped". Trimmed to 500 characters. */
  note?: string | null;
  ms?: number;
}

export const FEED_HEALTH_TABLE = "feed_health";

const UPSERT = `INSERT INTO feed_health
  (feed,job,country,last_run_at,last_status,last_success_at,rows_seen,rows_added,rows_updated,rows_removed,
   last_note,last_error,last_error_at,consecutive_failures,duration_ms)
  VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
  ON CONFLICT(feed) DO UPDATE SET
    job=excluded.job,
    country=COALESCE(excluded.country,feed_health.country),
    last_run_at=excluded.last_run_at,
    last_status=excluded.last_status,
    last_success_at=COALESCE(excluded.last_success_at,feed_health.last_success_at),
    rows_seen=excluded.rows_seen,
    rows_added=excluded.rows_added,
    rows_updated=excluded.rows_updated,
    rows_removed=excluded.rows_removed,
    last_note=excluded.last_note,
    last_error=CASE WHEN excluded.last_status='error' THEN excluded.last_error ELSE feed_health.last_error END,
    last_error_at=COALESCE(excluded.last_error_at,feed_health.last_error_at),
    consecutive_failures=CASE excluded.last_status
      WHEN 'error' THEN feed_health.consecutive_failures+1
      WHEN 'skipped' THEN feed_health.consecutive_failures
      ELSE 0 END,
    duration_ms=excluded.duration_ms`;

const count = (n: number | undefined) => (Number.isFinite(n) && (n as number) > 0 ? Math.floor(n as number) : 0);

/** Short, single-line error text for the health row (never a stack trace). */
export function feedNote(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const text = value instanceof Error ? value.message : String(value);
  const line = text.replace(/\s+/g, " ").trim();
  return line ? line.slice(0, 500) : null;
}

/** Bind one run as the upsert's parameters (exported for tests). */
export function feedHealthParams(run: FeedRun, now: Date): (string | number | null)[] {
  const at = now.toISOString();
  const good = run.status === "ok" || run.status === "partial";
  const note = feedNote(run.note);
  return [
    run.feed, run.job, run.country ?? null, at, run.status, good ? at : null,
    count(run.seen), count(run.added), count(run.updated), count(run.removed),
    note, run.status === "error" ? note ?? "failed" : null, run.status === "error" ? at : null,
    run.status === "error" ? 1 : 0, count(run.ms),
  ];
}

let warned = false;

/**
 * Upsert one health row per run in a single D1 batch. Returns "recorded",
 * "skipped" (not a D1 database, or nothing to record) or "unavailable"
 * (table missing or the write failed). Never throws.
 */
export async function recordFeedHealth(
  db: unknown, runs: readonly FeedRun[], now = new Date(),
): Promise<"recorded" | "skipped" | "unavailable"> {
  if (!runs.length || !db || typeof db !== "object" || !("prepare" in db) || !("batch" in db)) return "skipped";
  const d1 = db as D1Binding;
  try {
    const results = await d1.batch(runs.map(run => d1.prepare(UPSERT).bind(...feedHealthParams(run, now))));
    if (results.some(result => !result.success)) throw new Error("feed_health write failed");
    return "recorded";
  } catch (error) {
    if (!warned) {
      warned = true;
      console.warn("[feed-health] not recorded (apply deploy/vps/feed-health.sql):", feedNote(error));
    }
    return "unavailable";
  }
}

const COUNTED = new Set(["award_history", "permit_leads", "contractor_activity", "planned_procurements"]);

/**
 * Rows one source holds in an upsert-only table, so a run can tell rows it
 * added from rows it updated (an upsert reports both as written). Null when
 * it cannot be counted; never throws.
 */
export async function countSourceRows(db: unknown, table: string, source: string): Promise<number | null> {
  if (!COUNTED.has(table) || !db || typeof db !== "object" || !("prepare" in db)) return null;
  try {
    const row = await (db as D1Binding).prepare(`SELECT count(*) AS n FROM ${table} WHERE source=?`).bind(source).first<{ n: number }>();
    return row ? Number(row.n) : null;
  } catch {
    return null;
  }
}

/** Added vs updated from row counts before and after an upsert (+ rows the run pruned). */
export function splitWritten(written: number, before: number | null, after: number | null, pruned = 0): { added: number; updated: number } {
  if (before === null || after === null) return { added: 0, updated: written };
  const added = Math.max(0, Math.min(written, after - before + pruned));
  return { added, updated: Math.max(0, written - added) };
}

export interface FeedHealthRow {
  feed: string;
  job: string;
  country: string | null;
  last_run_at: string;
  last_status: FeedStatus;
  last_success_at: string | null;
  rows_seen: number;
  rows_added: number;
  rows_updated: number;
  rows_removed: number;
  last_note: string | null;
  last_error: string | null;
  last_error_at: string | null;
  consecutive_failures: number;
  duration_ms: number;
}

/** Every feed's row, Canada first, then the US, then by job and feed. Throws if the table is missing. */
export async function readFeedHealth(db: D1Binding): Promise<FeedHealthRow[]> {
  const result = await db.prepare(`SELECT feed,job,country,last_run_at,last_status,last_success_at,rows_seen,rows_added,
      rows_updated,rows_removed,last_note,last_error,last_error_at,consecutive_failures,duration_ms
    FROM feed_health ORDER BY CASE country WHEN 'CA' THEN 0 WHEN 'US' THEN 1 ELSE 2 END, job, feed`).all<FeedHealthRow>();
  if (!result.success) throw new Error("feed_health unavailable");
  return result.results;
}
