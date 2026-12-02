/**
 * PROPERTY INTEL command line. Run through scripts/intelligence/run.mjs:
 *
 *   node scripts/intelligence/run.mjs lookup "5 Stratheden Rd"        # the report, summarised
 *   node scripts/intelligence/run.mjs lookup "5 Stratheden Rd" --json # the full report
 *   node scripts/intelligence/run.mjs check [--write]                 # source health manifest
 *   node scripts/intelligence/run.mjs bench [--n=40] [--seed=7] [--label=baseline] [--write]
 *   node scripts/intelligence/run.mjs complexes [--n=20] [--seed=3] [--write] # range points (cycle 3)
 *
 * Read-only against the City of Toronto open-data API. Writes only under
 * docs/intelligence/ and only with --write. Nothing touches the database.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { lookupProperty, type LookupOpts } from "./lookup";
import { titleCase } from "./address";
import { KNOWN_NATIVE_STATUSES } from "./lifecycle";
import { TORONTO_CKAN, TORONTO_SOURCES, type TorontoSourceId } from "./toronto/sources";
import { OPEN_DATA_UA } from "@/lib/open-data/permits";

const args = process.argv.slice(2);
const cmd = args[0];
const flag = (name: string, dflt?: string) => {
  const hit = args.find((a) => a === `--${name}` || a.startsWith(`--${name}=`));
  if (!hit) return dflt;
  return hit.includes("=") ? hit.split("=").slice(1).join("=") : "true";
};
const positional = args.slice(1).filter((a) => !a.startsWith("--"));
const today = new Date().toISOString().slice(0, 10);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function write(rel: string, data: unknown) {
  const p = join(process.cwd(), rel);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, typeof data === "string" ? data : `${JSON.stringify(data, null, 2)}\n`, "utf8");
  console.log(`wrote ${rel}`);
}

async function getJson(url: string): Promise<unknown> {
  const res = await fetch(url, { headers: { "User-Agent": OPEN_DATA_UA, Accept: "application/json" }, signal: AbortSignal.timeout(20_000) });
  const text = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return JSON.parse(text);
}

async function lookupCmd() {
  const q = positional.join(" ");
  if (!q) throw new Error('usage: lookup "<address>"');
  const r = await lookupProperty(q, { fresh: true });
  if (flag("json")) {
    console.log(JSON.stringify(r, null, 2));
    return;
  }
  console.log(`query: ${r.query}  ->  ${r.parsed?.display ?? r.parseError}`);
  console.log(`resolution: ${r.resolution.status}${r.resolution.status === "resolved" ? ` (${r.resolution.street}; GEO_ID ${r.resolution.points.map((p) => p.geoId).join(", ")})` : ""}`);
  if (r.resolution.status === "ambiguous") for (const c of r.resolution.candidates) console.log(`  candidate: ${c.addressFull}`);
  if (r.resolution.status === "not_found") for (const c of r.resolution.within ?? []) console.log(`  part of: ${c.addressFull}`);
  for (const s of r.sources) console.log(`  source ${s.id}: ${s.ok ? "ok" : "FAILED"} rows=${s.rows} total=${s.total} calls=${s.calls} ${s.ms}ms${s.truncated ? " TRUNCATED" : ""}${s.error ? ` ${s.error}` : ""}`);
  console.log(`summary: ${JSON.stringify(r.summary)}`);
  for (const p of r.projects.slice(0, 12)) {
    console.log(`  project ${p.key}  ${p.lead.permitType} / ${p.lead.work}  ${p.open ? "OPEN" : "closed"}  ${p.firstDate}..${p.lastDate}  value=${p.valueCad ?? "-"}`);
    for (const x of p.permits) console.log(`     ${x.permitNum} r${x.revision}  ${x.statusNative} [${x.stage}]  applied ${x.appliedOn} issued ${x.issuedOn} done ${x.completedOn}  via ${x.matchedBy.join("+")}${x.alsoIn ? ` (also in ${x.alsoIn})` : ""}`);
  }
  for (const f of r.findings) console.log(`  ${f.kind} ${f.code} ${JSON.stringify(f.params)} <- ${f.evidence.slice(0, 4).join(", ")}${f.evidence.length > 4 ? "…" : ""}`);
  console.log(`  gaps: ${r.gaps.map((g) => g.code + (g.source ? `:${g.source}` : "")).join(", ")}`);
  console.log(`  applications: ${r.applications.map((a) => `${a.applicationNum} ${a.statusNative}`).join(" | ") || "none"}`);
}

/** Source health: freshness, row counts, schema drift and unseen statuses for the four datasets. */
async function checkCmd() {
  const out: Record<string, unknown> = { checkedAt: new Date().toISOString(), api: TORONTO_CKAN, sources: {} as Record<string, unknown> };
  let drift = false;
  for (const src of Object.values(TORONTO_SOURCES)) {
    const t0 = Date.now();
    const entry: Record<string, unknown> = { label: src.label, resourceId: src.resourceId };
    try {
      const pkg = (await getJson(`${TORONTO_CKAN}/package_show?id=${src.packageId}`)) as { success: boolean; result: Record<string, unknown> & { resources: Record<string, unknown>[] } };
      const res = pkg.result.resources.find((r) => r.id === src.resourceId);
      entry.license_id = pkg.result.license_id;
      entry.refresh_rate = pkg.result.refresh_rate;
      entry.package_last_refreshed = pkg.result.last_refreshed;
      entry.resource_last_modified = res?.last_modified ?? null;
      entry.datastore_active = res?.datastore_active ?? null;
      await sleep(800);
      const ds = (await getJson(`${TORONTO_CKAN}/datastore_search?resource_id=${src.resourceId}&limit=1`)) as { result: { total: number; fields: { id: string; type: string }[] } };
      entry.rows = ds.result.total;
      const live = ds.result.fields.map((f) => f.id);
      const missing = src.fields.filter((f) => !live.includes(f));
      const added = live.filter((f) => !src.fields.includes(f));
      entry.schema = { fields: live.length, missing, added, fingerprint: live.join(",").length };
      if (missing.length) drift = true;
      if (src.id === "toronto-permits-active" || src.id === "toronto-permits-cleared") {
        await sleep(800);
        const latest = (await getJson(`${TORONTO_CKAN}/datastore_search?resource_id=${src.resourceId}&limit=1&sort=APPLICATION_DATE%20desc&fields=APPLICATION_DATE,ISSUED_DATE`)) as { result: { records: Row[] } };
        entry.max_application_date = latest.result.records[0]?.APPLICATION_DATE ?? null;
        await sleep(800);
        // Unseen statuses: a spread sample (CKAN distinct under-reports on these resources).
        const seen = new Set<string>();
        const rowsTotal = entry.rows as number;
        for (const off of [0, Math.floor(rowsTotal / 3), Math.floor((rowsTotal * 2) / 3)]) {
          const page = (await getJson(`${TORONTO_CKAN}/datastore_search?resource_id=${src.resourceId}&limit=1000&offset=${off}&sort=_id&fields=STATUS`)) as { result: { records: Row[] } };
          for (const r of page.result.records) if (r.STATUS) seen.add(String(r.STATUS).replace(/\s+/g, " ").trim());
          await sleep(800);
        }
        entry.statuses_sampled = seen.size;
        entry.unseen_statuses = [...seen].filter((s) => !KNOWN_NATIVE_STATUSES.includes(s.toLowerCase()));
      }
      entry.ok = true;
    } catch (e) {
      entry.ok = false;
      entry.error = String((e as Error)?.message ?? e);
    }
    entry.ms = Date.now() - t0;
    (out.sources as Record<string, unknown>)[src.id] = entry;
    console.log(`${src.id}: ${entry.ok ? "ok" : "FAILED"} rows=${entry.rows} refreshed=${entry.package_last_refreshed ?? entry.resource_last_modified} ${entry.error ?? ""}`);
    await sleep(800);
  }
  out.schemaDrift = drift;
  if (flag("write")) write(`docs/intelligence/SOURCE_PROOFS/${today}-toronto-health.json`, out);
  else console.log(JSON.stringify(out, null, 2));
}

