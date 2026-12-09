/**
 * D1 persistence for collected records: observations, current records,
 * field-level changes, source state and the review queue.
 *
 * Every write batch opens with the same authority gate the rest of the native
 * app uses, so nothing lands in a database that is not the live application
 * copy. Reads never need it.
 */
import type { D1Binding, D1Statement } from "@/lib/d1/contracts";
import type { NormalizedRecord, Observation, StoredRecord } from "./types";
import { chunk, newId, stableStringify } from "./util";
import type { RowResult } from "./normalize/toronto";

export const AUTHORITY = "EXISTS (SELECT 1 FROM _customer_app_authority WHERE id=1 AND mode='native-v1')";
export const gate = (db: D1Binding) =>
  db.prepare(`SELECT CASE WHEN ${AUTHORITY} THEN 1 ELSE json('native_app_authority_unavailable') END`);

export const INTEL_TABLES = [
  "intel_source_state", "intel_observations", "intel_records", "intel_record_changes", "intel_projects",
  "intel_project_links", "intel_project_events", "intel_review_queue", "intel_answers", "intel_feedback", "intel_follows",
] as const;

let readyCache: { at: number; ready: boolean } | null = null;

/** True once Dev has applied deploy/vps/project-intelligence.sql. Cached for a minute. */
export async function intelReady(db: D1Binding, now = Date.now()): Promise<boolean> {
  if (readyCache && now - readyCache.at < 60_000) return readyCache.ready;
  const row = await db
    .prepare(`SELECT count(*) AS n FROM sqlite_master WHERE type='table' AND name IN (${INTEL_TABLES.map(() => "?").join(",")})`)
    .bind(...INTEL_TABLES)
    .first<{ n: number }>();
  const ready = Number(row?.n ?? 0) === INTEL_TABLES.length;
  readyCache = { at: now, ready };
  return ready;
}
export function resetReadyCache() {
  readyCache = null;
}

/** Run statements in gated batches of at most `size` (D1 keeps a batch in one transaction). */
export async function writeBatches(db: D1Binding, statements: D1Statement[], size = 40): Promise<void> {
  for (const part of chunk(statements, size)) await db.batch([gate(db), ...part]);
}

/* ------------------------------------------------------------ source state */

export interface Checkpoint {
  version: string;
  offset: number;
  startedAt: string;
}

/**
 * When we last confirmed the publisher's data, for "last checked" on public pages.
 * A run that finds the resource unchanged records an attempt but not a new
 * success, so after a clean run the later of the two is the honest date.
 * Any other state (error, partial, review, running) shows the last success only.
 */
export function lastCheckedAt(state: Pick<SourceState, "status" | "lastAttemptAt" | "lastSuccessAt"> | undefined): string | null {
  if (!state) return null;
  const success = state.lastSuccessAt;
  if (state.status !== "ok" || !state.lastAttemptAt) return success;
  if (!success) return null;
  return Date.parse(state.lastAttemptAt) > Date.parse(success) ? state.lastAttemptAt : success;
}

export interface SourceState {
  sourceId: string;
  status: "idle" | "running" | "ok" | "partial" | "error" | "blocked" | "review";
  resourceVersion: string | null;
  schemaHash: string | null;
  parserVersion: string | null;
  checkpoint: Checkpoint | null;
  etag: string | null;
  lastModified: string | null;
  runStartedAt: string | null;
  lastAttemptAt: string | null;
  lastSuccessAt: string | null;
  lastError: string | null;
  lastErrorAt: string | null;
  consecutiveFailures: number;
  rowsSeen: number;
  rowsNew: number;
  rowsChanged: number;
  rowsMissing: number;
  rowsRejected: number;
  updatedAt: string;
}

export function emptyState(sourceId: string, now: string): SourceState {
  return {
    sourceId, status: "idle", resourceVersion: null, schemaHash: null, parserVersion: null, checkpoint: null, etag: null,
    lastModified: null, runStartedAt: null, lastAttemptAt: null, lastSuccessAt: null, lastError: null, lastErrorAt: null,
    consecutiveFailures: 0, rowsSeen: 0, rowsNew: 0, rowsChanged: 0, rowsMissing: 0, rowsRejected: 0, updatedAt: now,
  };
}

