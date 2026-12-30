import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { expect, it, vi } from "vitest";
import type { D1Binding, D1Statement } from "@/lib/d1/contracts";
import { ADDRESSES_PER_PRESS, countOldAddresses, shortenOldAddresses } from "@/lib/tracking/stored-addresses";

vi.mock("server-only", () => ({}));

/** Stored page addresses, on a copy of the live table layout. Made-up addresses only. */
function binding(sqlite: DatabaseSync, sizes: number[] = []): D1Binding {
  const texts = new WeakMap<D1Statement, unknown>();
  const prepare = (sql: string, params: (string | number | null)[] = []): D1Statement => {
    const all = async <T>() => /^\s*SELECT/i.test(sql)
      ? { success: true, results: sqlite.prepare(sql).all(...params) as T[], meta: {} }
      : { success: true, results: [], meta: { changes: Number(sqlite.prepare(sql).run(...params).changes) } };
    const statement: D1Statement = { bind: (...values) => prepare(sql, values), all, run: () => all(), first: async <T>() => (await all<T>()).results[0] ?? null };
    texts.set(statement, { sql, params });
    return statement;
  };
  return { prepare, async batch<T>(statements: D1Statement[]) {
    sizes.push(JSON.stringify({ batch: statements.map((s) => texts.get(s)) }).length);
    sqlite.exec("BEGIN");
    try {
      const results = [];
      for (const s of statements) results.push(await s.all<T>());
      sqlite.exec("COMMIT");
      return results;
    } catch (error) {
      sqlite.exec("ROLLBACK");
      throw error;
    }
  } };
}

const admin = "1c0493ce-be10-4606-8a87-a46adcd75c23", trade = "a6aca462-a5cf-49c7-8cb8-a037cb0920f1";

function app() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(readFileSync("d1/production-staging-copy-2026-11-05.sql", "utf8"));
  sqlite.exec(readFileSync("deploy/vps/customer-app-authority.sql", "utf8"));
  sqlite.exec("INSERT INTO _customer_app_authority VALUES(1,'native-v1')");
  for (const [user, role] of [[admin, "admin"], [trade, "trade"]]) {
    sqlite.prepare("INSERT INTO _auth_users(id) VALUES(?)").run(user);
    sqlite.prepare("INSERT INTO users_profile(id,email,primary_role) VALUES(?,?,?)").run(user, `${role}@example.test`, role);
  }
  const view = sqlite.prepare("INSERT INTO site_page_views(day,path,country,views) VALUES(?,?,?,?)");
  view.run("2026-12-01", "/shared/aaa", "CA", 2);
  view.run("2026-12-01", "/shared/bbb", "CA", 3);
  view.run("2026-12-01", "/shared/-", "CA", 10);
  view.run("2026-12-01", "/shared/bbb", "US", 1);
  view.run("2026-12-02", "/fr/bid-sheet/s/ccc", "CA", 4);
  view.run("2026-12-01", "/rfps", "CA", 50);
  view.run("2026-12-01", "/review", "CA", 7);
  const landing = sqlite.prepare("INSERT INTO landing_counts(day,channel,landing_path,visits) VALUES(?,?,?,?)");
  landing.run("2026-12-01", "direct", "/on-call/aaa", 1);
  landing.run("2026-12-01", "direct", "/on-call/bbb/done", 1);
  landing.run("2026-12-01", "direct", "/on-call/ccc", 1);
  landing.run("2026-12-01", "email", "/on-call/ccc", 6);
  return sqlite;
}
const views = (db: DatabaseSync) => db.prepare("SELECT day||' '||country||' '||path AS k,views AS n FROM site_page_views ORDER BY 1").all().map((r) => `${r.k} ${r.n}`);
const visits = (db: DatabaseSync) => db.prepare("SELECT channel||' '||landing_path AS k,visits AS n FROM landing_counts ORDER BY 1").all().map((r) => `${r.k} ${r.n}`);

