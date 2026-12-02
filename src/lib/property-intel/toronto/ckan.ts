/**
 * PROPERTY INTEL: a strict CKAN datastore_search client for the City of
 * Toronto's open-data API. Strict means a failed or partial answer can never
 * pass for an empty one:
 *
 *   - non-2xx, a non-JSON body (the portal answers some errors with an HTML
 *     "403/404 Error" page and a 200-looking shell), `success !== true`, or
 *     a missing `records` array / `total` -> CkanError, never [].
 *   - pages are walked until `fetched === total`; when the cap stops the
 *     walk first, the result says `truncated: true` and how many rows exist.
 *   - every call has a timeout and counts against a per-lookup budget.
 *
 * The fetch implementation is injected so tests run on recorded fixtures
 * (test/unit/fixtures/property-intel/).
 */
import { OPEN_DATA_UA } from "@/lib/open-data/permits";
import { TORONTO_CKAN } from "./sources";

export type CkanErrorKind = "http" | "not-json" | "not-success" | "bad-shape" | "timeout" | "network" | "budget";

export class CkanError extends Error {
  constructor(
    readonly kind: CkanErrorKind,
    message: string,
  ) {
    super(message);
    this.name = "CkanError";
  }
}

export type FetchLike = (url: string, init?: { headers?: Record<string, string>; signal?: AbortSignal }) => Promise<{
  ok: boolean;
  status: number;
  headers: { get(name: string): string | null };
  text(): Promise<string>;
}>;

export type Row = Record<string, unknown>;

export interface CkanQuery {
  resourceId: string;
  /** Exact-match filters; an array means "any of". */
  filters?: Record<string, string | number | (string | number)[]>;
  /** Field-scoped full-text search (case-insensitive), e.g. { LINEAR_NAME: "stratheden" }. */
  q?: Record<string, string>;
  fields?: string[];
  sort?: string;
}

export interface CkanResult {
  records: Row[];
  total: number;
  truncated: boolean;
  requests: number;
  ms: number;
  /** The first page's URL (for the evidence trail). */
  url: string;
}

/** Caps how many HTTP calls one lookup may make (a runaway loop can never hammer the City). */
export class CallBudget {
  used = 0;
  constructor(readonly max = 16) {}
  take(): void {
    if (++this.used > this.max) throw new CkanError("budget", `more than ${this.max} City API calls in one lookup`);
  }
}

export interface CkanOpts {
  fetchImpl?: FetchLike;
  budget?: CallBudget;
  timeoutMs?: number;
  pageSize?: number;
  /** Stop after this many rows (the result is marked truncated). */
  maxRows?: number;
  base?: string;
}

export function datastoreUrl(q: CkanQuery, offset: number, limit: number, base = TORONTO_CKAN): string {
  const p = new URLSearchParams({ resource_id: q.resourceId, limit: String(limit), offset: String(offset) });
  if (q.filters && Object.keys(q.filters).length) p.set("filters", JSON.stringify(q.filters));
  if (q.q && Object.keys(q.q).length) p.set("q", JSON.stringify(q.q));
  if (q.fields?.length) p.set("fields", q.fields.join(","));
  // Deterministic paging: always sort, by _id unless told otherwise.
  p.set("sort", q.sort ?? "_id");
  return `${base}/datastore_search?${p.toString()}`;
}

async function getPage(url: string, opts: Required<Pick<CkanOpts, "timeoutMs">> & { fetchImpl: FetchLike; budget: CallBudget }) {
  opts.budget.take();
  let res: Awaited<ReturnType<FetchLike>>;
  try {
    res = await opts.fetchImpl(url, { headers: { "User-Agent": OPEN_DATA_UA, Accept: "application/json" }, signal: AbortSignal.timeout(opts.timeoutMs) });
  } catch (e) {
    const name = (e as { name?: string })?.name;
    if (name === "TimeoutError" || name === "AbortError") throw new CkanError("timeout", `City API timed out after ${opts.timeoutMs} ms`);
    throw new CkanError("network", `City API unreachable: ${(e as Error)?.message ?? e}`);
  }
  const body = await res.text();
  if (!res.ok) throw new CkanError("http", `City API HTTP ${res.status}`);
  let json: unknown;
  try {
    json = JSON.parse(body);
  } catch {
    throw new CkanError("not-json", `City API answered with a non-JSON body (${(res.headers.get("content-type") ?? "no content-type").slice(0, 60)})`);
  }
  const j = json as { success?: unknown; result?: { records?: unknown; total?: unknown }; error?: unknown };
  if (j.success !== true) throw new CkanError("not-success", `City API reported failure: ${JSON.stringify(j.error ?? null).slice(0, 200)}`);
  if (!Array.isArray(j.result?.records) || typeof j.result?.total !== "number") throw new CkanError("bad-shape", "City API result has no records/total");
  return { records: j.result.records as Row[], total: j.result.total as number };
}

/** Every matching row (up to maxRows), walking pages until the reported total is reached. */
export async function datastoreSearch(q: CkanQuery, opts: CkanOpts = {}): Promise<CkanResult> {
  const fetchImpl = opts.fetchImpl ?? (globalThis.fetch as unknown as FetchLike);
  const budget = opts.budget ?? new CallBudget();
  const pageSize = opts.pageSize ?? 500;
  const maxRows = opts.maxRows ?? 2000;
  const timeoutMs = opts.timeoutMs ?? 15_000;
  const started = Date.now();
  const firstUrl = datastoreUrl(q, 0, Math.min(pageSize, maxRows), opts.base);
  const out: Row[] = [];
  let total = 0;
  let requests = 0;
  for (let offset = 0; ; ) {
    const limit = Math.min(pageSize, maxRows - out.length);
    const page = await getPage(offset === 0 ? firstUrl : datastoreUrl(q, offset, limit, opts.base), { fetchImpl, budget, timeoutMs });
    requests++;
    total = page.total;
    out.push(...page.records);
    offset += page.records.length;
    if (out.length >= total || page.records.length === 0) break;
    if (out.length >= maxRows) break;
    // A short page before the total is reached means the publisher stopped early: keep going from where it left off.
  }
  return { records: out, total, truncated: out.length < total, requests, ms: Date.now() - started, url: firstUrl };
}