type StateRow = Record<string, string | number | null>;
function stateFromRow(r: StateRow): SourceState {
  let checkpoint: Checkpoint | null = null;
  try {
    checkpoint = r.checkpoint ? (JSON.parse(String(r.checkpoint)) as Checkpoint) : null;
  } catch {
    checkpoint = null;
  }
  const n = (k: string) => Number(r[k] ?? 0);
  const s = (k: string) => (r[k] == null ? null : String(r[k]));
  return {
    sourceId: String(r.source_id), status: String(r.status) as SourceState["status"], resourceVersion: s("resource_version"),
    schemaHash: s("schema_hash"), parserVersion: s("parser_version"), checkpoint, etag: s("etag"), lastModified: s("last_modified"),
    runStartedAt: s("run_started_at"), lastAttemptAt: s("last_attempt_at"), lastSuccessAt: s("last_success_at"),
    lastError: s("last_error"), lastErrorAt: s("last_error_at"), consecutiveFailures: n("consecutive_failures"),
    rowsSeen: n("rows_seen"), rowsNew: n("rows_new"), rowsChanged: n("rows_changed"), rowsMissing: n("rows_missing"),
    rowsRejected: n("rows_rejected"), updatedAt: String(r.updated_at),
  };
}

export async function readSourceState(db: D1Binding, sourceId: string): Promise<SourceState | null> {
  const row = await db.prepare("SELECT * FROM intel_source_state WHERE source_id=?").bind(sourceId).first<StateRow>();
  return row ? stateFromRow(row) : null;
}

export async function listSourceStates(db: D1Binding): Promise<SourceState[]> {
  const { results } = await db.prepare("SELECT * FROM intel_source_state ORDER BY source_id").all<StateRow>();
  return results.map(stateFromRow);
}

export function saveStateStatement(db: D1Binding, s: SourceState): D1Statement {
  const cols = [
    "source_id", "status", "resource_version", "schema_hash", "parser_version", "checkpoint", "etag", "last_modified",
    "run_started_at", "last_attempt_at", "last_success_at", "last_error", "last_error_at", "consecutive_failures",
    "rows_seen", "rows_new", "rows_changed", "rows_missing", "rows_rejected", "updated_at",
  ];
  return db
    .prepare(`INSERT INTO intel_source_state (${cols.join(",")}) VALUES (${cols.map(() => "?").join(",")})
      ON CONFLICT(source_id) DO UPDATE SET ${cols.slice(1).map((c) => `${c}=excluded.${c}`).join(",")}`)
    .bind(
      s.sourceId, s.status, s.resourceVersion, s.schemaHash, s.parserVersion, s.checkpoint ? JSON.stringify(s.checkpoint) : null,
      s.etag, s.lastModified, s.runStartedAt, s.lastAttemptAt, s.lastSuccessAt, s.lastError?.slice(0, 500) ?? null, s.lastErrorAt,
      s.consecutiveFailures, s.rowsSeen, s.rowsNew, s.rowsChanged, s.rowsMissing, s.rowsRejected, s.updatedAt,
    );
}

export async function saveSourceState(db: D1Binding, s: SourceState): Promise<void> {
  await db.batch([gate(db), saveStateStatement(db, s)]);
}

/* ------------------------------------------------------------ review queue */

export type ReviewKind = "schema_drift" | "access_restricted" | "persistent_failure" | "parse_failures" | "conflict";

export function openReviewStatement(db: D1Binding, sourceId: string, kind: ReviewKind, detail: string, now: string): D1Statement {
  return db
    .prepare("INSERT OR IGNORE INTO intel_review_queue (id,source_id,kind,detail,created_at) VALUES (?,?,?,?,?)")
    .bind(newId(), sourceId, kind, detail.slice(0, 2000), now);
}

export async function openReviews(db: D1Binding) {
  const { results } = await db
    .prepare("SELECT id,source_id,kind,detail,created_at FROM intel_review_queue WHERE resolved_at IS NULL ORDER BY created_at DESC LIMIT 100")
    .all<{ id: string; source_id: string; kind: ReviewKind; detail: string; created_at: string }>();
  return results;
}

/* ------------------------------------------------------------ records */

type RecordRow = Record<string, string | number | null>;

