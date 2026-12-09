import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import type { D1Binding, D1Statement } from "@/lib/d1/contracts";

export const SOL_ID = "f676f46c-de76-4e94-bba7-0a3951aa0603";
export const AW_ID = "e211f003-5909-4bea-bd96-d75899d8e612";

type Row = Record<string, unknown>;
export interface Dataset {
  fields: { id: string }[];
  records: Row[];
}

export function loadFixture(name: "toronto-solicitations" | "toronto-awards"): Dataset {
  return JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), "utf8")) as Dataset;
}

/** An in-memory SQLite database behind the same D1 interface the app uses, with the draft migration applied. */
export function sqliteD1(opts: { schema?: boolean; authority?: boolean } = {}) {
  const sqlite = new DatabaseSync(":memory:");
  function prepare(sql: string, params: (string | number | null)[] = []): D1Statement {
    return {
      bind: (...values) => prepare(sql, values),
      async first<T>() {
        return (sqlite.prepare(sql).get(...params) ?? null) as T | null;
      },
      async all<T>() {
        const results = sqlite.prepare(sql).all(...params) as T[];
        return { success: true, results, meta: { changes: Number((sqlite.prepare("SELECT changes() AS n").get() as { n: number }).n) } };
      },
      async run() {
        return { success: true, results: [], meta: { changes: Number(sqlite.prepare(sql).run(...params).changes) } };
      },
    };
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
  sqlite.exec(`
    CREATE TABLE _customer_app_authority(id INTEGER PRIMARY KEY, mode TEXT);
    CREATE TABLE users_profile(id TEXT PRIMARY KEY, email TEXT, primary_role TEXT, status TEXT, full_name TEXT);
    CREATE TABLE organizations(id TEXT PRIMARY KEY, name TEXT, slug TEXT, organization_type TEXT, city TEXT, province TEXT, country TEXT,
      insurance_status TEXT, wsib_status TEXT, employee_count_range TEXT, years_in_business INTEGER, status TEXT);
    CREATE TABLE organization_members(organization_id TEXT, user_id TEXT, role TEXT);
    CREATE TABLE trade_categories(id TEXT PRIMARY KEY, name TEXT, slug TEXT UNIQUE);
    CREATE TABLE organization_categories(id TEXT PRIMARY KEY, organization_id TEXT, category_id TEXT);
    CREATE TABLE organization_regions(organization_id TEXT, region_id TEXT);
    CREATE TABLE subscriptions(organization_id TEXT, status TEXT, tier TEXT);
    CREATE TABLE trade_trials(organization_id TEXT PRIMARY KEY, started_at TEXT, ends_at TEXT, source TEXT);
    CREATE TABLE notifications(id TEXT PRIMARY KEY, user_id TEXT NOT NULL, type TEXT, title TEXT, message TEXT, link_url TEXT, read_at TEXT,
      created_at TEXT NOT NULL);
  `);
  if (opts.authority !== false) sqlite.exec("INSERT INTO _customer_app_authority VALUES (1,'native-v1')");
  if (opts.schema !== false) {
    sqlite.exec(readFileSync(new URL("../../deploy/vps/project-intelligence.sql", import.meta.url), "utf8"));
  }
  return { sqlite, db };
}

export interface FakeCkan {
  fetch: (url: string, init?: RequestInit) => Promise<Response>;
  calls: string[];
  /** Replace a resource's rows and bump its version. */
  publish(resourceId: string, data: Dataset, version: string): void;
  fail: { status?: number; html?: string; times?: number } | null;
}

export function fakeCkan(initial: Record<string, { data: Dataset; version: string }>): FakeCkan {
  const state = new Map(Object.entries(initial));
  const calls: string[] = [];
  const fake: FakeCkan = {
    calls,
    fail: null,
    publish(resourceId, data, version) {
      state.set(resourceId, { data, version });
    },
    async fetch(url: string) {
      calls.push(url);
      if (fake.fail && (fake.fail.times ?? 1) > 0) {
        fake.fail.times = (fake.fail.times ?? 1) - 1;
        if (fake.fail.html) return new Response(fake.fail.html, { status: 200, headers: { "content-type": "text/html" } });
        return new Response("{}", { status: fake.fail.status ?? 500 });
      }
      const u = new URL(url);
      const id = u.searchParams.get("id") ?? u.searchParams.get("resource_id") ?? "";
      const entry = state.get(id);
      if (!entry) return new Response(JSON.stringify({ success: false }), { status: 404 });
      if (u.pathname.endsWith("/resource_show")) {
        return Response.json({ success: true, result: { id, last_modified: entry.version, datastore_active: true } });
      }
      const limit = Number(u.searchParams.get("limit") ?? 100);
      const offset = Number(u.searchParams.get("offset") ?? 0);
      const records = [...entry.data.records].sort((a, b) => Number(a._id) - Number(b._id)).slice(offset, offset + limit);
      return Response.json({ success: true, result: { fields: entry.data.fields, records, total: entry.data.records.length } });
    },
  };
  return fake;
}

/** A company with trades, as the app stores it. */
export function seedOrg(sqlite: DatabaseSync, id: string, opts: { name: string; trades?: string[]; insured?: string | null }) {
  sqlite.prepare("INSERT INTO organizations (id, name, organization_type, city, province, insurance_status) VALUES (?,?,?,?,?,?)")
    .run(id, opts.name, "trade", "Toronto", "ON", opts.insured ?? null);
  for (const slug of opts.trades ?? []) {
    sqlite.prepare("INSERT OR IGNORE INTO trade_categories (id, name, slug) VALUES (?,?,?)").run(`tc-${slug}`, slug, slug);
    sqlite.prepare("INSERT INTO organization_categories (id, organization_id, category_id) VALUES (?,?,?)").run(`${id}-${slug}`, id, `tc-${slug}`);
  }
}

export const noSleep = async () => {};

/** A clock that moves forward one second per call. */
export function steppingClock(startIso: string) {
  let t = Date.parse(startIso);
  return () => new Date((t += 1000));
}
