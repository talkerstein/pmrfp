/**
 * PROPERTY INTEL: the live permit-history lookup for one Toronto address.
 *
 *   parse -> resolve against the City's address points -> fetch, in
 *   parallel, active + cleared permits (by GEO_ID and by street address)
 *   and development applications -> buildReport().
 *
 * Federated on purpose (docs/intelligence/DECISIONS.md, 2026-11-29): the
 * City's API answers an address in 0.5-2.6 s and refreshes daily, so we read
 * it at request time instead of copying 650,000 permit rows into D1 (which
 * only Dev can change). Nothing is stored: a 6-hour in-memory cache per
 * process, and only for answers where every source answered.
 *
 * Politeness: at most 16 City calls per lookup (CallBudget), a per-process
 * ceiling on City calls per minute, identical lookups in flight share one
 * fetch. No server-only import: the CLI (scripts/intelligence/run.mjs) runs
 * this same code.
 */
import { addressPointNumber, parseAddress, permitStreetNums, pointNumbers, type ParsedAddress } from "./address";
import { buildReport, type PermitBatch, type PropertyReport, type SourceCheck } from "./report";
import { permitStreetFilter, rangesContaining, resolvePoints, type Resolution } from "./resolve";
import { CallBudget, CkanError, datastoreSearch, type CkanResult, type FetchLike } from "./toronto/ckan";
import { APPLICATION_READ_FIELDS, PERMIT_READ_FIELDS, POINT_READ_FIELDS, TORONTO_SOURCES, type TorontoSourceId } from "./toronto/sources";

export interface LookupOpts {
  fetchImpl?: FetchLike;
  now?: () => Date;
  /** Skip the cache (CLI checks and benchmarks). */
  fresh?: boolean;
  /**
   * Which permit routes to run. Default both: GEO_ID (the City's address
   * point id) and the filed street address. The benchmark measures what each
   * adds (docs/intelligence/EVALUATION.md).
   */
  routes?: { geo?: boolean; street?: boolean };
  maxRowsPerCall?: number;
}

const TTL_MS = 6 * 60 * 60 * 1000;
const CACHE_MAX = 500;
const cache = new Map<string, { at: number; report: PropertyReport }>();
const inflight = new Map<string, Promise<PropertyReport>>();

/** Per-process ceiling on City API calls (all users together). */
const CITY_CALLS_PER_MIN = 240;
let cityWindow = { start: 0, calls: 0 };
function cityCallsAllowed(n: number, now: number): boolean {
  if (now - cityWindow.start > 60_000) cityWindow = { start: now, calls: 0 };
  if (cityWindow.calls + n > CITY_CALLS_PER_MIN) return false;
  cityWindow.calls += n;
  return true;
}

export function cacheKey(a: ParsedAddress, routes: LookupOpts["routes"]): string {
  return [addressPointNumber(a), a.rangeTo ?? "", a.civicRaw ?? "", a.streetName, a.streetType ?? "", a.direction ?? "", routes?.geo === false ? "g0" : "", routes?.street === false ? "s0" : ""].join("|");
}

export function clearLookupCache(): void {
  cache.clear();
  inflight.clear();
  cityWindow = { start: 0, calls: 0 };
}

type Call = { id: TorontoSourceId; run: () => Promise<CkanResult> };

/** The complex check only needs the range and the street; no geometry. */
const SCAN_FIELDS = POINT_READ_FIELDS.filter((f) => f !== "geometry");

/**
 * How far below the typed number a complex's range may start. In the
 * 2026-11-29 samples (33 range points) the widest range was 86 numbers
 * (1-87 Bredonhill Crt); a range starting more than this far below is missed.
 */
export const RANGE_WINDOW = 100;

/** LO_NUM values to ask for: civic-RANGE_WINDOW .. civic (an exact IN filter; CKAN has no range filter). */
export function rangeStarts(civic: number): number[] {
  const from = Math.max(1, civic - RANGE_WINDOW);
  return Array.from({ length: civic - from + 1 }, (_, i) => from + i);
}

