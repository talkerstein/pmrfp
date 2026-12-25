import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * "Start 14-day free trial" on the live server. The button stayed on the
 * dashboard and billing pages after the move to D1 (Nov 27, 2026), but
 * starting a trial still needed the old database, so every click answered
 * "The free trial isn't available right now". These run the real code against
 * the live schema.
 */
vi.mock("server-only", () => ({}));
const h = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("../../src/lib/d1/http-binding", () => ({ vpsAppDatabase: () => h.db }));

import type { SessionContext } from "../../src/lib/access/access";
import type { D1Binding, D1Statement } from "../../src/lib/d1/contracts";
import { gateKit } from "../../src/components/trial/gate-kit";
import { startOrgTrial, trialsOpen } from "../../src/lib/entitlement/server";
import { readCustomerSession } from "../../workers/d1-api/customer-session";

const user = "b91b7c26-3f35-4328-b2bb-397eff208ca7";
const stranger = "e5952844-51ad-4ff4-9632-b25ef0ba6759";
const org = "c37e2f0c-7a67-4d3b-9d1f-2b8f1f0f5a11";
const NOW = new Date("2026-12-23T23:00:00.000Z");
const later = (days: number) => new Date(NOW.getTime() + days * 86_400_000);

let app: DatabaseSync;
function d1(db: DatabaseSync): D1Binding {
  const prepare = (sql: string, values: (string | number | null)[] = []): D1Statement => ({
    bind: (...bound) => prepare(sql, bound),
    first: async <T>() => (db.prepare(sql).get(...values) ?? null) as T | null,
    all: async <T>() => ({ success: true, results: db.prepare(sql).all(...values) as T[], meta: {} }),
    run: async () => ({ success: true, results: [], meta: { changes: Number(db.prepare(sql).run(...values).changes) } }),
  });
  return { prepare, batch: async <T>(list: D1Statement[]) => Promise.all(list.map((s) => s.all<T>())) };
}
const session = (at = NOW, who = user): Promise<SessionContext> => readCustomerSession(h.db as D1Binding, who, at);
const trials = () => app.prepare("SELECT organization_id,started_by,started_at,ends_at,source FROM trade_trials").all();

beforeEach(() => {
  vi.stubEnv("PMRFP_VPS_LIVE_AUTH", "enabled");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");
  app = new DatabaseSync(":memory:");
  app.exec(readFileSync("d1/production-staging-copy-2026-11-05.sql", "utf8"));
  app.exec(readFileSync("deploy/vps/customer-app-authority.sql", "utf8"));
  app.exec("INSERT INTO _customer_app_authority VALUES(1,'native-v1')");
  for (const [id, email] of [[user, "trade@example.test"], [stranger, "stranger@example.test"]]) {
    app.prepare("INSERT INTO _auth_users VALUES(?)").run(id);
    app.prepare("INSERT INTO users_profile(id,email,primary_role) VALUES(?,?,'trade')").run(id, email);
  }
  // A brand-new sign-up: its listing is still waiting for review.
  app.prepare("INSERT INTO organizations(id,name,slug,organization_type,profile_status) VALUES(?,'Fixture Roofing','fixture-roofing','trade_company','pending_review')").run(org);
  app.prepare("INSERT INTO organization_members(id,organization_id,user_id) VALUES('m1',?,?)").run(org, user);
  h.db = d1(app);
});
afterEach(() => {
  vi.unstubAllEnvs();
  app.close();
});