type Row = Record<string, unknown>;

/** Deterministic pseudo-random (mulberry32) so a benchmark sample can be reproduced. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const typedAddress = (r: Row) =>
  [r.STREET_NUM, r.STREET_NAME ? titleCase(String(r.STREET_NAME)) : "", r.STREET_TYPE, r.STREET_DIRECTION].map((v) => String(v ?? "").trim()).filter(Boolean).join(" ");

const TYPE_WORD: Record<string, string> = {
  AVE: "Avenue", ST: "Street", RD: "Road", DR: "Drive", CRES: "Crescent", BLVD: "Boulevard", CRT: "Court", PL: "Place", CRCL: "Circle",
  CRCT: "Circuit", TRL: "Trail", GDNS: "Gardens", SQ: "Square", GRV: "Grove", TER: "Terrace", PKWY: "Parkway", LANE: "Lane", WAY: "Way",
  GT: "Gate", HTS: "Heights", HILL: "Hill", PK: "Park", PATH: "Path", LINE: "Line", WOOD: "Wood", WDS: "Woods", WALK: "Walk", PTWY: "Pathway", MEWS: "Mews",
};
const DIR_WORD: Record<string, string> = { E: "East", W: "West", N: "North", S: "South" };

/** The same address the way a person types it: full words, "34A", a city tail, sometimes a unit. */
function humanAddress(r: Row, i: number): string {
  const num = String(r.STREET_NUM ?? "").trim().replace(/^(\d+)\s+([A-Z])$/, "$1$2");
  const type = String(r.STREET_TYPE ?? "").trim();
  const dir = String(r.STREET_DIRECTION ?? "").trim();
  const line = [num, titleCase(String(r.STREET_NAME ?? "")), TYPE_WORD[type] ?? type, DIR_WORD[dir] ?? dir].filter(Boolean).join(" ");
  return `${i % 4 === 3 ? "Unit 2, " : ""}${line}, Toronto, ON`;
}

