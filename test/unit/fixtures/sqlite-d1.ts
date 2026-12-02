import { DatabaseSync } from "node:sqlite";
import type { D1Binding, D1Statement } from "@/lib/d1/contracts";

type Param = string | number | null;

/** An in-memory SQLite database behind the D1 binding shape, for unit tests of D1 SQL. */
export function sqliteD1(schema: string): { sqlite: DatabaseSync; db: D1Binding } {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(schema);
  function prepare(sql: string, params: Param[] = []): D1Statement {
    return {
      bind: (...values: Param[]) => prepare(sql, values),
      async first<T>() { return (sqlite.prepare(sql).get(...params) ?? null) as T | null; },
      async all<T>() {
        const results = sqlite.prepare(sql).all(...params) as T[];
        return { success: true, results, meta: { changes: Number(sqlite.prepare("SELECT changes() AS n").get()?.n) } };
      },
      async run() { return { success: true, results: [], meta: { changes: Number(sqlite.prepare(sql).run(...params).changes) } }; },
    } as D1Statement;
  }
  const db: D1Binding = {
    prepare,
    async batch<T>(statements: D1Statement[]) {
      sqlite.exec("BEGIN");
      try {
        const results = [];
        for (const statement of statements) results.push(await statement.all<T>());
        sqlite.exec("COMMIT");
        return results;
      } catch (error) {
        sqlite.exec("ROLLBACK");
        throw error;
      }
    },
  };
  return { sqlite, db };
}