async function settle(calls: Call[]): Promise<{ results: Map<number, CkanResult>; checks: SourceCheck[] }> {
  const settled = await Promise.allSettled(calls.map((c) => c.run()));
  const results = new Map<number, CkanResult>();
  const by = new Map<TorontoSourceId, SourceCheck>();
  settled.forEach((s, i) => {
    const id = calls[i].id;
    const had = by.get(id) ?? { id, ok: true, rows: 0, total: 0, truncated: false, ms: 0, calls: 0, error: null };
    if (s.status === "fulfilled") {
      results.set(i, s.value);
      by.set(id, { ...had, rows: had.rows + s.value.records.length, total: had.total + s.value.total, truncated: had.truncated || s.value.truncated, ms: Math.max(had.ms, s.value.ms), calls: had.calls + s.value.requests });
    } else {
      const e = s.reason;
      const msg = e instanceof CkanError ? `${e.kind}: ${e.message}` : String((e as Error)?.message ?? e);
      by.set(id, { ...had, ok: false, calls: had.calls + 1, error: had.error ? `${had.error}; ${msg}` : msg });
    }
  });
  return { results, checks: [...by.values()] };
}

async function run(query: string, a: ParsedAddress, o: LookupOpts): Promise<PropertyReport> {
  const now = o.now?.() ?? new Date();
  const budget = new CallBudget(16);
  const ckan = { fetchImpl: o.fetchImpl, budget, maxRows: o.maxRowsPerCall ?? 1500, pageSize: 500 };
  const geoOn = o.routes?.geo !== false;
  const streetOn = o.routes?.street !== false;

  if (!cityCallsAllowed(6, Date.now())) {
    const sources: SourceCheck[] = [{ id: "toronto-address-points", ok: false, rows: 0, total: 0, truncated: false, ms: 0, calls: 0, error: "busy: PMRFP's City API ceiling reached, try again in a minute" }];
    return buildReport({ query, parsed: a, resolution: { status: "error", message: "busy" }, sources, permitBatches: [], applicationRows: [], applicationFilter: {}, now });
  }

  // 1. The City's own address points for this civic number (and its dash form, cycle 3) on this street name.
  const wantNums = pointNumbers(a);
  const pointCall = await settle([
    {
      id: "toronto-address-points",
      run: () =>
        datastoreSearch(
          {
            resourceId: TORONTO_SOURCES["toronto-address-points"].resourceId,
            q: { LINEAR_NAME: a.streetName.toLowerCase() },
            // One number stays a scalar so the common URL is unchanged (and cacheable at the City's CDN).
            filters: { ADDRESS_NUMBER: wantNums.length === 1 ? wantNums[0] : wantNums },
            fields: POINT_READ_FIELDS,
          },
          { ...ckan, maxRows: 200 },
        ),
    },
  ]);
  const pointResult = pointCall.results.get(0);
  if (!pointResult) {
    return buildReport({ query, parsed: a, resolution: { status: "error", message: pointCall.checks[0]?.error ?? "address points unavailable" }, sources: pointCall.checks, permitBatches: [], applicationRows: [], applicationFilter: {}, now });
  }
  let resolution: Resolution = resolvePoints(pointResult.records, a);
  if (resolution.status === "ambiguous") {
    return buildReport({ query, parsed: a, resolution, sources: pointCall.checks, permitBatches: [], applicationRows: [], applicationFilter: {}, now });
  }

  // 2. Permits by GEO_ID (when resolved) and by the filed street address; planning applications by street.
  const lead = resolution.status === "resolved" ? resolution.points[0] : null;
  const street = permitStreetFilter(a, lead);
  const nums = permitStreetNums(a);
  const geoIds = resolution.status === "resolved" ? [...new Set(resolution.points.map((p) => p.geoId))] : [];
  const permitSources = ["toronto-permits-active", "toronto-permits-cleared"] as const;
  const plan: { call: Call; batch?: Omit<PermitBatch, "rows">; apps?: true }[] = [];
  for (const src of permitSources) {
    const resourceId = TORONTO_SOURCES[src].resourceId;
    if (geoOn && geoIds.length) {
      plan.push({ call: { id: src, run: () => datastoreSearch({ resourceId, filters: { GEO_ID: geoIds }, fields: PERMIT_READ_FIELDS }, ckan) }, batch: { source: src, match: "geo_id" } });
    }
    if (streetOn || !geoIds.length) {
      plan.push({ call: { id: src, run: () => datastoreSearch({ resourceId, filters: { STREET_NUM: nums, ...street }, fields: PERMIT_READ_FIELDS }, ckan) }, batch: { source: src, match: "street_address" } });
    }
  }
  plan.push({
    call: {
      id: "toronto-dev-applications",
      run: () =>
        datastoreSearch(
          { resourceId: TORONTO_SOURCES["toronto-dev-applications"].resourceId, filters: { STREET_NUM: nums, STREET_NAME: a.streetName }, fields: APPLICATION_READ_FIELDS },
          { ...ckan, maxRows: 300 },
        ),
    },
    apps: true,
  });
  // No exact point: is the number inside a complex's range on this street ("51 Bredonhill Crt" -> "1-87")?
  // One call, in parallel with the permit calls: the points on this street whose range STARTS within
  // RANGE_WINDOW numbers below the typed one. Cycle 3, attempt 2: a 500-row scan of the whole street
  // missed complexes on long streets (Yonge, Weston, Eglinton W); this window works on any street.
  // Best effort: it only adds a suggestion link, so a failed call never marks the source failed.
  const scan =
    resolution.status === "not_found" && !a.civicSuffix && !a.rangeTo && cityCallsAllowed(1, Date.now())
      ? settle([
          {
            id: "toronto-address-points",
            run: () =>
              datastoreSearch(
                {
                  resourceId: TORONTO_SOURCES["toronto-address-points"].resourceId,
                  q: { LINEAR_NAME: a.streetName.toLowerCase() },
                  filters: { LO_NUM: rangeStarts(a.civic) },
                  fields: SCAN_FIELDS,
                },
                { ...ckan, maxRows: 500 },
              ),
          },
        ])
      : null;
  const fetched = await settle(plan.map((p) => p.call));
  if (scan) {
    const s = await scan;
    const rows = s.results.get(0)?.records ?? [];
    const within = rangesContaining(rows, a);
    if (within.length) resolution = { status: "not_found", within };
    const pc = pointCall.checks[0];
    if (pc) pointCall.checks[0] = { ...pc, calls: pc.calls + (s.checks[0]?.calls ?? 0), ms: Math.max(pc.ms, s.checks[0]?.ms ?? 0) };
  }
  const permitBatches: PermitBatch[] = [];
  let applicationRows: Record<string, unknown>[] = [];
  plan.forEach((p, i) => {
    const r = fetched.results.get(i);
    if (!r) return;
    if (p.batch) permitBatches.push({ ...p.batch, rows: r.records });
    if (p.apps) applicationRows = r.records;
  });

  return buildReport({
    query,
    parsed: a,
    resolution,
    sources: [...pointCall.checks, ...fetched.checks],
    permitBatches,
    applicationRows,
    applicationFilter: { STREET_TYPE: street.STREET_TYPE, STREET_DIRECTION: street.STREET_DIRECTION },
    now,
  });
}

/** Look up one address. Never throws for a City outage: the report says which source failed. */
export async function lookupProperty(query: string, o: LookupOpts = {}): Promise<PropertyReport> {
  const parsed = parseAddress(query);
  if (!parsed.ok) {
    return buildReport({ query, parsed: null, parseError: parsed.reason, resolution: { status: "skipped" }, sources: [], permitBatches: [], applicationRows: [], applicationFilter: {}, now: o.now?.() ?? new Date() });
  }
  const a = parsed.address;
  const key = cacheKey(a, o.routes);
  if (!o.fresh) {
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < TTL_MS) return { ...hit.report, query, parsed: a };
    const pending = inflight.get(key);
    if (pending) return pending.then((r) => ({ ...r, query, parsed: a }));
  }
  const p = run(query, a, o).then((report) => {
    const complete = report.sources.length > 0 && report.sources.every((s) => s.ok && !s.truncated) && report.resolution.status !== "error";
    if (complete && !o.fresh) {
      if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value as string);
      cache.set(key, { at: Date.now(), report });
    }
    return report;
  });
  if (!o.fresh) inflight.set(key, p);
  try {
    return await p;
  } finally {
    inflight.delete(key);
  }
}
