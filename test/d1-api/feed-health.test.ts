/**
 * Daily refreshes on the live D1 stack: every import is idempotent, a bad or
 * short download never removes good rows, and each feed leaves one health row
 * (deploy/vps/feed-health.sql). Synthetic data only, on the production schema.
 */
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it } from "vitest";
import type { D1Binding, D1Result, D1Statement } from "../../src/lib/d1/contracts";
import {
  feedHealthParams, feedNote, readFeedHealth, recordFeedHealth, splitWritten, type FeedHealthRow,
} from "../../src/lib/feeds/health";
import { isStale, staleAfterMs } from "../../src/lib/feeds/schedule";
import { pruneHeldBack, writeContractorActivity, writePlannedProcurements } from "../../src/lib/open-data/store";
import type { ContractorActivity } from "../../src/lib/open-data/calgary";
import type { PlannedProcurement } from "../../src/lib/open-data/toronto";
import type { TenderInsert } from "../../src/lib/tenders/canadabuys";
import { syncPublicSources, type Candidate, type Source } from "../../src/lib/tenders/sync";

type Row = Record<string, unknown>;
const open: DatabaseSync[] = [];
afterEach(() => {
  while (open.length) open.pop()!.close();
});

/** A D1 binding over node:sqlite. `failBatch` simulates a D1 outage for matching batches. */
function d1(sqlite: DatabaseSync, failBatch?: (sqls: string[]) => boolean): D1Binding {
  const sqlOf = new WeakMap<D1Statement, string>();
  const exec = <T>(sql: string, params: (string | number | null)[]): D1Result<T> => {
    const results = sqlite.prepare(sql).all(...params) as T[];
    const changes = /^\s*SELECT/i.test(sql) ? 0 : Number(sqlite.prepare("SELECT changes() AS n").get()?.n);
    return { success: true, results, meta: { changes } } as D1Result<T>;
  };
  const prepare = (sql: string, params: (string | number | null)[] = []): D1Statement => {
    const statement: D1Statement = {
      bind: (...values) => prepare(sql, values),
      first: async <T>() => (sqlite.prepare(sql).get(...params) ?? null) as T | null,
      all: async <T>() => exec<T>(sql, params),
      run: async () => exec(sql, params),
    };
    sqlOf.set(statement, sql);
    return statement;
  };
  return {
    prepare,
    async batch<T>(statements: D1Statement[]) {
      if (failBatch?.(statements.map(s => sqlOf.get(s) ?? ""))) throw new Error("simulated D1 outage");
      sqlite.exec("BEGIN");
      try {
        const results: D1Result<T>[] = [];
        for (const statement of statements) results.push(await statement.all<T>());
        sqlite.exec("COMMIT");
        return results;
      } catch (error) {
        sqlite.exec("ROLLBACK");
        throw error;
      }
    },
  };
}

function productionDb({ health = true } = {}) {
  const sqlite = new DatabaseSync(":memory:");
  open.push(sqlite);
  sqlite.exec(readFileSync("d1/production-staging-copy-2026-11-05.sql", "utf8"));
  sqlite.exec(readFileSync("deploy/vps/customer-app-authority.sql", "utf8"));
  if (health) sqlite.exec(readFileSync("deploy/vps/feed-health.sql", "utf8"));
  sqlite.exec(`INSERT INTO _customer_app_authority VALUES(1,'native-v1');
    INSERT INTO regions(id,name,slug) VALUES('can','Canada','canada'),('on','Ontario','ontario'),('yt','Yukon','yukon');
    INSERT INTO trade_categories(id,name,slug) VALUES('hvac','HVAC','hvac'),('roof','Roofing','roofing');`);
  return sqlite;
}

const healthOf = (sqlite: DatabaseSync, feed: string) =>
  sqlite.prepare("SELECT * FROM feed_health WHERE feed=?").get(feed) as unknown as FeedHealthRow;