export function recordFromRow(r: RecordRow): StoredRecord {
  return {
    id: String(r.id), sourceId: String(r.source_id), nativeId: String(r.native_id), kind: r.kind as StoredRecord["kind"],
    stage: r.stage as StoredRecord["stage"], country: r.country as StoredRecord["country"],
    issuer: (r.issuer as string) ?? null, issuerKey: (r.issuer_key as string) ?? null, title: String(r.title),
    reference: (r.reference as string) ?? null, category: (r.category as string) ?? null,
    publishedOn: (r.published_on as string) ?? null, closesOn: (r.closes_on as string) ?? null, awardedOn: (r.awarded_on as string) ?? null,
    fields: JSON.parse(String(r.fields ?? "{}")) as Record<string, unknown>, contentHash: String(r.content_hash),
    observationId: String(r.observation_id), firstSeenAt: String(r.first_seen_at), lastSeenAt: String(r.last_seen_at),
    lastChangedAt: String(r.last_changed_at), missingSince: (r.missing_since as string) ?? null,
  };
}

/** Fields compared between versions, and whether a change matters to someone bidding. */
const TRACKED: { field: string; read: (r: NormalizedRecord) => unknown; material: boolean }[] = [
  { field: "closes_on", read: (r) => r.closesOn, material: true },
  { field: "description", read: (r) => r.fields.description ?? null, material: true },
  { field: "rfx_type", read: (r) => r.fields.rfx_type ?? null, material: true },
  { field: "notice_type", read: (r) => r.fields.notice_type ?? null, material: true },
  { field: "stage", read: (r) => r.stage, material: true },
  { field: "winners", read: (r) => r.fields.winners ?? null, material: true },
  { field: "category", read: (r) => r.category, material: false },
  { field: "published_on", read: (r) => r.publishedOn, material: false },
  { field: "awarded_on", read: (r) => r.awardedOn, material: false },
  { field: "divisions", read: (r) => r.fields.divisions ?? null, material: false },
  { field: "wards", read: (r) => r.fields.wards ?? null, material: false },
];

const asText = (v: unknown): string | null =>
  v == null ? null : (typeof v === "string" ? v : stableStringify(v)).slice(0, 4000);

export function diffRecord(prev: NormalizedRecord, next: NormalizedRecord) {
  return TRACKED.flatMap(({ field, read, material }) => {
    const a = asText(read(prev));
    const b = asText(read(next));
    return a === b ? [] : [{ field, oldValue: a, newValue: b, material }];
  });
}

export interface IngestContext {
  fetchedAt: string;
  resourceVersion: string | null;
  parserVersion: string;
  /** Start of the current pass. A record already seen in this pass is being republished on a sibling row. */
  runStartedAt?: string;
}

export interface IngestResult {
  seen: number;
  created: number;
  changed: number;
  unchanged: number;
  supersededVariants: number;
  rejected: { nativeId: string | null; reason: string }[];
  /** Records that are new, changed or back after being missing: their projects need a refresh. */
  touched: string[];
  returned: string[];
}

const RECORD_COLS = [
  "id", "source_id", "native_id", "kind", "stage", "country", "issuer", "issuer_key", "title", "reference", "category",
  "published_on", "closes_on", "awarded_on", "fields", "content_hash", "observation_id", "first_seen_at", "last_seen_at",
  "last_changed_at", "missing_since",
];