describe("starting the free trial on the live server", () => {
  it("a new company starts it, has Trade Pro for 14 days, then is back on the free plan", async () => {
    expect((await session()).hasTradeAccess).toBe(false);
    const started = await startOrgTrial(await session(), "billing", NOW);
    expect(started).toMatchObject({ ok: true, trial: { status: "active", daysLeft: 14 } });
    expect(trials()).toEqual([{ organization_id: org, started_by: user, started_at: NOW.toISOString(), ends_at: later(14).toISOString(), source: "billing" }]);
    expect(await session(later(13))).toMatchObject({ hasTradeAccess: true, paid: false, trial: { status: "active", daysLeft: 1 } });
    expect(await session(later(15))).toMatchObject({ hasTradeAccess: false, paid: false, trial: { status: "expired" } });
  });

  it("once per company: not again after it ends, and a double click starts one", async () => {
    const before = await session();
    const clicks = await Promise.all([startOrgTrial(before, "gate", NOW), startOrgTrial(before, "gate", NOW)]);
    expect(clicks.filter((c) => c.ok)).toHaveLength(1);
    expect(clicks).toContainEqual({ ok: false, reason: "used" });
    expect(await startOrgTrial(await session(later(30)), "gate", later(30))).toEqual({ ok: false, reason: "used" });
    expect(trials()).toHaveLength(1);
  });

  it("a company whose paid plan ended still has its one trial, like any company that doesn't pay", async () => {
    app.exec(`INSERT INTO subscriptions(id,organization_id,status,tier,stripe_subscription_id) VALUES('s1','${org}','canceled','pro','sub_ended')`);
    expect(await startOrgTrial(await session(), "billing", NOW)).toMatchObject({ ok: true, trial: { daysLeft: 14 } });
    expect(await startOrgTrial(await session(later(30)), "billing", later(30))).toEqual({ ok: false, reason: "used" });
  });

  it("the database has the last word when a page is out of date", async () => {
    // Each of these changed after the page read the session, so the session still says yes.
    const stale = await session();
    const refused = async (change: string, undo: string, reason = "unavailable") => {
      app.exec(change);
      expect(await startOrgTrial(stale, "gate", NOW)).toEqual({ ok: false, reason });
      app.exec(undo);
    };
    await refused("UPDATE organizations SET status='suspended'", "UPDATE organizations SET status='active'");
    await refused("UPDATE organizations SET risk_flagged=1", "UPDATE organizations SET risk_flagged=0");
    await refused("UPDATE organizations SET profile_status='rejected'", "UPDATE organizations SET profile_status='pending_review'");
    await refused("UPDATE organizations SET organization_type='supplier'", "UPDATE organizations SET organization_type='trade_company'");
    await refused(`UPDATE users_profile SET status='suspended' WHERE id='${user}'`, `UPDATE users_profile SET status='active' WHERE id='${user}'`);
    await refused(`INSERT INTO subscriptions(id,organization_id,status,tier) VALUES('s1','${org}','active','pro')`, "DELETE FROM subscriptions");
    // A plan whose last payment failed is still a plan: the way back is the payment, not a free trial.
    for (const status of ["past_due", "unpaid"]) {
      await refused(`INSERT INTO subscriptions(id,organization_id,status,tier) VALUES('s1','${org}','${status}','pro')`, "DELETE FROM subscriptions", "unpaid");
    }
    await refused("DELETE FROM _customer_app_authority", "INSERT INTO _customer_app_authority VALUES(1,'native-v1')");
    // Someone who isn't in the company.
    expect(await startOrgTrial({ ...stale, userId: stranger }, "gate", NOW)).toEqual({ ok: false, reason: "unavailable" });
    expect(trials()).toEqual([]);
    expect((await startOrgTrial(stale, "gate", NOW)).ok).toBe(true);
  });

  it("says why when the account itself can't have one", async () => {
    expect(await startOrgTrial(null, "gate", NOW)).toEqual({ ok: false, reason: "signin" });
    expect(await startOrgTrial(await session(NOW, stranger), "gate", NOW)).toEqual({ ok: false, reason: "org" });
    app.exec("UPDATE organizations SET organization_type='supplier'");
    expect(await startOrgTrial(await session(), "gate", NOW)).toEqual({ ok: false, reason: "role" });
    app.exec("UPDATE organizations SET organization_type='trade_company', profile_status='rejected'");
    expect(await startOrgTrial(await session(), "gate", NOW)).toEqual({ ok: false, reason: "held" });
    expect(trials()).toEqual([]);
  });

  it("a read that fails starts nothing and says it isn't available", async () => {
    const ready = await session();
    app.exec("DROP TABLE trade_trials");
    expect(await startOrgTrial(ready, "gate", NOW)).toEqual({ ok: false, reason: "unavailable" });
  });

  it("every Pro button offers the trial to a company that can have one, and the plans to one that can't", async () => {
    expect(await trialsOpen()).toBe(true);
    const opts = { returnPath: "/rfps/roof-1", paidHref: "/dashboard/billing" };
    expect((await gateKit(await session(), opts)).offer("gate").mode).toBe("trial");
    await startOrgTrial(await session(), "gate", NOW);
    expect((await gateKit(await session(later(20)), opts)).offer("gate")).toMatchObject({ mode: "paid", href: "/dashboard/billing" });
  });
});
