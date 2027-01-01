import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The list of company profiles kept out of search decides which place pages
 * search engines may list, so one failed read must not empty it, and the
 * pages that need it must not each read it again. Synthetic data only.
 */

const all = vi.fn();
const prepare = vi.fn((sql: string) => ({ sql, all }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/d1/http-binding", () => ({ vpsAppDatabase: () => ({ prepare }) }));

import { forgetNoindexSlugs, getNoindexSlugs } from "@/lib/links/data";

const rows = (...slugs: string[]) => ({ success: true, results: slugs.map((slug) => ({ slug })) });
const at = (time: string) => vi.setSystemTime(new Date(`2026-12-31T${time}Z`));

const logged = vi.fn();

beforeEach(() => {
  vi.stubEnv("PMRFP_VPS_LIVE_AUTH", "enabled");
  vi.useFakeTimers({ now: new Date("2026-12-31T20:00:00Z"), toFake: ["Date"] });
  logged.mockClear();
  vi.spyOn(console, "error").mockImplementation(logged);
  forgetNoindexSlugs();
  prepare.mockClear();
  all.mockReset().mockResolvedValue(rows("thin-one", "thin-two"));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("getNoindexSlugs", () => {
  it("shares one read between every caller for ten minutes", async () => {
    const [a, b] = await Promise.all([getNoindexSlugs(), getNoindexSlugs()]);
    expect([...a]).toEqual(["thin-one", "thin-two"]);
    expect([...b]).toEqual([...a]);
    at("20:09:59");
    await getNoindexSlugs();
    expect(all).toHaveBeenCalledTimes(1);

    all.mockResolvedValue(rows("thin-two"));
    at("20:10:01");
    expect([...await getNoindexSlugs()]).toEqual(["thin-two"]);
    expect(all).toHaveBeenCalledTimes(2);
  });

  it("keeps the last good list when a read fails, logs it once, and tries again a minute later", async () => {
    await getNoindexSlugs();
    all.mockRejectedValue(new Error("down"));
    at("20:11:00");
    expect([...await getNoindexSlugs()]).toEqual(["thin-one", "thin-two"]);
    expect([...await getNoindexSlugs()]).toEqual(["thin-one", "thin-two"]);
    expect(all).toHaveBeenCalledTimes(2);
    expect(logged).toHaveBeenCalledTimes(1);

    all.mockResolvedValue(rows("thin-three"));
    at("20:12:01");
    expect([...await getNoindexSlugs()]).toEqual(["thin-three"]);
  });

  it("is empty when it has never been read, and never throws", async () => {
    all.mockRejectedValue(new Error("down"));
    expect((await getNoindexSlugs()).size).toBe(0);
    expect(logged).toHaveBeenCalledTimes(1);
  });

  it("finds the right profiles through the index made for them", async () => {
    await getNoindexSlugs();
    const sql = prepare.mock.calls[0][0];
    const db = new DatabaseSync(":memory:");
    db.exec(`CREATE TABLE organizations (id TEXT PRIMARY KEY, slug TEXT, profile_indexable INTEGER NOT NULL DEFAULT 1);
      CREATE INDEX organizations_not_indexable_idx ON organizations (slug) WHERE (NOT profile_indexable);
      CREATE TABLE _customer_app_authority (id INTEGER PRIMARY KEY, mode TEXT);
      INSERT INTO _customer_app_authority VALUES (1, 'native-v1');
      INSERT INTO organizations VALUES ('1', 'thin', 0), ('2', 'solid', 1);`);
    expect(db.prepare(sql).all().map((r) => r.slug)).toEqual(["thin"]);
    const plan = db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all().map((r) => String(r.detail)).join(" | ");
    expect(plan).toContain("organizations_not_indexable_idx");
    db.close();
  });
});
