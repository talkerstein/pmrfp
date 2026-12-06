import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { D1Binding, D1Statement } from "@/lib/d1/contracts";

// Every command center query, run against the production D1 schema copy.
const state = vi.hoisted(() => ({ db: null as D1Binding | null }));

vi.mock("next/cache", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/cache")>()),
  unstable_cache: <T>(fn: T) => fn,
}));
vi.mock("@/lib/d1/http-binding", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/d1/http-binding")>()),
  vpsAppDatabase: () => {
    if (!state.db) throw new Error("no database");
    return state.db;
  },
}));
vi.mock("@/lib/data/trade-city", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/data/trade-city")>()),
  listAllRfpsCached: async () => [],
}));

import { loadCommandCenter } from "@/lib/admin/command-center/load";

function binding(sqlite: DatabaseSync): D1Binding {
  const prepare = (sql: string, params: (string | number | null)[] = []): D1Statement => ({
    bind: (...values) => prepare(sql, values),
    first: async <T>() => (sqlite.prepare(sql).get(...params) ?? null) as T | null,
    all: async <T>() => ({ success: true, results: sqlite.prepare(sql).all(...params) as T[], meta: {} }),
    run: async () => ({ success: true, results: [], meta: { changes: Number(sqlite.prepare(sql).run(...params).changes) } }),
  });
  return {
    prepare,
    async batch<T>(statements: D1Statement[]) {
      const results = [];
      for (const statement of statements) results.push(await statement.all<T>());
      return results;
    },
  };
}

/** Wednesday Dec 9, 2026, 10:00 AM in Toronto. */
const NOW = new Date("2026-12-09T15:00:00Z");

