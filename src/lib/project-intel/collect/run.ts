/**
 * One collection run for one source: incremental, restartable, bounded.
 *
 * 1. Ask the publisher for the resource version; if it has not changed and
 *    the last full pass is recent, stop (no rows fetched).
 * 2. Otherwise page through the datastore in _id order from the saved
 *    checkpoint, normalizing and storing each page, and refreshing the
 *    projects the page touched.
 * 3. After the last page, records the pass did not see are marked missing.
 *
 * A run that hits its time budget saves the checkpoint and resumes next time.
 * An access restriction marks the source blocked and files a review item;
 * nothing retries it until a person clears the block.
 */
import type { D1Binding } from "@/lib/d1/contracts";
import type { SourceDefinition } from "../types";
import { AccessRestrictedError, HostLimiter, type FetchLike, type Sleep } from "./http";
import { checkSchema, ckanPage, ckanResourceVersion, parseCkanEndpoint } from "./ckan";
import { normalizerFor } from "../normalize/toronto";
import {
  emptyState, ingestPage, markMissing, openReviewStatement, readSourceState, saveStateStatement, gate,
  type SourceState,
} from "../store";
import { refreshProjectsForRecords } from "../resolve";

export interface CollectDeps {
  db: D1Binding;
  fetchImpl?: FetchLike;
  sleep?: Sleep;
  now?: () => Date;
  limiter?: HostLimiter;
  /** Stop and checkpoint after this long (ms). */
  timeBudgetMs?: number;
  pageSize?: number;
  /** Re-read an unchanged resource anyway after this many days. */
  forceRefreshDays?: number;
}

export type CollectOutcome = "skipped_unchanged" | "skipped_running" | "complete" | "partial" | "blocked" | "error" | "review";

export interface CollectReport {
  sourceId: string;
  outcome: CollectOutcome;
  version: string | null;
  pages: number;
  seen: number;
  created: number;
  changed: number;
  supersededVariants: number;
  missing: number;
  rejected: number;
  projectsTouched: number;
  message: string;
}

const LOCK_MS = 30 * 60_000;
const FAILURES_BEFORE_REVIEW = 3;