/** Write one page of normalized rows. Rows must arrive in source order (later rows win within a page). */
export async function ingestPage(db: D1Binding, results: RowResult[], ctx: IngestContext): Promise<IngestResult> {
  const out: IngestResult = { seen: 0, created: 0, changed: 0, unchanged: 0, supersededVariants: 0, rejected: [], touched: [], returned: [] };
  const latest = new Map<string, Extract<RowResult, { ok: true }>>();
  for (const r of results) {
    if (!r.ok) out.rejected.push({ nativeId: r.nativeId, reason: r.reason });
    else latest.set(r.nativeId, r);
  }
  if (!latest.size) return out;
  const sourceId = [...latest.values()][0].record.sourceId;
  const ids = [...latest.keys()];
  out.seen = ids.length;

  const existing = new Map<string, StoredRecord>();
  for (const part of chunk(ids, 90)) {
    const { results: rows } = await db
      .prepare(`SELECT * FROM intel_records WHERE source_id=? AND native_id IN (${part.map(() => "?").join(",")})`)
      .bind(sourceId, ...part)
      .all<RecordRow>();
    for (const row of rows) existing.set(String(row.native_id), recordFromRow(row));
  }
  // A row whose content we already stored once, and which has since been replaced, is a stale
  // duplicate the City keeps publishing (one document can appear on several rows). Never re-apply it.
  const differing = ids.filter((id) => existing.has(id) && existing.get(id)!.contentHash !== latest.get(id)!.record.contentHash);
  const known = new Set<string>();
  for (const part of chunk(differing, 45)) {
    const { results: rows } = await db
      .prepare(`SELECT native_id, content_hash FROM intel_observations WHERE source_id=? AND (${part.map(() => "(native_id=? AND content_hash=?)").join(" OR ")})`)
      .bind(sourceId, ...part.flatMap((id) => [id, latest.get(id)!.record.contentHash]))
      .all<{ native_id: string; content_hash: string }>();
    for (const row of rows) known.add(`${row.native_id}\u0001${row.content_hash}`);
  }

  const statements: D1Statement[] = [];
  const seenOnly: string[] = [];
  const observation = (r: Extract<RowResult, { ok: true }>, id: string): Observation & { id: string } => ({
    id, sourceId, nativeId: r.nativeId, contentHash: r.record.contentHash, resourceVersion: ctx.resourceVersion,
    parserVersion: ctx.parserVersion, fetchedAt: ctx.fetchedAt, sourceModified: null, payload: r.payload,
  });
  const insertObservation = (o: Observation & { id: string }) =>
    db
      .prepare(`INSERT INTO intel_observations (id,source_id,native_id,content_hash,resource_version,parser_version,fetched_at,source_modified,payload)
        VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(source_id,native_id,content_hash) DO NOTHING`)
      .bind(o.id, o.sourceId, o.nativeId, o.contentHash, o.resourceVersion, o.parserVersion, o.fetchedAt, o.sourceModified, JSON.stringify(o.payload));

  for (const id of ids) {
    const r = latest.get(id)!;
    const prev = existing.get(id);
    const rec = r.record;
    if (!prev) {
      const recordId = newId();
      const obsId = newId();
      statements.push(insertObservation(observation(r, obsId)));
      statements.push(
        db
          .prepare(`INSERT INTO intel_records (${RECORD_COLS.join(",")}) VALUES (${RECORD_COLS.map(() => "?").join(",")})
            ON CONFLICT(source_id,native_id) DO NOTHING`)
          .bind(
            recordId, rec.sourceId, rec.nativeId, rec.kind, rec.stage, rec.country, rec.issuer, rec.issuerKey, rec.title,
            rec.reference, rec.category, rec.publishedOn, rec.closesOn, rec.awardedOn, JSON.stringify(rec.fields), rec.contentHash,
            obsId, ctx.fetchedAt, ctx.fetchedAt, ctx.fetchedAt, null,
          ),
      );
      out.created++;
      out.touched.push(recordId);
      continue;
    }
    if (prev.contentHash === rec.contentHash || known.has(`${id}\u0001${rec.contentHash}`)) {
      if (prev.contentHash !== rec.contentHash) out.supersededVariants++;
      out.unchanged++;
      seenOnly.push(id);
      if (prev.missingSince) {
        out.returned.push(prev.id);
        out.touched.push(prev.id);
      }
      continue;
    }
    // Two rows for one document in the same snapshot are not an amendment over time: the later row
    // wins without logging a change (the City republishes a document on sibling rows).
    const sibling = !!ctx.runStartedAt && prev.lastSeenAt >= ctx.runStartedAt;
    const obsId = newId();
    statements.push(insertObservation(observation(r, obsId)));
    statements.push(
      db
        .prepare(`UPDATE intel_records SET stage=?,issuer=?,issuer_key=?,title=?,reference=?,category=?,published_on=?,closes_on=?,
            awarded_on=?,fields=?,content_hash=?,observation_id=?,last_seen_at=?,last_changed_at=?,missing_since=NULL
          WHERE id=? AND content_hash=?`)
        .bind(
          rec.stage, rec.issuer, rec.issuerKey, rec.title, rec.reference, rec.category, rec.publishedOn, rec.closesOn, rec.awardedOn,
          JSON.stringify(rec.fields), rec.contentHash, obsId, ctx.fetchedAt, ctx.fetchedAt, prev.id, prev.contentHash,
        ),
    );
    for (const c of sibling ? [] : diffRecord(prev, rec)) {
      statements.push(
        db
          .prepare(`INSERT INTO intel_record_changes (id,record_id,field,old_value,new_value,material,observed_at,observation_id)
            VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(record_id,field,observation_id) DO NOTHING`)
          .bind(newId(), prev.id, c.field, c.oldValue, c.newValue, c.material ? 1 : 0, ctx.fetchedAt, obsId),
      );
    }
    if (prev.missingSince) out.returned.push(prev.id);
    if (sibling) out.supersededVariants++;
    else out.changed++;
    out.touched.push(prev.id);
  }
  for (const part of chunk(seenOnly, 90)) {
    statements.push(
      db
        .prepare(`UPDATE intel_records SET last_seen_at=?, missing_since=NULL WHERE source_id=? AND native_id IN (${part.map(() => "?").join(",")})`)
        .bind(ctx.fetchedAt, sourceId, ...part),
    );
  }
  await writeBatches(db, statements);
  return out;
}