it("counts first and changes nothing, then shortens and keeps every visit", async () => {
  const db = app(), d1 = binding(db);
  const before = views(db);
  expect((await countOldAddresses(admin, d1)).slice(0, 2)).toEqual([
    { name: "Page views", addresses: 3, rows: 4 }, { name: "First pages of a visit", addresses: 3, rows: 4 },
  ]);
  expect(views(db)).toEqual(before);

  expect(await shortenOldAddresses(admin, d1)).toBe(6);
  expect(views(db)).toEqual(["2026-12-01 CA /review 7", "2026-12-01 CA /rfps 50", "2026-12-01 CA /shared/- 15", "2026-12-01 US /shared/- 1", "2026-12-02 CA /fr/bid-sheet/s/- 4"]);
  expect(visits(db)).toEqual(["direct /on-call/- 2", "direct /on-call/-/done 1", "email /on-call/- 6"]);
  expect((await countOldAddresses(admin, d1)).every((p) => p.addresses === 0)).toBe(true);
  expect(await shortenOldAddresses(admin, d1)).toBe(0);
});

it("shortens the first page of a sign-up and an event's page in place", async () => {
  const db = app();
  db.exec("PRAGMA foreign_keys=OFF");
  const add = (table: string, column: string) => {
    const need = db.prepare(`PRAGMA table_info(${table})`).all().filter((c) => c.name === column || (c.notnull && c.dflt_value === null));
    db.prepare(`INSERT INTO ${table}(${need.map((c) => c.name)}) VALUES(${need.map(() => "?")})`)
      .run(...need.map((c) => c.name === column ? "/es/witness/abc/ddd" : /INT|REAL|NUM/i.test(String(c.type)) ? 1 : "x"));
  };
  db.exec("PRAGMA ignore_check_constraints=ON");
  add("signup_attribution", "landing_path");
  add("site_events", "path");
  expect(await shortenOldAddresses(admin, binding(db))).toBe(8);
  expect(db.prepare("SELECT landing_path AS p FROM signup_attribution").get()?.p).toBe("/es/witness/abc/-");
  expect(db.prepare("SELECT path AS p FROM site_events").get()?.p).toBe("/es/witness/abc/-");
});

it("does nothing for someone who isn't an admin", async () => {
  const db = app(), before = views(db);
  expect(await shortenOldAddresses(trade, binding(db))).toBe(0);
  expect((await countOldAddresses(trade, binding(db))).every((p) => p.addresses === 0)).toBe(true);
  expect(views(db)).toEqual(before);
});

it("stays under the size the database accepts, and finishes over several presses", async () => {
  const db = app(), sizes: number[] = [];
  const view = db.prepare("INSERT INTO site_page_views(day,path,country,views) VALUES('2026-11-01',?,'CA',1)");
  const landing = db.prepare("INSERT INTO landing_counts(day,channel,landing_path,visits) VALUES('2026-11-01','direct',?,1)");
  for (let i = 0; i < ADDRESSES_PER_PRESS + 20; i++) {
    view.run(`/shared/${i}/${"x".repeat(100)}`.slice(0, 120));
    landing.run(`/shared/${i}/${"x".repeat(100)}`.slice(0, 120));
  }
  const d1 = binding(db, sizes);
  // The first press does the cap in both full tables, the next ones the rest.
  expect(await shortenOldAddresses(admin, d1)).toBe(2 * ADDRESSES_PER_PRESS);
  for (let press = 0; press < 3; press++) await shortenOldAddresses(admin, d1);
  expect((await countOldAddresses(admin, d1)).every((p) => p.addresses === 0)).toBe(true);
  // Two of the four tables were full here, so twice this must still fit.
  expect(Math.max(...sizes) * 2).toBeLessThan(512 * 1024);
  expect(db.prepare("SELECT sum(views) AS n FROM site_page_views WHERE day='2026-11-01'").get()?.n).toBe(ADDRESSES_PER_PRESS + 20);
});