const count = (sqlite: DatabaseSync, sql: string, ...params: string[]) =>
  Number((sqlite.prepare(sql).get(...params) as Row).n);

/** A Toronto-style ("-tor-") or Yukon-style ("-yk-") public tender. */
function tender(marker: "tor" | "yk", ref: string, deadline = "2026-12-15", title = `Roof replacement ${ref}`): Candidate {
  const insert: TenderInsert = {
    title, slug: `roof-replacement-${marker}-${ref}`, summary: `Summary ${ref}`, scope: `Scope ${ref}`,
    requirements: null, province: marker === "tor" ? "ON" : "YT", deadline,
    submission_instructions: "Bid on the buyer's portal.", contact_name: null, contact_email: null, contact_phone: null,
    contact_visibility: "public_contact", source_type: "public_source",
    source_url: `https://buyer.example.test/${marker}/${ref}`, source_notes: "Synthetic test row",
    status: "published", is_demo: false, published_at: "2026-11-28T12:00:00.000Z",
  };
  return { insert, categories: ["roofing"], regionSlug: marker === "tor" ? "ontario" : "yukon" };
}

function source(key: "toronto" | "yukon", rows: () => Candidate[], minMatchesToArchive = 2): Source {
  return { key, minMatchesToArchive, collect: async () => rows() };
}

const run = (db: D1Binding, sources: Source[], extra: Partial<Parameters<typeof syncPublicSources>[2]> = {}) =>
  syncPublicSources(db, sources, { today: "2026-11-29", dry: false, job: "public-tenders", ...extra });

describe("feed health record", () => {
  it("is a no-op off D1 and when the table is missing, and never fails the import", async () => {
    expect(await recordFeedHealth(null, [{ feed: "x", job: "j", status: "ok" }])).toBe("skipped");
    expect(await recordFeedHealth({ from() {} }, [{ feed: "x", job: "j", status: "ok" }])).toBe("skipped");
    const sqlite = productionDb({ health: false });
    expect(await recordFeedHealth(d1(sqlite), [{ feed: "x", job: "j", status: "ok" }])).toBe("unavailable");
    expect(await recordFeedHealth(d1(sqlite), [])).toBe("skipped");
  });

  it("keeps the last success through failures, counts failures in a row, and separates notes from errors", async () => {
    const sqlite = productionDb();
    const db = d1(sqlite);
    const at = (iso: string) => new Date(iso);
    const feed = { feed: "seao", job: "public-tenders", country: "CA" as const };
    expect(await recordFeedHealth(db, [{ ...feed, status: "ok", seen: 40, added: 3, updated: 2, ms: 1200 }], at("2026-11-27T12:00:00Z"))).toBe("recorded");
    await recordFeedHealth(db, [{ ...feed, status: "error", note: "fetch failed: HTTP 503\n  at x" }], at("2026-11-28T12:00:00Z"));
    await recordFeedHealth(db, [{ ...feed, status: "error", note: "fetch failed: timeout" }], at("2026-11-29T12:00:00Z"));
    let row = healthOf(sqlite, "seao");
    expect(row).toMatchObject({
      last_status: "error", last_success_at: "2026-11-27T12:00:00.000Z", consecutive_failures: 2,
      last_error: "fetch failed: timeout", last_error_at: "2026-11-29T12:00:00.000Z", rows_added: 0,
    });
    await recordFeedHealth(db, [{ ...feed, status: "skipped", note: "off for the day" }], at("2026-11-30T12:00:00Z"));
    expect(healthOf(sqlite, "seao")).toMatchObject({ last_status: "skipped", consecutive_failures: 2, last_note: "off for the day" });
    await recordFeedHealth(db, [{ ...feed, status: "partial", seen: 3, added: 1, note: "3 rows, below the 25 needed" }], at("2026-12-01T12:00:00Z"));
    row = healthOf(sqlite, "seao");
    expect(row).toMatchObject({
      last_status: "partial", last_success_at: "2026-12-01T12:00:00.000Z", consecutive_failures: 0,
      last_note: "3 rows, below the 25 needed", last_error: "fetch failed: timeout", rows_seen: 3, rows_added: 1,
    });
    await recordFeedHealth(db, [{ ...feed, status: "ok", seen: 41 }, { feed: "sam", job: "us-tenders", country: "US", status: "ok" }], at("2026-12-02T12:00:00Z"));
    expect(healthOf(sqlite, "seao")).toMatchObject({ last_status: "ok", last_note: null, consecutive_failures: 0 });
    expect((await readFeedHealth(db)).map(r => [r.country, r.feed])).toEqual([["CA", "seao"], ["US", "sam"]]);
  });

  it("trims notes, splits added from updated, and flags stale feeds by cadence", () => {
    expect(feedNote(new Error("line one\n   line two"))).toBe("line one line two");
    expect(feedNote("x".repeat(900))).toHaveLength(500);
    expect(feedNote("   ")).toBeNull();
    expect(feedHealthParams({ feed: "f", job: "j", status: "ok", seen: -4, added: Number.NaN }, new Date(0)).slice(6, 8)).toEqual([0, 0]);
    expect(splitWritten(10, 100, 104)).toEqual({ added: 4, updated: 6 });
    expect(splitWritten(10, 100, 100, 3)).toEqual({ added: 3, updated: 7 });
    expect(splitWritten(10, null, 104)).toEqual({ added: 0, updated: 10 });
    const now = new Date("2026-11-29T12:00:00Z");
    expect(staleAfterMs("public-tenders")).toBe(36 * 3_600_000);
    expect(isStale({ job: "public-tenders", last_status: "ok", last_success_at: "2026-11-28T12:00:00Z" }, now)).toBe(false);
    expect(isStale({ job: "public-tenders", last_status: "error", last_success_at: "2026-11-27T12:00:00Z" }, now)).toBe(true);
    expect(isStale({ job: "award-history/weekly", last_status: "ok", last_success_at: "2026-11-23T12:00:00Z" }, now)).toBe(false);
    expect(isStale({ job: "award-history/monthly", last_status: "error", last_success_at: null }, now)).toBe(true);
    expect(isStale({ job: "public-tenders", last_status: "skipped", last_success_at: null }, now)).toBe(false);
  });
});