/**
 * Benchmark: sample real permits from both datasets, type their filed
 * address the way a person would, run the lookup, and measure whether the
 * sampled permit comes back (recall), how the address resolved, which route
 * found it, and how long it took.
 */
async function benchCmd() {
  const n = Number(flag("n", "40"));
  const seed = Number(flag("seed", "7"));
  const label = flag("label", "run") as string;
  const variant = flag("variant", "filed") as "filed" | "human";
  const legacy = flag("sampler") === "pages5";
  const rand = rng(seed);
  const samples: { source: TorontoSourceId; row: Row }[] = [];
  const seen = new Set<string>();
  for (const src of ["toronto-permits-active", "toronto-permits-cleared"] as const) {
    const meta = (await getJson(`${TORONTO_CKAN}/datastore_search?resource_id=${TORONTO_SOURCES[src].resourceId}&limit=0`)) as { result: { total: number } };
    const total = meta.result.total;
    // One row per random offset (independent samples), one sample per address. --sampler=pages5 replays the baseline's 5-row pages.
    const per = legacy ? 5 : 1;
    const draws = legacy ? Math.ceil(n / 2 / 5) : Math.ceil(n / 2) + 4;
    for (let i = 0; i < draws && samples.filter((x) => x.source === src).length < Math.ceil(n / 2); i++) {
      const offset = Math.floor(rand() * (total - per));
      const page = (await getJson(
        `${TORONTO_CKAN}/datastore_search?resource_id=${TORONTO_SOURCES[src].resourceId}&limit=${per}&offset=${offset}&sort=_id&fields=_id,PERMIT_NUM,REVISION_NUM,STREET_NUM,STREET_NAME,STREET_TYPE,STREET_DIRECTION,GEO_ID,STATUS`,
      )) as { result: { records: Row[] } };
      for (const r of page.result.records) {
        const k = typedAddress(r).toUpperCase();
        if (!legacy && seen.has(k)) continue;
        seen.add(k);
        samples.push({ source: src, row: r });
      }
      await sleep(700);
    }
  }
  const pick = samples.slice(0, n);
  const rows: Record<string, unknown>[] = [];
  const opts: LookupOpts = { fresh: true };
  for (const [i, s] of pick.entries()) {
    const q = variant === "human" ? humanAddress(s.row, i) : typedAddress(s.row);
    const t0 = Date.now();
    const r = await lookupProperty(q, opts);
    const ms = Date.now() - t0;
    const target = r.permits.find((p) => p.permitNum === String(s.row.PERMIT_NUM).trim() && p.revision === String(s.row.REVISION_NUM ?? "00").trim());
    const resolvedIds = r.resolution.status === "resolved" ? r.resolution.points.map((p) => p.geoId) : [];
    const row = {
      i,
      source: s.source,
      permit: `${s.row.PERMIT_NUM} r${s.row.REVISION_NUM}`,
      query: q,
      parse: r.parseError ?? "ok",
      resolution: r.resolution.status,
      candidates: r.resolution.status === "ambiguous" ? r.resolution.candidates.length : 0,
      geoId: s.row.GEO_ID ?? null,
      geoIdResolved: s.row.GEO_ID ? resolvedIds.includes(String(s.row.GEO_ID)) : null,
      found: Boolean(target),
      foundBy: target?.matchedBy ?? [],
      permitsReturned: r.permits.length,
      sourcesOk: r.sources.every((x) => x.ok),
      truncated: r.sources.some((x) => x.truncated),
      calls: r.sources.reduce((a, x) => a + x.calls, 0),
      ms,
    };
    rows.push(row);
    console.log(`${i + 1}/${pick.length} ${row.found ? "FOUND" : "miss "} ${row.resolution.padEnd(9)} ${String(ms).padStart(5)}ms ${q}  [${row.permit}] ${row.foundBy.join("+")}`);
    await sleep(900);
  }
  const k = rows.length || 1;
  const count = (f: (r: Record<string, unknown>) => boolean) => rows.filter(f).length;
  const lat = rows.map((r) => r.ms as number).sort((a, b) => a - b);
  const metrics = {
    samples: rows.length,
    parse_ok: count((r) => r.parse === "ok") / k,
    resolved: count((r) => r.resolution === "resolved") / k,
    ambiguous: count((r) => r.resolution === "ambiguous") / k,
    not_found: count((r) => r.resolution === "not_found") / k,
    errors: count((r) => r.resolution === "error") / k,
    recall: count((r) => r.found === true) / k,
    recall_geo: count((r) => (r.foundBy as string[]).includes("geo_id")) / k,
    recall_street: count((r) => (r.foundBy as string[]).includes("street_address")) / k,
    recall_street_only: count((r) => (r.foundBy as string[]).join() === "street_address") / k,
    geo_id_in_resolution: count((r) => r.geoIdResolved === true) / Math.max(1, count((r) => r.geoIdResolved !== null)),
    all_sources_ok: count((r) => r.sourcesOk === true) / k,
    p50_ms: lat[Math.floor(lat.length * 0.5)] ?? null,
    p95_ms: lat[Math.min(lat.length - 1, Math.floor(lat.length * 0.95))] ?? null,
    mean_calls: rows.reduce((a, r) => a + (r.calls as number), 0) / k,
  };
  console.log(JSON.stringify(metrics, null, 2));
  if (flag("write")) write(`docs/intelligence/benchmarks/${today}-${label}.json`, { label, seed, n, variant, sampler: legacy ? "pages5" : "independent", ranAt: new Date().toISOString(), metrics, rows });
}