function database(): DatabaseSync {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(readFileSync("d1/production-staging-copy-2026-11-05.sql", "utf8"));
  sqlite.exec(readFileSync("deploy/vps/feed-health.sql", "utf8"));
  sqlite.exec("PRAGMA foreign_keys=OFF");
  sqlite.exec(`
    INSERT INTO users_profile(id,email,primary_role,onboarding_completed,created_at) VALUES
      ('u1','owner@acme.ca','trade',1,'2026-12-08T14:00:00.000Z'),
      ('u2','buyer@acme.com','property_manager',0,'2026-12-01 16:00:00'),
      ('u3','qa@pmrfp.com','trade',1,'2026-12-08T15:00:00.000Z'),
      ('u4','someone@acme.net','trade',0,'2026-12-03T10:00:00.000Z'),
      ('staff','boss@acme.ca','admin',1,'2026-12-08T16:00:00.000Z');
    INSERT INTO organizations(id,name,slug,province,country,profile_status,is_demo,created_at) VALUES
      ('o1','Acme','acme','ON','Canada','approved',0,'2026-12-08T15:00:00.000Z'),
      ('o2','Waiting','waiting','QC','Canada','pending_review',0,'2026-12-01T12:00:00.000Z'),
      ('o3','Gift','gift','ON','Canada','approved',0,'2026-11-01T12:00:00.000Z'),
      ('o4','Test','test-co','ON','Canada','approved',0,'2026-12-08T15:00:00.000Z'),
      ('o5','Demo','demo-co','ON','Canada','approved',1,'2026-11-01T12:00:00.000Z'),
      ('o6','Unpaid','unpaid-co','TX','USA','draft',0,'2026-12-08T12:00:00.000Z'),
      ('o7','Gone','gone-co','ON','Canada','approved',0,'2026-12-03T12:00:00.000Z');
    INSERT INTO organization_members(id,organization_id,user_id,created_at) VALUES
      ('m1','o1','u1','2026-12-08T15:00:00.000Z'),
      ('m3','o4','u3','2026-12-08T15:30:00.000Z'),
      ('m6','o6','u2','2026-12-08T12:00:00.000Z');
    INSERT INTO subscriptions(id,organization_id,user_id,status,amount,currency,tier,stripe_subscription_id,created_at) VALUES
      ('s1','o1','u1','active','29','CAD','pro','sub_1','2026-12-08T15:10:00.000Z'),
      ('s2','o3',NULL,'comped','0','CAD','pro',NULL,'2026-11-01T12:00:00.000Z'),
      ('s3','o4','u3','active','249','CAD','pro','sub_3','2026-12-08T15:40:00.000Z'),
      ('s4','o5',NULL,'active','249','CAD','pro','sub_4','2026-11-01T12:00:00.000Z'),
      ('s6','o6','u2','inactive','29','CAD','pro','sub_6','2026-12-08T12:05:00.000Z'),
      ('s7','o7','u4','canceled','249','CAD','pro','sub_7','2026-12-03T12:00:00.000Z');
    INSERT INTO signup_attribution(user_id,country) VALUES ('u2','US');
    INSERT INTO saved_rfps(id,user_id,rfp_id,created_at) VALUES
      ('sv1','u1','r1','2026-12-08T17:00:00.000Z'),
      ('sv2','u1','r2','2026-12-09T09:00:00.000Z');
    INSERT INTO site_events(id,event,user_id,anon_hash,role,created_at) VALUES
      (1,'pricing_viewed','u1',NULL,'trade','2026-12-08T16:00:00.000Z'),
      (2,'checkout_started','u1',NULL,'trade','2026-12-08T16:05:00.000Z'),
      (3,'checkout_started','u1',NULL,'trade','2026-12-08T16:06:00.000Z'),
      (4,'checkout_started',NULL,'anon1',NULL,'2026-12-01T18:00:00.000Z'),
      (5,'checkout_started','staff',NULL,'admin','2026-12-08T18:00:00.000Z');
    INSERT INTO site_visitors(day,visitor_hash,country) VALUES
      ('2026-12-08','v1','CA'),('2026-12-08','v2','CA'),('2026-11-20','v3','CA'),('2026-12-09','v4','US'),
      ('2026-12-01','v5','GB'),('2026-11-01','v6','CA');
    INSERT INTO digest_subscribers(id,email,country,province,send_bucket,source,created_at,last_sent_at) VALUES
      ('d1','a@acme.ca','CA','ON',0,'bid-alert-supplier','2026-12-08T12:00:00.000Z',NULL),
      ('d2','b@acme.ca','CA','ON',0,'bid-alert-trade','2026-12-08T12:00:00.000Z',NULL),
      ('d3','c@acme.ca','CA','QC',0,'site','2026-12-01T17:00:00.000Z','2026-12-08T14:05:00.000Z'),
      ('d4','d@acme.com','US','TX',0,'site','2026-12-08T12:00:00.000Z',NULL),
      ('d5','owner@acme.ca','CA','ON',0,'onboarding','2026-12-08T14:30:00.000Z',NULL);
    INSERT INTO lifecycle_sends(id,user_id,step,status,sent_at) VALUES
      ('l1','u1','welcome','sent','2026-12-09T12:00:00.000Z'),
      ('l2','u4','rescue_2h','failed','2026-12-09T13:00:00.000Z');
    INSERT INTO lead_alert_log(user_id,lead_key,sent_at) VALUES ('u1','pmjob:r9','2026-12-08T20:27:00.000Z');
    INSERT INTO notifications(id,user_id,type,created_at) VALUES ('n1','u1','rfp_alert','2026-12-09T13:00:00.000Z');
    INSERT INTO feed_health(feed,job,country,last_run_at,last_status,last_success_at) VALUES
      ('canadabuys','public-tenders','CA','2026-12-09T12:00:00Z','ok','2026-12-09T12:00:00Z'),
      ('sam','us-tenders','US','2026-12-09T12:15:00Z','error','2026-12-07T12:15:00Z');
  `);
  return sqlite;
}

afterEach(() => {
  state.db = null;
  vi.restoreAllMocks();
});