describe("tender refresh on D1", () => {
  it("is idempotent, archives only what left a trusted feed, and never archives on a short or failed download", async () => {
    const sqlite = productionDb();
    const db = d1(sqlite);
    let rows = [tender("tor", "a"), tender("tor", "b"), tender("tor", "c")];
    const toronto = source("toronto", () => rows);
    const published = () => count(sqlite, "SELECT count(*) AS n FROM rfp_posts WHERE status='published'");

    const first = await run(db, [toronto]);
    expect(first).toMatchObject({ status: 200, body: { inserted: 3, refreshed: 0, archived: 0, health: "recorded" } });
    expect(count(sqlite, "SELECT count(*) AS n FROM rfp_categories")).toBe(3);
    expect(healthOf(sqlite, "toronto")).toMatchObject({ job: "public-tenders", country: "CA", last_status: "ok", rows_seen: 3, rows_added: 3 });

    // Same feed again: nothing written, nothing duplicated.
    expect(await run(db, [toronto])).toMatchObject({ status: 200, body: { inserted: 0, refreshed: 0, archived: 0, logged: 0 } });
    expect(count(sqlite, "SELECT count(*) AS n FROM rfp_posts")).toBe(3);
    expect(healthOf(sqlite, "toronto")).toMatchObject({ rows_added: 0, rows_updated: 0, rows_removed: 0 });

    // An amended closing date and a tender that left the feed.
    rows = [tender("tor", "a", "2027-01-10"), tender("tor", "b")];
    expect(await run(db, [toronto])).toMatchObject({ status: 200, body: { inserted: 0, refreshed: 1, archived: 1 } });
    expect(sqlite.prepare("SELECT deadline FROM rfp_posts WHERE slug LIKE '%-tor-a'").get()).toMatchObject({ deadline: "2027-01-10" });
    expect(sqlite.prepare("SELECT status FROM rfp_posts WHERE slug LIKE '%-tor-c'").get()).toMatchObject({ status: "archived" });
    expect(count(sqlite, "SELECT count(*) AS n FROM rfp_changes")).toBe(2);
    expect(healthOf(sqlite, "toronto")).toMatchObject({ last_status: "ok", rows_updated: 1, rows_removed: 1 });

    // A short download (1 row, below the 2 needed): keep everything, report partial.
    rows = [tender("tor", "a", "2027-01-10")];
    expect(await run(db, [toronto])).toMatchObject({ status: 200, body: { archived: 0 } });
    expect(published()).toBe(2);
    const partial = healthOf(sqlite, "toronto");
    expect(partial).toMatchObject({ last_status: "partial", rows_seen: 1 });
    expect(partial.last_note).toContain("below the 2 needed");

    // A failed download: nothing touched, the last success is kept.
    const failing: Source = { ...toronto, collect: async () => { throw new Error("HTTP 503 from buyer"); } };
    expect(await run(db, [failing])).toMatchObject({ status: 502, body: { error: "all sources failed" } });
    expect(published()).toBe(2);
    expect(healthOf(sqlite, "toronto")).toMatchObject({
      last_status: "error", consecutive_failures: 1, last_success_at: partial.last_success_at,
      last_error: "fetch failed: HTTP 503 from buyer",
    });

    // Dry runs never record health.
    rows = [tender("tor", "a"), tender("tor", "b"), tender("tor", "d")];
    expect(await run(db, [toronto], { dry: true })).toMatchObject({ status: 200, body: { dry: true, wouldInsert: 1 } });
    expect(healthOf(sqlite, "toronto").last_status).toBe("error");
  });

  it("reports catalogue lag and keeps missing listings even when the match count is high enough", async () => {
    const sqlite = productionDb();
    const db = d1(sqlite);
    const seed = source("toronto", () => [tender("tor", "a"), tender("tor", "b")], 1);
    await run(db, [seed]);

    const lagging: Source = {
      ...seed,
      collect: async () => Object.assign(
        [tender("tor", "a"), tender("tor", "c")],
        { archiveHold: "Catalogue is behind" },
      ),
    };
    expect(await run(db, [lagging])).toMatchObject({ status: 200, body: { inserted: 1, archived: 0 } });
    expect(count(sqlite, "SELECT count(*) AS n FROM rfp_posts WHERE status='published'")).toBe(3);
    expect(healthOf(sqlite, "toronto")).toMatchObject({
      last_status: "partial", last_note: "Catalogue is behind", rows_seen: 2, rows_removed: 0,
    });
  });

  it("reports a run that marks most open calls ended early as partial, and a single one as an ordinary removal", async () => {
    const sqlite = productionDb();
    const db = d1(sqlite);
    const calls = Array.from({ length: 12 }, (_, i) => tender("tor", `c${i}`));
    const ended = (n: number): Source => ({
      ...source("toronto", () => calls),
      archiveMissingBefore: today => today,
      collect: async () => Object.assign(
        // Past contracts keep the match count up, as they do in the Quebec files.
        [...calls.slice(n), tender("tor", "w1", "2026-11-20"), tender("tor", "w2", "2026-11-20")],
        { endedUrls: calls.slice(0, n).map(call => call.insert.source_url) },
      ),
    });
    const open = () => count(sqlite, "SELECT count(*) AS n FROM rfp_posts WHERE status='published' AND slug LIKE '%-tor-c%'");
    await run(db, [ended(0)]);
    expect(open()).toBe(12);

    expect(await run(db, [ended(12)])).toMatchObject({ status: 200, body: { archived: 0 } });
    expect(open()).toBe(12);
    expect(healthOf(sqlite, "toronto")).toMatchObject({
      last_status: "partial", last_note: "12 calls marked ended before closing: held for review", rows_removed: 0,
    });

    expect(await run(db, [ended(1)])).toMatchObject({ status: 200, body: { archived: 1 } });
    expect(open()).toBe(11);
    expect(healthOf(sqlite, "toronto")).toMatchObject({ last_status: "ok", last_note: null, rows_removed: 1 });
  });

  it("leaves a failed source's rows alone while the others refresh, and reports switched-off feeds", async () => {
    const sqlite = productionDb();
    const db = d1(sqlite);
    const toronto = source("toronto", () => [tender("tor", "a"), tender("tor", "b")], 1);
    let yukonDown = false;
    const yukon: Source = {
      ...source("yukon", () => [tender("yk", "1"), tender("yk", "2")], 1),
      collect: async () => {
        if (yukonDown) throw new Error("connect ETIMEDOUT");
        return [tender("yk", "1"), tender("yk", "2")];
      },
    };
    expect(await run(db, [toronto, yukon])).toMatchObject({ status: 200, body: { inserted: 4 } });
    yukonDown = true;
    const off = [{ feed: "canadabuys", note: "off: robots.txt disallows bots" }];
    expect(await run(db, [toronto, yukon], { off })).toMatchObject({ status: 200, body: { failed: ["yukon"], archived: 0 } });
    expect(count(sqlite, "SELECT count(*) AS n FROM rfp_posts WHERE status='published' AND slug LIKE '%-yk-%'")).toBe(2);
    expect(healthOf(sqlite, "yukon")).toMatchObject({ last_status: "error", rows_added: 0 });
    expect(healthOf(sqlite, "toronto")).toMatchObject({ last_status: "ok", consecutive_failures: 0 });
    expect(healthOf(sqlite, "canadabuys")).toMatchObject({ last_status: "skipped", last_note: "off: robots.txt disallows bots", last_success_at: null });
  });

  it("keeps committed batches when D1 fails mid-run, reports 503 with what was written, and resumes cleanly", async () => {
    const sqlite = productionDb();
    let writes = 0;
    const flaky = d1(sqlite, sqls => sqls.some(sql => sql.includes("INSERT INTO rfp_posts")) && ++writes === 2);
    const rows = Array.from({ length: 10 }, (_, i) => tender("tor", `n${i}`));
    const toronto = source("toronto", () => rows);

    const broken = await run(flaky, [toronto]);
    expect(broken).toMatchObject({ status: 503, body: { error: "write failed", inserted: 8 } });
    expect(count(sqlite, "SELECT count(*) AS n FROM rfp_posts")).toBe(8);
    expect(count(sqlite, "SELECT count(*) AS n FROM rfp_categories")).toBe(8);
    const failed = healthOf(sqlite, "toronto");
    expect(failed).toMatchObject({ last_status: "error", rows_added: 8, consecutive_failures: 1, last_success_at: null });
    expect(failed.last_error).toContain("simulated D1 outage");

    const resumed = await run(d1(sqlite), [toronto]);
    expect(resumed).toMatchObject({ status: 200, body: { inserted: 2, refreshed: 0, archived: 0 } });
    expect(count(sqlite, "SELECT count(*) AS n FROM rfp_posts")).toBe(10);
    expect(healthOf(sqlite, "toronto")).toMatchObject({ last_status: "ok", consecutive_failures: 0, rows_added: 2 });
  });
});