/** After a complete pass over a resource version: records not seen since the run began are missing (never "cancelled"). */
export async function markMissing(db: D1Binding, sourceId: string, runStartedAt: string, now: string): Promise<string[]> {
  const [, res] = await db.batch<{ id: string }>([
    gate(db),
    db
      .prepare("UPDATE intel_records SET missing_since=? WHERE source_id=? AND last_seen_at < ? AND missing_since IS NULL RETURNING id")
      .bind(now, sourceId, runStartedAt),
  ]);
  return (res?.results ?? []).map((r) => r.id);
}

export async function readRecords(db: D1Binding, ids: string[]): Promise<StoredRecord[]> {
  const out: StoredRecord[] = [];
  for (const part of chunk(ids, 90)) {
    const { results } = await db
      .prepare(`SELECT * FROM intel_records WHERE id IN (${part.map(() => "?").join(",")})`)
      .bind(...part)
      .all<RecordRow>();
    out.push(...results.map(recordFromRow));
  }
  return out;
}

export async function recordsByReference(db: D1Binding, refs: string[]): Promise<StoredRecord[]> {
  const out: StoredRecord[] = [];
  for (const part of chunk([...new Set(refs)], 90)) {
    if (!part.length) continue;
    const { results } = await db
      .prepare(`SELECT * FROM intel_records WHERE reference IN (${part.map(() => "?").join(",")})`)
      .bind(...part)
      .all<RecordRow>();
    out.push(...results.map(recordFromRow));
  }
  return out;
}

/** Opportunity records whose text names one of these document numbers. */
export async function recordsReferring(db: D1Binding, refs: string[]): Promise<StoredRecord[]> {
  const out: StoredRecord[] = [];
  for (const part of chunk([...new Set(refs)], 90)) {
    if (!part.length) continue;
    const { results } = await db
      .prepare(`SELECT r.* FROM intel_records r WHERE r.kind='opportunity' AND EXISTS (
          SELECT 1 FROM json_each(r.fields,'$.referenced_docs') j WHERE j.value IN (${part.map(() => "?").join(",")}))`)
      .bind(...part)
      .all<RecordRow>();
    out.push(...results.map(recordFromRow));
  }
  return out;
}

export async function recordChanges(db: D1Binding, recordIds: string[], since?: string) {
  const out: { id: string; record_id: string; field: string; old_value: string | null; new_value: string | null; material: number; observed_at: string }[] = [];
  for (const part of chunk(recordIds, 90)) {
    if (!part.length) continue;
    const { results } = await db
      .prepare(`SELECT id,record_id,field,old_value,new_value,material,observed_at FROM intel_record_changes
        WHERE record_id IN (${part.map(() => "?").join(",")}) ${since ? "AND observed_at > ?" : ""} ORDER BY observed_at DESC LIMIT 200`)
      .bind(...part, ...(since ? [since] : []))
      .all<(typeof out)[number]>();
    out.push(...results);
  }
  return out.sort((a, b) => b.observed_at.localeCompare(a.observed_at));
}