describe("command center on the D1 schema", () => {
  it("reads every card without a failed query, leaving test and staff accounts out", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    state.db = binding(database());
    const data = await loadCommandCenter(NOW);
    expect(warn).not.toHaveBeenCalled();
    expect(data.mode).toBe("live");

    // Money: one CA$29 monthly plan; the comped plan is free access, the test address and the demo company are left out.
    expect(data.money.ok && data.money.value.summary).toMatchObject({ paying: 1, monthly: 1, mrr: { CAD: 29 }, free: 1, testLeftOut: 1 });

    const week = Object.fromEntries(data.week.flatMap((s) => s.rows).map((r) => [r.key, r.counts.ok ? r.counts.value : "not loaded"]));
    expect(week).toEqual({
      "accounts": { thisWeek: 1, lastWeekSoFar: 1, lastWeek: 2 },
      "setup": { thisWeek: 1, lastWeekSoFar: 0, lastWeek: 0 },
      "saved": { thisWeek: 1, lastWeekSoFar: 0, lastWeek: 0 },
      "alert-supplier": { thisWeek: 1, lastWeekSoFar: 0, lastWeek: 0 },
      "alert-trade": { thisWeek: 1, lastWeekSoFar: 0, lastWeek: 0 },
      "alert-other-ca": { thisWeek: 0, lastWeekSoFar: 1, lastWeek: 1 },
      "alert-us": { thisWeek: 1, lastWeekSoFar: 0, lastWeek: 0 },
      "checkouts": { thisWeek: 1, lastWeekSoFar: 1, lastWeek: 1 },
      // The checkout whose first payment never went through is not a paying customer; the one cancelled since is.
      "paying": { thisWeek: 1, lastWeekSoFar: 0, lastWeek: 1 },
      "tenders-ca": { thisWeek: 0, lastWeekSoFar: 0, lastWeek: 0 },
      "tenders-us": { thisWeek: 0, lastWeekSoFar: 0, lastWeek: 0 },
    });

    expect(data.funnel.ok).toBe(true);
    if (data.funnel.ok) {
      const counts = Object.fromEntries(data.funnel.value.markets.map((m) => [m.market, m.rows.map((r) => r.n)]));
      expect(counts).toEqual({ CA: [3, 1, 1, 1, 1, 1, 1], US: [1, 1, 0, 0, 0, 0, 0] });
      expect(data.funnel.value).toMatchObject({ otherVisits: 1, unknownSignups: 1, testAccounts: 1 });
    }

    const status = Object.fromEntries(data.checks.map((c) => [c.key, c.status]));
    expect(status).toEqual({
      "feeds-CA": "green", "feeds-US": "red", "open-tenders": "red", "signups": "green",
      "checkout": "green", "emails": "green", "queues": "amber",
    });
    expect(data.skippedChecks).toEqual([]);
    expect(data.constraint.kind).toBe("check");
    expect(data.constraint.sentence).toMatch(/^U\.S\. data feeds: /);

    expect(data.queues.ok && data.queues.value.find((q) => q.key === "profiles")).toMatchObject({ count: 1, oldestAt: "2026-12-01T12:00:00Z" });
    const runs = Object.fromEntries(data.automations.map((a) => [a.key, a.lastRun]));
    expect(runs["lifecycle"]).toEqual({ ok: true, value: "2026-12-09T12:00:00Z" });
    expect(runs["weekly-digest"]).toEqual({ ok: true, value: "2026-12-08T14:05:00Z" });
    expect(runs["pm-job-alerts"]).toEqual({ ok: true, value: "2026-12-08T20:27:00Z" });
    expect(runs["rfp-alerts"]).toEqual({ ok: true, value: "2026-12-09T13:00:00Z" });
    expect(runs["tender-digest"]).toEqual({ ok: true, value: null });
    expect(runs["public-tenders"]).toEqual({ ok: true, value: "2026-12-09T12:00:00Z" });
    expect(runs["closed-tenders"]).toEqual({ ok: true, value: null });
    expect(runs["karma"]).toBeNull();
    expect(data.calculator).toMatchObject({ payingNow: 1, mrrNow: 29, signupsPerWeek: 0.8, payRatePct: null });
  });

  it("says not recorded yet, never 0, when optional tables or events are missing", async () => {
    const sqlite = database();
    sqlite.exec("DROP TABLE saved_rfps; DROP TABLE digest_subscribers; DROP TABLE site_visitors; DROP TABLE feed_health; DELETE FROM site_events");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    state.db = binding(sqlite);
    const data = await loadCommandCenter(NOW);
    expect(warn).not.toHaveBeenCalled();
    const rows = Object.fromEntries(data.week.flatMap((s) => s.rows).map((r) => [r.key, r.counts]));
    for (const key of ["saved", "alert-supplier", "alert-trade", "alert-other-ca", "alert-us", "checkouts"]) {
      expect(rows[key], key).toEqual({ ok: true, value: null });
    }
    expect(data.funnel.ok && data.funnel.value.markets[0].rows.map((r) => r.n)).toEqual([null, 1, 1, null, null, null, 1]);
    expect(data.skippedChecks).toHaveLength(1);
    expect(data.checks.find((c) => c.key === "feeds-CA")?.status).toBe("unknown");
  });

  it("shows could-not-load cards, not an error page, when the database is out of reach", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const data = await loadCommandCenter(NOW);
    expect(data.money.ok).toBe(false);
    expect(data.funnel.ok).toBe(false);
    expect(data.queues.ok).toBe(false);
    expect(data.week.flatMap((s) => s.rows).filter((r) => r.key !== "tenders-ca" && r.key !== "tenders-us").every((r) => !r.counts.ok)).toBe(true);
    expect(data.checks.find((c) => c.key === "signups")?.status).toBe("unknown");
    expect(data.calculator).toMatchObject({ payingNow: null, mrrNow: null, signupsPerWeek: null, payRatePct: null });
  });
});