describe("replace-style open-data feeds on D1", () => {
  const contractor = (key: string, asOf: string, rank = 1): ContractorActivity => ({
    source: "calgary", city: "Calgary", province: "AB", trade_slug: "electrical", rank, contractor: `Contractor ${key}`,
    contractor_key: key, permits: 5, declared_value_cad: null, window_start: "2025-11-01", window_end: "2026-10-31", as_of: asOf,
  });
  const planned = (key: string, asOf: string): PlannedProcurement => ({
    source: "toronto-pipeline", source_key: key, buyer_key: "toronto", buyer_name: "City of Toronto", city: "Toronto",
    province: "ON", title: `Planned ${key}`, type_of_work: null, scope: null, division: null, sourcing_year: 2027,
    award_year: null, sourcing_type: null, estimated_range: null, term_months: null, licence: "OGL-Toronto", as_of: asOf,
  });

  it("holds back a prune when a refresh would delete more than it keeps", async () => {
    expect(pruneHeldBack(2, 6)).toBe(true);
    expect(pruneHeldBack(6, 2)).toBe(false);
    expect(pruneHeldBack(0, 0)).toBe(false);
    const sqlite = productionDb();
    const db = d1(sqlite);
    const old = "2026-10-01";
    const today = "2026-11-29";
    await writeContractorActivity(db, ["k1", "k2", "k3", "k4", "k5", "k6"].map((k, i) => contractor(k, old, i + 1)), old);

    const short = await writeContractorActivity(db, [contractor("n1", today), contractor("n2", today, 2)], today);
    expect(short).toMatchObject({ written: 2, pruned: 0 });
    expect(short.pruneSkipped).toContain("electrical: 2 rows now vs 8 held");
    expect(count(sqlite, "SELECT count(*) AS n FROM contractor_activity")).toBe(8);

    const full = await writeContractorActivity(db, ["k1", "k2", "k3", "k4", "n1", "n2"].map((k, i) => contractor(k, today, i + 1)), today);
    expect(full).toEqual({ written: 6, pruned: 2 });
    expect(count(sqlite, "SELECT count(*) AS n FROM contractor_activity")).toBe(6);

    await writePlannedProcurements(db, Array.from({ length: 10 }, (_, i) => planned(`p${i}`, old)), old);
    const shortPipeline = await writePlannedProcurements(db, [planned("x1", today), planned("x2", today), planned("x3", today)], today);
    expect(shortPipeline).toMatchObject({ written: 3, pruned: 0 });
    expect(shortPipeline.pruneSkipped).toContain("toronto-pipeline: 3 rows now vs 13 held");
    expect(count(sqlite, "SELECT count(*) AS n FROM planned_procurements")).toBe(13);
    const fullPipeline = await writePlannedProcurements(db, Array.from({ length: 8 }, (_, i) => planned(`p${i}`, today)), today);
    expect(fullPipeline).toEqual({ written: 8, pruned: 2 });
    expect(count(sqlite, "SELECT count(*) AS n FROM planned_procurements")).toBe(11);
  });
});