export async function collectSource(def: SourceDefinition, deps: CollectDeps): Promise<CollectReport> {
  const { db } = deps;
  const clock = deps.now ?? (() => new Date());
  const started = clock().getTime();
  const iso = () => clock().toISOString();
  const report: CollectReport = {
    sourceId: def.id, outcome: "error", version: null, pages: 0, seen: 0, created: 0, changed: 0, supersededVariants: 0,
    missing: 0, rejected: 0, projectsTouched: 0, message: "",
  };
  if (def.method !== "ckan_datastore" || !def.endpoint) {
    report.message = `no collector for method ${def.method}`;
    return report;
  }
  if (def.status === "blocked" || def.status === "manual" || def.status === "proposed") {
    report.outcome = "blocked";
    report.message = `registry status is ${def.status}; not collected`;
    return report;
  }

  const state: SourceState = (await readSourceState(db, def.id)) ?? emptyState(def.id, iso());
  if (state.status === "blocked") {
    report.outcome = "blocked";
    report.message = `blocked since ${state.lastErrorAt}: ${state.lastError}. Clear it on /admin/project-intel after checking the publisher.`;
    return report;
  }
  if (state.status === "running" && state.runStartedAt && started - Date.parse(state.lastAttemptAt ?? state.runStartedAt) < LOCK_MS) {
    report.outcome = "skipped_running";
    report.message = "another run is in progress";
    return report;
  }

  const limiter = deps.limiter ?? new HostLimiter(() => clock().getTime(), deps.sleep);
  const http = { limiter, hostRate: def.hostRate ?? 1, fetchImpl: deps.fetchImpl, sleep: deps.sleep };
  const ep = parseCkanEndpoint(def.endpoint);
  const pageSize = deps.pageSize ?? 500;
  const budget = deps.timeBudgetMs ?? 50_000;
  const normalize = normalizerFor(def);

  const fail = async (error: unknown): Promise<CollectReport> => {
    const now = iso();
    const message = error instanceof Error ? error.message : String(error);
    state.lastAttemptAt = now;
    state.lastError = message.slice(0, 500);
    state.lastErrorAt = now;
    state.updatedAt = now;
    const statements = [];
    if (error instanceof AccessRestrictedError) {
      state.status = "blocked";
      report.outcome = "blocked";
      statements.push(openReviewStatement(db, def.id, "access_restricted", `${message}. Collection stopped. Use the publisher's supported route (bulk file, API key, written permission) before clearing.`, now));
    } else {
      state.consecutiveFailures += 1;
      state.status = "error";
      report.outcome = "error";
      if (state.consecutiveFailures >= FAILURES_BEFORE_REVIEW) {
        statements.push(openReviewStatement(db, def.id, "persistent_failure", `${state.consecutiveFailures} failed runs in a row; last: ${message}`, now));
      }
    }
    statements.push(saveStateStatement(db, state));
    try {
      await db.batch([gate(db), ...statements]);
      report.message = message;
    } catch (saveError) {
      // The database refused even the status write (no authority marker, or it is down): report both.
      report.outcome = "error";
      report.message = `${message}; source state not saved: ${(saveError as Error).message}`.slice(0, 500);
    }
    return report;
  };

  let version: string;
  try {
    version = (await ckanResourceVersion(ep, http)).version;
  } catch (error) {
    return fail(error);
  }
  report.version = version;

  const forceDays = deps.forceRefreshDays ?? 7;
  const resuming = state.checkpoint?.version === version;
  const fresh = state.lastSuccessAt && started - Date.parse(state.lastSuccessAt) < forceDays * 86_400_000;
  if (!resuming && state.resourceVersion === version && fresh) {
    state.lastAttemptAt = iso();
    state.updatedAt = state.lastAttemptAt;
    await db.batch([gate(db), saveStateStatement(db, state)]);
    report.outcome = "skipped_unchanged";
    report.message = `resource version ${version} unchanged since ${state.lastSuccessAt}`;
    return report;
  }

  const runStartedAt = resuming ? state.checkpoint!.startedAt : iso();
  let offset = resuming ? state.checkpoint!.offset : 0;
  if (!resuming) {
    state.rowsSeen = state.rowsNew = state.rowsChanged = state.rowsMissing = state.rowsRejected = 0;
  }
  state.status = "running";
  state.runStartedAt = runStartedAt;
  state.lastAttemptAt = iso();
  state.parserVersion = def.parserVersion ?? null;
  state.checkpoint = { version, offset, startedAt: runStartedAt };
  state.updatedAt = state.lastAttemptAt;
  await db.batch([gate(db), saveStateStatement(db, state)]);

  try {
    let schemaChecked = false;
    for (;;) {
      const page = await ckanPage(ep, offset, pageSize, http);
      report.pages++;
      if (!schemaChecked) {
        schemaChecked = true;
        const schema = checkSchema(page.columns, def.expectedColumns);
        const needed = [def.nativeId, ...(def.fields ?? []).filter((f) => f.keep).map((f) => f.source)].filter(Boolean) as string[];
        const lostNeeded = schema.missing.filter((c) => needed.includes(c));
        if (lostNeeded.length) {
          const now = iso();
          state.status = "review";
          state.lastError = `columns missing: ${lostNeeded.join(", ")}`;
          state.lastErrorAt = now;
          state.updatedAt = now;
          await db.batch([
            gate(db),
            openReviewStatement(db, def.id, "schema_drift", `Required columns missing: ${lostNeeded.join(", ")}. Added: ${schema.added.join(", ") || "none"}. Collection paused; update the field map in the registry.`, now),
            saveStateStatement(db, state),
          ]);
          report.outcome = "review";
          report.message = state.lastError;
          return report;
        }
        if (schema.added.length || schema.missing.length) {
          await db.batch([
            gate(db),
            openReviewStatement(db, def.id, "schema_drift", `Columns changed but nothing required is missing. Added: ${schema.added.join(", ") || "none"}; missing optional: ${schema.missing.join(", ") || "none"}. New columns are not stored until the field map lists them.`, iso()),
          ]);
        }
        state.schemaHash = schema.hash;
      }

      const results = page.records.map(normalize);
      const ingest = await ingestPage(db, results, { fetchedAt: iso(), resourceVersion: version, parserVersion: def.parserVersion ?? "1", runStartedAt });
      report.seen += ingest.seen;
      report.created += ingest.created;
      report.changed += ingest.changed;
      report.supersededVariants += ingest.supersededVariants;
      report.rejected += ingest.rejected.length;
      state.rowsSeen += ingest.seen;
      state.rowsNew += ingest.created;
      state.rowsChanged += ingest.changed;
      state.rowsRejected += ingest.rejected.length;
      if (page.records.length >= 20 && ingest.rejected.length / page.records.length > 0.05) {
        await db.batch([
          gate(db),
          openReviewStatement(db, def.id, "parse_failures", `${ingest.rejected.length} of ${page.records.length} rows rejected at offset ${offset}; first: ${ingest.rejected[0]?.reason}`, iso()),
        ]);
      }
      if (ingest.touched.length) {
        report.projectsTouched += await refreshProjectsForRecords(db, ingest.touched, clock());
      }

      offset += page.records.length;
      const done = page.records.length < pageSize || offset >= page.total;
      state.checkpoint = done ? null : { version, offset, startedAt: runStartedAt };
      state.lastAttemptAt = iso();
      state.updatedAt = state.lastAttemptAt;
      if (done) break;
      if (clock().getTime() - started > budget) {
        state.status = "partial";
        await db.batch([gate(db), saveStateStatement(db, state)]);
        report.outcome = "partial";
        report.message = `time budget reached at offset ${offset} of ${page.total}; resumes next run`;
        return report;
      }
      await db.batch([gate(db), saveStateStatement(db, state)]);
    }

    const missing = await markMissing(db, def.id, runStartedAt, iso());
    report.missing = missing.length;
    state.rowsMissing = missing.length;
    if (missing.length) report.projectsTouched += await refreshProjectsForRecords(db, missing, clock());
    const now = iso();
    state.status = "ok";
    state.resourceVersion = version;
    state.lastSuccessAt = now;
    state.consecutiveFailures = 0;
    state.lastError = null;
    state.checkpoint = null;
    state.updatedAt = now;
    await db.batch([gate(db), saveStateStatement(db, state)]);
    report.outcome = "complete";
    report.message = `${report.seen} rows in ${report.pages} pages; ${report.created} new, ${report.changed} changed, ${report.missing} missing`;
    return report;
  } catch (error) {
    // HTTP, access and database failures alike: the checkpoint stays, so the next run resumes here.
    return fail(error);
  }
}
