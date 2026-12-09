/**
 * OPEN DATA: polite fetching for the official open-data APIs only (CKAN
 * datastore_search, Socrata /resource, ArcGIS REST /query) and published
 * data files fetched by their fixed resource address (Regina). Named
 * User-Agent "PMRFP-data (info@pmrfp.com)", at most one request per second
 * per host, a timeout, and a hard request cap per run so a bug can never
 * hammer a publisher. No HTML scraping anywhere in src/lib/open-data.
 *
 * Opendatasoft hosts that bar bots from /api/ in robots.txt (Vancouver) are
 * deliberately NOT fetched: see vancouver.ts.
 */
import { OPEN_DATA_UA } from "./permits";

const lastHit = new Map<string, number>();
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface OpenDataFetchOpts {
  /** Minimum gap between two requests to the same host. */
  delayMs?: number;
  timeoutMs?: number;
  /**
   * Retries after a server error (HTTP 5xx) only; default none. Chicago's portal answered 500/503
   * to about one request in three on Dec 7, 2026 and the same request worked seconds later.
   * Each attempt counts against the run's RequestBudget and keeps the per-host gap.
   */
  retries?: number;
  /** Pause before a retry (default 5 s). */
  retryDelayMs?: number;
}

/** Counts requests per run; throws past `max` (a runaway pagination loop). */
export class RequestBudget {
  used = 0;
  constructor(readonly max = 60) {}
  take(): void {
    if (++this.used > this.max) throw new Error(`open-data: more than ${this.max} requests in one run, stopping`);
  }
}

async function politeGet(url: string, budget: RequestBudget, accept: string, opts: OpenDataFetchOpts): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await politeGetOnce(url, budget, accept, opts);
    } catch (err) {
      const serverError = err instanceof Error && / HTTP 5\d\d$/.test(err.message);
      if (!serverError || attempt >= (opts.retries ?? 0)) throw err;
      await wait(opts.retryDelayMs ?? 5_000);
    }
  }
}

async function politeGetOnce(url: string, budget: RequestBudget, accept: string, opts: OpenDataFetchOpts): Promise<Response> {
  budget.take();
  const host = new URL(url).hostname;
  const gap = opts.delayMs ?? 1100;
  const left = (lastHit.get(host) ?? 0) + gap - Date.now();
  if (left > 0) await wait(left);
  lastHit.set(host, Date.now());
  const res = await fetch(url, {
    headers: { "User-Agent": OPEN_DATA_UA, Accept: accept },
    cache: "no-store",
    signal: AbortSignal.timeout(opts.timeoutMs ?? 60_000),
  });
  if (!res.ok) throw new Error(`${host} HTTP ${res.status}`);
  return res;
}

export async function openDataJson<T>(url: string, budget: RequestBudget, opts: OpenDataFetchOpts = {}): Promise<T> {
  return (await (await politeGet(url, budget, "application/json", opts)).json()) as T;
}

/** A published data file (a CKAN resource download such as Regina's weekly .xlsx), same rules as openDataJson. */
export async function openDataFile(url: string, budget: RequestBudget, opts: OpenDataFetchOpts & { maxBytes?: number } = {}): Promise<Uint8Array> {
  const buf = new Uint8Array(await (await politeGet(url, budget, "*/*", opts)).arrayBuffer());
  if (buf.length > (opts.maxBytes ?? 20_000_000)) throw new Error(`${new URL(url).hostname}: file of ${buf.length} bytes is over the cap`);
  return buf;
}