describe("VPS timer generator", () => {
  it("logs restricted delivery and feed summaries and fails the service when an HTTP 200 hides a source failure", () => {
    const dir = mkdtempSync(join(tmpdir(), "pmrfp-cron-report-"));
    try {
      const out = join(dir, "units");
      const env = { ...process.env, PMRFP_CRON_CONTAINER: "pmrfp-live-1", PMRFP_CRON_PORT: "4323", CRON_SECRET: "fixture" };
      const dry = spawnSync(process.execPath, ["deploy/vps/render-cron-units.mjs", out, "/api/cron/rfp-alerts"], { env, encoding: "utf8" });
      expect(dry.status).toBe(0);
      const service = readFileSync(join(out, "pmrfp-cron-rfp-alerts.service"), "utf8");
      expect(service).toContain("Restart=on-failure");
      const line = service.split("\n").find(line => line.startsWith("ExecStart=")) ?? "";
      const runner = JSON.parse(line.slice(line.indexOf("node -e ") + "node -e ".length, -"/api/cron/rfp-alerts".length).trim());
      const invoke = (status: number, body: object) => spawnSync(process.execPath, [
        "-e", `
          const { EventEmitter } = require("node:events");
          const { Readable } = require("node:stream");
          require("node:http").get = (_url, _options, callback) => {
            const response = Readable.from([JSON.stringify(${JSON.stringify(body)})]);
            response.headers = { "content-type": "application/json" };
            response.statusCode = ${status};
            queueMicrotask(() => callback(response));
            return new EventEmitter();
          };
          ${runner}`,
        "/api/cron/rfp-alerts",
      ], { env, encoding: "utf8" });
      const partial = invoke(200, { failed: ["ns-awards", "private@example.test"], inserted: 4 });
      expect(partial.status).toBe(1);
      expect(partial.stdout).toContain('"failedSources":["ns-awards"]');
      expect(partial.stdout).not.toContain("private@example.test");
      const deliveryFailure = invoke(503, { sent: 2, failedDeliveries: 1, releasedReceipts: 1 });
      expect(deliveryFailure.status).toBe(1);
      expect(deliveryFailure.stdout).toContain('"failedDeliveries":1');
      expect(invoke(200, { sent: 2, failedDeliveries: 0 }).status).toBe(0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("refuses to render without the live container and port, and renders only the routes asked for", () => {
    const script = "deploy/vps/render-cron-units.mjs";
    const env = { ...process.env, PMRFP_CRON_CONTAINER: "", PMRFP_CRON_PORT: "" };
    const dir = mkdtempSync(join(tmpdir(), "pmrfp-cron-"));
    try {
      const refused = spawnSync(process.execPath, [script, join(dir, "none")], { env, encoding: "utf8" });
      expect(refused.status).not.toBe(0);
      expect(refused.stderr).toContain("PMRFP_CRON_CONTAINER");
      const out = join(dir, "units");
      const ok = spawnSync(process.execPath, [script, out, "/api/cron/public-tenders", "/api/cron/award-history/weekly", "/api/cron/ads-maintenance"], {
        env: { ...env, PMRFP_CRON_CONTAINER: "pmrfp-live-app-1", PMRFP_CRON_PORT: "4323" }, encoding: "utf8",
      });
      expect(ok.status).toBe(0);
      expect(ok.stdout).toContain("Generated 3 VPS schedules");
      expect(readdirSync(out).sort()).toEqual([
        "pmrfp-cron-ads-maintenance.service", "pmrfp-cron-ads-maintenance.timer",
        "pmrfp-cron-award-history-weekly.service", "pmrfp-cron-award-history-weekly.timer",
        "pmrfp-cron-public-tenders.service", "pmrfp-cron-public-tenders.timer",
      ]);
      expect(readFileSync(join(out, "pmrfp-cron-ads-maintenance.timer"), "utf8")).toContain("OnCalendar=*-*-* *:00,15,30,45:00 UTC");
      const service = readFileSync(join(out, "pmrfp-cron-public-tenders.service"), "utf8");
      expect(service).toContain("ExecStart=/usr/local/sbin/pmrfp-run-import-cron pmrfp-live-app-1");
      expect(service).toContain("TimeoutStartSec=1320");
      expect(service).toContain("http://127.0.0.1:4323");
      expect(readFileSync(join(out, "pmrfp-cron-ads-maintenance.service"), "utf8"))
        .toContain("ExecStart=/usr/bin/docker exec pmrfp-live-app-1 node -e");
      expect(readFileSync(join(out, "pmrfp-cron-public-tenders.timer"), "utf8")).toContain("OnCalendar=*-*-* 12:00:00 UTC");
      expect(readFileSync(join(out, "pmrfp-cron-award-history-weekly.timer"), "utf8")).toContain("OnCalendar=Mon *-*-* 10:05:00 UTC");
      const permits = join(dir, "permits");
      expect(spawnSync(process.execPath, [script, permits, "/api/cron/open-data/weekly"], {
        env: { ...env, PMRFP_CRON_CONTAINER: "pmrfp-live-app-1", PMRFP_CRON_PORT: "4323" }, encoding: "utf8",
      }).status).toBe(0);
      const permitService = readFileSync(join(permits, "pmrfp-cron-open-data-weekly.service"), "utf8");
      expect(permitService).toContain("AbortSignal.timeout(1800000)");
      expect(permitService).toContain("TimeoutStartSec=1860");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
