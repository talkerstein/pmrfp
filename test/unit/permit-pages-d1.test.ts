import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CITY_LATEST_ROWS, readCityPermitsD1, readPermitCityStatsD1, summarizePermits, type PermitPageRow } from "@/lib/open-data/permit-pages";
import type { D1Binding, D1Statement } from "@/lib/d1/contracts";

// Calgary alone keeps ~25,000 permits: the city page must count them in the
// database, not load every row into one cached page.
let db: DatabaseSync;
function statement(sql: string, values: (string | number | null)[] = []): D1Statement {
  return {
    bind: (...v) => statement(sql, v as (string | number | null)[]),
    first: async <T>() => (db.prepare(sql).get(...values) ?? null) as T | null,
    all: async <T>() => ({ success: true, results: db.prepare(sql).all(...values) as T[], meta: {} }),
    run: async () => ({ success: true, results: [], meta: { changes: Number(db.prepare(sql).run(...values).changes) } }),
  };
}
const binding = () => ({ prepare: statement, batch: async (s: D1Statement[]) => Promise.all(s.map((x) => x.all())) }) as D1Binding;

const rows: (PermitPageRow & { city: string })[] = [
  { city: "Calgary", source: "permits-lead-calgary", issued_on: "2026-12-04", contractor: "Acme Builders Ltd.", contractor_key: "acme builders", value_cad: 300_000, work_type: "New" },
  { city: "Calgary", source: "permits-lead-calgary", issued_on: "2026-06-01", contractor: "ACME BUILDERS LTD", contractor_key: "acme builders", value_cad: 150_000, work_type: "Alteration" },
  { city: "Calgary", source: "permits-lead-calgary", issued_on: "2026-10-10", contractor: "Big Co Inc.", contractor_key: "big co", value_cad: 2_000_000, work_type: "New" },
  { city: "Calgary", source: "permits-lead-calgary", issued_on: "2025-01-15", contractor: "Small Reno Corp", contractor_key: "small reno", value_cad: 120_000, work_type: null },
  ...Array.from({ length: CITY_LATEST_ROWS + 5 }, (_, i) => ({
    city: "Calgary", source: "permits-lead-calgary", issued_on: `2025-0${(i % 9) + 1}-1${i % 10}`, contractor: `Firm ${i % 7} Ltd`, contractor_key: `firm ${i % 7}`, value_cad: 5_000 + i, work_type: "Deck",
  })),
  { city: "Red Deer", source: "permits-lead-red-deer", issued_on: "2026-11-30", contractor: "Other Town Inc.", contractor_key: "other town", value_cad: 9_000_000, work_type: "New" },
];

beforeEach(() => {
  db = new DatabaseSync(":memory:");
  db.exec(`CREATE TABLE _customer_app_authority(id INTEGER PRIMARY KEY, mode TEXT);
    INSERT INTO _customer_app_authority VALUES(1,'native-v1');
    CREATE TABLE permit_leads(id TEXT PRIMARY KEY, source TEXT, source_key TEXT, city TEXT, province TEXT, issued_on TEXT,
      contractor TEXT, contractor_key TEXT, value_cad TEXT, work_type TEXT)`);
  const ins = db.prepare("INSERT INTO permit_leads VALUES(?,?,?,?,?,?,?,?,?,?)");
  rows.forEach((r, i) => ins.run(`id${i}`, r.source, `k${i}`, r.city, "Alberta", r.issued_on, r.contractor, r.contractor_key, String(r.value_cad), r.work_type));
});
afterEach(() => db.close());

describe("city permit page from D1", () => {
  it("matches the row-by-row summary for that city only", async () => {
    const city = rows.filter((r) => r.city === "Calgary");
    const expected = summarizePermits(city);
    const got = await readCityPermitsD1(binding(), "Calgary");
    expect(got.summary.count).toBe(expected.count);
    expect(got.summary.total).toBe(expected.total);
    expect(got.summary.newest).toBe(expected.newest);
    expect(got.summary.oldest).toBe(expected.oldest);
    expect(got.summary.contractorCount).toBe(expected.contractorCount);
    expect(got.summary.contractors).toEqual(expected.contractors);
    expect(got.summary.largest).toMatchObject({ value_cad: 2_000_000, contractor: "Big Co Inc." });
    expect(got.credits).toHaveLength(1);
  });

  it("returns only the newest rows for the table, newest first", async () => {
    const got = await readCityPermitsD1(binding(), "Calgary");
    expect(got.latest).toHaveLength(CITY_LATEST_ROWS);
    expect(got.latest[0]).toMatchObject({ issued_on: "2026-12-04", value_cad: 300_000 });
    expect(got.latest.every((r, i) => i === 0 || got.latest[i - 1].issued_on >= r.issued_on)).toBe(true);
  });

  it("is empty for a city without permits", async () => {
    const got = await readCityPermitsD1(binding(), "Nowhere");
    expect(got.summary).toMatchObject({ count: 0, total: 0, newest: null, oldest: null, contractorCount: 0, contractors: [], largest: null });
    expect(got.latest).toEqual([]);
  });

  it("keeps a city to its own province or state (Vancouver BC is not Vancouver WA)", async () => {
    db.prepare("INSERT INTO permit_leads VALUES(?,?,?,?,?,?,?,?,?,?)")
      .run("wa1", "permits-lead-x", "x1", "Calgary", "Washington", "2026-12-01", "Elsewhere Builders LLC", "elsewhere builders", "777", null);
    const ab = await readCityPermitsD1(binding(), "Calgary", { province: "Alberta" });
    expect(ab.summary.count).toBe(rows.filter((r) => r.city === "Calgary").length);
    const wa = await readCityPermitsD1(binding(), "Calgary", { province: "Washington" });
    expect(wa.summary).toMatchObject({ count: 1, total: 777 });
  });

  it("counts permits issued in the last 30 days", async () => {
    const got = await readCityPermitsD1(binding(), "Calgary", { province: "Alberta", today: "2026-12-07" });
    expect(got.summary.recent).toBe(summarizePermits(rows.filter((r) => r.city === "Calgary"), "2026-12-07").recent);
    expect(got.summary.recent).toBe(1); // 2026-12-04 only
  });

  it("gives every city its count, value, newest and new-in-30-days in one read", async () => {
    const stats = await readPermitCityStatsD1(binding(), "2026-12-07");
    const calgary = stats.find((s) => s.city === "Calgary" && s.province === "Alberta")!;
    expect(calgary).toMatchObject({ count: rows.filter((r) => r.city === "Calgary").length, newest: "2026-12-04", recent: 1 });
    expect(stats.find((s) => s.city === "Red Deer")).toMatchObject({ count: 1, total: 9_000_000, recent: 1 });
  });
});