/**
 * Complexes benchmark (cycle 3): sample the City's RANGE address points
 * (LO_NUM < HI_NUM: complexes, strips, semis; about 0.4% of all points), then
 * look each one up twice: by its own dash form ("315-345 Flint Rd": must
 * resolve to that point) and by one number inside it ("325 Flint Rd": must
 * resolve to its own point or suggest the complex).
 */
async function complexesCmd() {
  const n = Number(flag("n", "20"));
  const seed = Number(flag("seed", "3"));
  const label = flag("label", "complexes") as string;
  const rand = rng(seed);
  const AP = TORONTO_SOURCES["toronto-address-points"].resourceId;
  const meta = (await getJson(`${TORONTO_CKAN}/datastore_search?resource_id=${AP}&limit=0`)) as { result: { total: number } };
  const picks: Row[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < 40 && picks.length < n; i++) {
    const offset = Math.floor(rand() * (meta.result.total - 500));
    const page = (await getJson(
      `${TORONTO_CKAN}/datastore_search?resource_id=${AP}&limit=500&offset=${offset}&sort=_id&fields=ADDRESS_POINT_ID,ADDRESS_NUMBER,LO_NUM,HI_NUM,LINEAR_NAME_FULL,ADDRESS_FULL,ADDRESS_CLASS_DESC`,
    )) as { result: { records: Row[] } };
    for (const r of page.result.records) {
      const lo = Number(r.LO_NUM);
      const hi = Number(r.HI_NUM);
      const k = String(r.ADDRESS_FULL).toUpperCase();
      if (!Number.isInteger(lo) || !Number.isInteger(hi) || hi <= lo || seen.has(k)) continue;
      seen.add(k);
      picks.push(r);
    }
    await sleep(700);
  }
  const rows: Record<string, unknown>[] = [];
  for (const [i, p] of picks.slice(0, n).entries()) {
    const lo = Number(p.LO_NUM);
    const hi = Number(p.HI_NUM);
    const inside = Math.min(hi, lo + 2 * Math.max(1, Math.floor((hi - lo) / 4)));
    const street = String(p.LINEAR_NAME_FULL);
    const geoId = String(p.ADDRESS_POINT_ID);
    const t0 = Date.now();
    const a = await lookupProperty(`${p.ADDRESS_NUMBER} ${street}`, { fresh: true });
    const msA = Date.now() - t0;
    await sleep(2000);
    const t1 = Date.now();
    const b = await lookupProperty(`${inside} ${street}`, { fresh: true });
    const msB = Date.now() - t1;
    const within = b.resolution.status === "not_found" ? (b.resolution.within ?? []).map((w) => w.addressFull) : [];
    const row = {
      i,
      point: String(p.ADDRESS_FULL),
      class: p.ADDRESS_CLASS_DESC,
      rangeQuery: `${p.ADDRESS_NUMBER} ${street}`,
      rangeParse: a.parseError ?? "ok",
      rangeResolution: a.resolution.status,
      rangeResolvedToPoint: a.resolution.status === "resolved" && a.resolution.points.some((x) => x.geoId === geoId),
      rangePermits: a.permits.length,
      insideQuery: `${inside} ${street}`,
      insideResolution: b.resolution.status,
      insideSuggested: within.some((w) => w.toUpperCase() === String(p.ADDRESS_FULL).toUpperCase()),
      within,
      msA,
      msB,
    };
    rows.push(row);
    console.log(`${i + 1}/${n} ${row.rangeResolvedToPoint ? "RANGE-OK" : "range-x "} ${row.insideResolution === "resolved" ? "inside-own" : row.insideSuggested ? "inside-SUGGESTED" : "inside-x"}  ${row.point}  | ${row.insideQuery} -> ${within.join("; ") || b.resolution.status}`);
    await sleep(2000);
  }
  const k = rows.length || 1;
  const c = (f: (r: Record<string, unknown>) => boolean) => rows.filter(f).length;
  const metrics = {
    samples: rows.length,
    range_parse_ok: c((r) => r.rangeParse === "ok") / k,
    range_resolved_to_point: c((r) => r.rangeResolvedToPoint === true) / k,
    inside_resolved_own_point: c((r) => r.insideResolution === "resolved") / k,
    inside_suggested_complex: c((r) => r.insideSuggested === true) / k,
    inside_covered: c((r) => r.insideResolution === "resolved" || r.insideSuggested === true) / k,
    inside_errors: c((r) => r.insideResolution === "error") / k,
  };
  console.log(JSON.stringify(metrics, null, 2));
  if (flag("write")) write(`docs/intelligence/benchmarks/${today}-${label}.json`, { label, seed, n, ranAt: new Date().toISOString(), metrics, rows });
}

const commands: Record<string, () => Promise<void>> = { lookup: lookupCmd, check: checkCmd, bench: benchCmd, complexes: complexesCmd };
const fn = commands[cmd ?? ""];
if (!fn) {
  console.log("commands: lookup <address> [--json] | check [--write] | bench [--n=40] [--seed=7] [--variant=filed|human] [--sampler=pages5] [--label=x] [--write] | complexes [--n=20] [--seed=3] [--label=x] [--write]");
} else {
  fn().catch((e) => {
    console.error(e);
    process.exitCode = 1;
  });
}
