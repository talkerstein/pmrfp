/**
 * "Run now" for a data import: an admin starts by hand the same call the
 * server's timer makes (deploy/vps/render-cron-units.mjs): the import's own
 * cron route, over loopback, with the server's own CRON_SECRET.
 *
 * Only the jobs in IMPORT_JOBS can be started. Jobs that send email (alerts,
 * digests, lifecycle) are not on that list and never will run from here.
 */
import { IMPORT_JOBS } from "./schedule";

type Env = Record<string, string | undefined>;

/** A little over the timer's own limit (TimeoutStartSec=660). */
const RUN_TIMEOUT_MS = 11 * 60_000;

/** The loopback address of a job's import route, or null when the job is not a data import or the server cannot run it. */
export function runNowUrl(job: string, env: Env = process.env): string | null {
  if (!Object.hasOwn(IMPORT_JOBS, job)) return null;
  if (!env.CRON_SECRET?.trim()) return null;
  const port = env.PORT ?? "3000";
  if (!/^\d{2,5}$/.test(port)) return null;
  return `http://127.0.0.1:${port}/api/cron/${job}`;
}

export type RunNowResult =
  | { job: string; outcome: "refused" | "already-running" | "failed" }
  | { job: string; outcome: "finished"; status: number };

// One app process serves the site, so a set in memory is enough to stop a double tap.
const running = new Set<string>();

export function importRunning(job: string): boolean {
  return running.has(job);
}

/** Run one import to the end. The result also lands in feed_health, written by the import itself. */
export async function runImportNow(job: string, env: Env = process.env, fetchImpl: typeof fetch = fetch): Promise<RunNowResult> {
  const url = runNowUrl(job, env);
  if (!url) return { job, outcome: "refused" };
  if (running.has(job)) return { job, outcome: "already-running" };
  running.add(job);
  try {
    const res = await fetchImpl(url, {
      headers: { authorization: `Bearer ${env.CRON_SECRET}` },
      cache: "no-store",
      signal: AbortSignal.timeout(RUN_TIMEOUT_MS),
    });
    await res.arrayBuffer().catch(() => null);
    return { job, outcome: "finished", status: res.status };
  } catch (err) {
    console.error(`[feeds] run now failed for ${job}:`, err instanceof Error ? err.message : err);
    return { job, outcome: "failed" };
  } finally {
    running.delete(job);
  }
}
