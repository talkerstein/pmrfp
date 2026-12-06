/**
 * A D1-shaped binding over node:sqlite, for local development and tests.
 * Production uses the real D1 binding (src/lib/d1/http-binding.ts). A batch
 * runs in one transaction, synchronously, so two requests in the same
 * process can never interleave inside it (D1 batches are atomic too).
 */
import type { DatabaseSync } from "node:sqlite";
import type { D1Binding, D1Result, D1Statement } from "@/lib/d1/contracts";

type Param = string | number | null;
const RUN_SYNC = Symbol("runSync");
type LocalStatement = D1Statement & { [RUN_SYNC]: () => D1Result };

export function sqliteBinding(sqlite: DatabaseSync): D1Binding {
  const exec = <T>(sql: string, params: Param[]): D1Result<T> => {
    const stmt = sqlite.prepare(sql);
    if (/^\s*SELECT/i.test(sql)) return { success: true, results: stmt.all(...params) as T[], meta: { changes: 0 } };
    const res = stmt.run(...params);
    return { success: true, results: [] as T[], meta: { changes: Number(res.changes) } };
  };
  const prepare = (sql: string, params: Param[] = []): LocalStatement => ({
    bind: (...values: Param[]) => prepare(sql, values),
    first: async <T>() => (sqlite.prepare(sql).get(...params) ?? null) as T | null,
    all: async <T>() => exec<T>(sql, params),
    run: async () => exec(sql, params),
    [RUN_SYNC]: () => exec(sql, params),
  });
  return {
    prepare,
    async batch<T>(statements: D1Statement[]) {
      sqlite.exec("BEGIN IMMEDIATE");
      try {
        const results = statements.map((s) => (s as LocalStatement)[RUN_SYNC]()) as D1Result<T>[];
        sqlite.exec("COMMIT");
        return results;
      } catch (error) {
        sqlite.exec("ROLLBACK");
        throw error;
      }
    },
  };
}

/** Schema for a fresh local/test database: the D1 draft plus the write-authority row the live app uses. */
export function applyAdsSchema(sqlite: DatabaseSync, draftSql: string) {
  sqlite.exec("PRAGMA foreign_keys = ON");
  sqlite.exec("CREATE TABLE IF NOT EXISTS _customer_app_authority (id INTEGER PRIMARY KEY CHECK (id = 1), mode TEXT NOT NULL)");
  sqlite.exec("INSERT OR IGNORE INTO _customer_app_authority (id, mode) VALUES (1, 'native-v1')");
  sqlite.exec(draftSql);
}
