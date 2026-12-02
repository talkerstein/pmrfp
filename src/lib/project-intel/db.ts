/**
 * Which database project intelligence reads and writes.
 *
 * Production: the live application D1 (same binding as every native table).
 * Local development only: PMRFP_INTEL_LOCAL_SQLITE=<file> points at a SQLite
 * file filled by scripts/project-intel/collect-local.mjs, so the pages can be
 * checked against real collected records without touching production. It is
 * refused when NODE_ENV is production.
 */
import type { D1Binding, D1Statement } from "@/lib/d1/contracts";
import { vpsAppDatabase } from "@/lib/d1/http-binding";
import { isVpsLiveCustomerAuth } from "@/lib/d1/staging-config";
import { intelReady } from "./store";

type Value = string | number | null;

let local: D1Binding | null = null;

/** A D1Binding over a node:sqlite file (local development and scripts only). */
export async function openSqliteBinding(file: string): Promise<D1Binding & { close(): void }> {
  const { DatabaseSync } = await import("node:sqlite");
  const sqlite = new DatabaseSync(file);
  sqlite.exec("PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;");
  function prepare(sql: string, params: Value[] = []): D1Statement {
    return {
      bind: (...values) => prepare(sql, values),
      async first<T>() {
        return (sqlite.prepare(sql).get(...params) ?? null) as T | null;
      },
      async all<T>() {
        const results = sqlite.prepare(sql).all(...params) as T[];
        return { success: true, results, meta: {} };
      },
      async run() {
        return { success: true, results: [], meta: { changes: Number(sqlite.prepare(sql).run(...params).changes) } };
      },
    };
  }
  return {
    prepare,
    async batch<T>(statements: D1Statement[]) {
      sqlite.exec("BEGIN");
      try {
        const out = [];
        for (const s of statements) out.push(await s.all<T>());
        sqlite.exec("COMMIT");
        return out;
      } catch (error) {
        sqlite.exec("ROLLBACK");
        throw error;
      }
    },
    close: () => sqlite.close(),
  };
}

export function localIntelFile(): string | null {
  const file = process.env.PMRFP_INTEL_LOCAL_SQLITE;
  return file && process.env.NODE_ENV !== "production" ? file : null;
}

export async function intelDatabase(): Promise<D1Binding | null> {
  const file = localIntelFile();
  if (file) return (local ??= await openSqliteBinding(file));
  return isVpsLiveCustomerAuth() ? vpsAppDatabase() : null;
}

export type IntelAvailability = { ok: true; db: D1Binding } | { ok: false; reason: "not_native" | "tables_missing" | "unavailable" };

/** The database, or why project intelligence cannot run here yet. Never throws. */
export async function intelAvailability(): Promise<IntelAvailability> {
  try {
    const db = await intelDatabase();
    if (!db) return { ok: false, reason: "not_native" };
    return (await intelReady(db)) ? { ok: true, db } : { ok: false, reason: "tables_missing" };
  } catch {
    return { ok: false, reason: "unavailable" };
  }
}
