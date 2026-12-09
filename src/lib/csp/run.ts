/**
 * CSP: one import run, called by /api/cron/csp-notices (daily timer, or an
 * admin's "Run now"). Order of checks, each one ending the run:
 *   1. switched off (CSP_OCN_ENABLED is not "1") and not a dry run: nothing
 *      is fetched; feed_health says "skipped".
 *   2. the csp_notices table is missing (Dev has not applied the SQL) and not
 *      a dry run: nothing is fetched; "skipped".
 *   3. robots.txt bars the list: nothing more is fetched; "skipped".
 * A dry run fetches and parses but writes nothing. While the import is off a
 * dry run reads at most DRY_PAGES_WHILE_OFF list pages (a spot check, not a
 * harvest).
 */
import type { D1Binding } from "@/lib/d1/contracts";
import { feedNote, recordFeedHealth, splitWritten, type FeedRun } from "@/lib/feeds/health";
import { foldCsp } from "./notice";
import { collectOcn, cspImportEnabled, OCN_SOURCE, type Fetcher } from "./ocn";
import { countCsp, writeCspNotices } from "./store";

export const CSP_JOB = "csp-notices";
export const DRY_PAGES_WHILE_OFF = 3;

export interface CspRunOpts {
  db: D1Binding | null;
  today: string;
  dry: boolean;
  days?: number;
  maxPages?: number;
  env?: Record<string, string | undefined>;
  fetcher?: Fetcher;
  delayMs?: number;
}

export interface CspRunReport {
  source: string;
  dry: boolean;
  enabled: boolean;
  skipped?: string;
  range?: string;
  listTotal?: number | null;
  pages?: number;
  requests?: number;
  read?: number;
  kept?: number;
  dropped?: Record<string, number>;
  written?: { written: number; added: number; pruned: number } | null;
  sample?: { published: string; city: string | null; owner: string; contractor: string | null }[];
  error?: string;
  ms: number;
}

export async function runCspImport(opts: CspRunOpts): Promise<CspRunReport> {
  const started = Date.now();
  const enabled = cspImportEnabled(opts.env);
  const base = { source: OCN_SOURCE, dry: opts.dry, enabled };
  const db = opts.dry ? null : opts.db;
  const health = async (run: Omit<FeedRun, "feed" | "job" | "country" | "ms">) => {
    if (opts.db) await recordFeedHealth(opts.db, [{ feed: OCN_SOURCE, job: CSP_JOB, country: "CA", ms: Date.now() - started, ...run }]);
  };

  if (!enabled && !opts.dry) {
    const skipped = "switched off: CSP_OCN_ENABLED is not 1 (waiting on the publisher's permission)";
    await health({ status: "skipped", note: skipped });
    return { ...base, skipped, ms: Date.now() - started };
  }
  if (!opts.dry && !db) return { ...base, skipped: "no database", ms: Date.now() - started };
  const before = db ? await countCsp(db, OCN_SOURCE) : null;
  if (db && before === null) {
    const skipped = "tables_missing: apply deploy/vps/csp-notices.sql";
    await health({ status: "skipped", note: skipped });
    return { ...base, skipped, ms: Date.now() - started };
  }

  try {
    const maxPages = !enabled ? Math.min(opts.maxPages ?? DRY_PAGES_WHILE_OFF, DRY_PAGES_WHILE_OFF) : opts.maxPages;
    const got = await collectOcn({ days: opts.days, maxPages, fetcher: opts.fetcher, delayMs: opts.delayMs });
    if (got.blocked) {
      await health({ status: "skipped", note: got.blocked });
      return { ...base, skipped: got.blocked, requests: got.requests, ms: Date.now() - started };
    }
    const batch = foldCsp(got.raws, opts.today);
    const written = db ? await writeCspNotices(db, OCN_SOURCE, batch.notices, opts.today) : null;
    if (db && written) {
      const after = await countCsp(db, OCN_SOURCE);
      await health({ status: "ok", seen: batch.notices.length, ...splitWritten(written.written, before, after, written.pruned), removed: written.pruned });
    }
    return {
      ...base,
      range: got.range,
      listTotal: got.total,
      pages: got.pages,
      requests: got.requests,
      read: batch.read,
      kept: batch.notices.length,
      dropped: batch.skipped,
      written,
      sample: batch.notices.slice(0, 5).map((n) => ({ published: n.published_on, city: n.city, owner: n.owner, contractor: n.contractor })),
      ms: Date.now() - started,
    };
  } catch (e) {
    await health({ status: "error", note: feedNote(e) });
    return { ...base, error: e instanceof Error ? e.message : String(e), ms: Date.now() - started };
  }
}
