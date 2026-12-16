import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { D1Binding, D1Statement } from "@/lib/d1/contracts";
import { resetGrowthTablesReady } from "@/lib/growth/member-tables";
import { summarize } from "@/lib/campaigns/holiday-2026/rules";
import {
  campaignResults, loadCandidates, recordClick, recordOpen, sendBatch, sendByRef, type Sender,
} from "@/lib/campaigns/holiday-2026/store";

const TRADE = "00000000-0000-4000-8000-0000000000a1";
const PM = "00000000-0000-4000-8000-0000000000a2";
const PAYING = "00000000-0000-4000-8000-0000000000a3";
const BOUNCED = "00000000-0000-4000-8000-0000000000a4";
const UNCONFIRMED = "00000000-0000-4000-8000-0000000000a5";
const ADMIN = "00000000-0000-4000-8000-0000000000a6";
const STAFF = "00000000-0000-4000-8000-0000000000a7";
const OPTED_OUT = "00000000-0000-4000-8000-0000000000a8";
const TRADE_ORG = "00000000-0000-4000-8000-0000000000c1";
const PAYING_ORG = "00000000-0000-4000-8000-0000000000c2";

function binding(sqlite: DatabaseSync): D1Binding {
  const prepare = (sql: string, params: (string | number | null)[] = []): D1Statement => ({
    bind: (...values) => prepare(sql, values),
    first: async <T>() => (sqlite.prepare(sql).get(...params) ?? null) as T | null,
    all: async <T>() => ({ success: true, results: sqlite.prepare(sql).all(...params) as T[], meta: { changes: 0 } }),
    run: async () => ({ success: true, results: [], meta: { changes: Number(sqlite.prepare(sql).run(...params).changes) } }),
  });
  return { prepare, batch: async () => [] };
}

let app: DatabaseSync;
let auth: DatabaseSync;
let db: { app: D1Binding; auth: D1Binding };

function seed({ growth = true } = {}) {
  app.exec(readFileSync("d1/production-staging-copy-2026-11-05.sql", "utf8"));
  app.exec(readFileSync("deploy/vps/customer-app-authority.sql", "utf8"));
  app.exec("INSERT INTO _customer_app_authority VALUES(1,'native-v1')");
  auth.exec("CREATE TABLE user(id TEXT PRIMARY KEY, email TEXT NOT NULL, emailVerified INTEGER NOT NULL DEFAULT 0, banned INTEGER NOT NULL DEFAULT 0, banExpires TEXT)");
  const people: [string, string, string, string, number][] = [
    [TRADE, "bob@bobplumbing.ca", "trade", "Bob Jones", 1],
    [PM, "dana@harbourpm.ca", "property_manager", "Dana Park", 1],
    [PAYING, "pat@patelectric.ca", "trade", "Pat Lee", 1],
    [BOUNCED, "gone@nowhere.ca", "trade", "Gone Away", 1],
    [UNCONFIRMED, "new@newco.ca", "trade", "New Person", 0],
    [ADMIN, "boss@somewhere.ca", "super_admin", "The Boss", 1],
    [STAFF, "test@pmrfp.com", "trade", "Test User", 1],
    [OPTED_OUT, "quiet@quietco.ca", "trade", "Quiet One", 1],
  ];
  for (const [id, email, role, name, verified] of people) {
    app.prepare("INSERT INTO _auth_users(id) VALUES(?)").run(id);
    app.prepare("INSERT INTO users_profile(id,email,primary_role,full_name,onboarding_completed) VALUES(?,?,?,?,1)").run(id, email, role, name);
    auth.prepare("INSERT INTO user(id,email,emailVerified) VALUES(?,?,?)").run(id, email, verified);
  }
  app.prepare("INSERT INTO organizations(id,name,slug,organization_type,profile_status,city) VALUES(?,'Bob Plumbing','bob-plumbing','trade_company','approved','Toronto')").run(TRADE_ORG);
  app.prepare("INSERT INTO organizations(id,name,slug,organization_type,profile_status) VALUES(?,'Pat Electric','pat-electric','trade_company','approved')").run(PAYING_ORG);
  app.prepare("INSERT INTO organization_members(id,organization_id,user_id,role) VALUES('m1',?,?,'owner')").run(TRADE_ORG, TRADE);
  app.prepare("INSERT INTO organization_members(id,organization_id,user_id,role) VALUES('m2',?,?,'owner')").run(PAYING_ORG, PAYING);
  app.prepare("INSERT INTO subscriptions(id,organization_id,status,tier) VALUES('s1',?,'active','pro')").run(PAYING_ORG);
  app.prepare("INSERT INTO email_suppressions(email_key,reason) VALUES('gone@nowhere.ca','bounce')").run();
  app.prepare("INSERT INTO notification_preferences(user_id,lifecycle_emails) VALUES(?,0)").run(OPTED_OUT);
  if (growth) app.exec(readFileSync("deploy/vps/member-growth.sql", "utf8"));
}

const unsub = (id: string) => `https://pmrfp.com/api/email/lifecycle-unsubscribe?u=${id}&t=x`;
const okSender = () => vi.fn<Sender>(async () => ({ ok: true }));
const rows = () => app.prepare("SELECT user_id,status,ref,detail FROM email_campaign_sends ORDER BY user_id").all() as { user_id: string; status: string; ref: string; detail: string | null }[];

beforeEach(() => {
  app = new DatabaseSync(":memory:");
  auth = new DatabaseSync(":memory:");
  db = { app: binding(app), auth: binding(auth) };
  resetGrowthTablesReady();
  delete process.env.HOLIDAY_2026_DAILY_CAP;
});
afterEach(() => {
  app.close();
  auth.close();
});

describe("audience", () => {
  it("counts everyone and leaves out the right people for the right reason", async () => {
    seed();
    const { candidates, growth, authRead } = await loadCandidates(db);
    expect(growth).toBe(true);
    expect(authRead).toBe(true);
    const s = summarize(candidates);
    expect(s.total).toBe(8);
    expect(s.eligible).toBe(2);
    expect(s.byVariant).toMatchObject({ business: 1, pm: 1 });
    expect(s.byExclusion).toMatchObject({ paying: 1, bounced: 1, unverified: 1, admin: 1, internal: 1, unsubscribed: 1 });
  });

  it("still reads the audience before the growth tables exist", async () => {
    seed({ growth: false });
    const { candidates, growth } = await loadCandidates(db);
    expect(growth).toBe(false);
    expect(summarize(candidates).eligible).toBe(2);
  });
});

describe("sendBatch", () => {
  const run = (send: Sender, limit = 10, extra: Partial<Parameters<typeof sendBatch>[0]> = {}) =>
    sendBatch({ db, limit, mode: "notice", base: "https://pmrfp.com", unsubscribeFor: unsub, send, ...extra });

  it("sends once to each eligible person, businesses first, and never twice", async () => {
    seed();
    const send = okSender();
    const first = await run(send);
    expect(first).toMatchObject({ attempted: 2, sent: 2, failed: 0, stoppedReason: null });
    expect(send.mock.calls.map((c) => c[0].to)).toEqual(["bob@bobplumbing.ca", "dana@harbourpm.ca"]);
    const mail = send.mock.calls[0][0];
    expect(mail.html).toContain("/api/campaign/c/");
    expect(mail.html).toContain("/api/campaign/o/");
    expect(mail.html).not.toContain("bob@bobplumbing.ca");
    expect(mail.unsubscribeUrl).toBe(unsub(TRADE));
    expect(rows().map((r) => r.status)).toEqual(["sent", "sent"]);

    const again = await run(send);
    expect(again.attempted).toBe(0);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("stops at the daily cap", async () => {
    seed();
    process.env.HOLIDAY_2026_DAILY_CAP = "1";
    const send = okSender();
    expect(await run(send)).toMatchObject({ sent: 1, capLeft: 1 });
    expect(await run(send)).toMatchObject({ sent: 0, stoppedReason: "daily_cap" });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("suppresses an address the mailbox rejects, and marks it failed", async () => {
    seed();
    const send = vi.fn<Sender>(async (p) => (p.to === "bob@bobplumbing.ca" ? { ok: false, invalidRecipient: true } : { ok: true }));
    expect(await run(send)).toMatchObject({ sent: 1, failed: 1 });
    expect(app.prepare("SELECT reason FROM email_suppressions WHERE email_key='bob@bobplumbing.ca'").get()).toEqual({ reason: "bounce" });
    expect(rows().find((r) => r.user_id === TRADE)?.status).toBe("failed");
  });

  it("re-checks the address at send time", async () => {
    seed();
    // Dana's account is banned while the batch is running (after the audience was read).
    const send = vi.fn<Sender>(async (p) => {
      if (p.to === "bob@bobplumbing.ca") auth.prepare("UPDATE user SET banned=1 WHERE id=?").run(PM);
      return { ok: true };
    });
    const r = await run(send);
    expect(send.mock.calls.map((c) => c[0].to)).toEqual(["bob@bobplumbing.ca"]);
    expect(r).toMatchObject({ sent: 1, failed: 1 });
    expect(rows().find((x) => x.user_id === PM)).toMatchObject({ status: "failed", detail: "Address not confirmed at send time" });
  });

  it("refuses to send without the tables, the auth database or an unsubscribe link", async () => {
    seed({ growth: false });
    const send = okSender();
    expect((await run(send)).stoppedReason).toBe("tables_missing");
    app.exec(readFileSync("deploy/vps/member-growth.sql", "utf8"));
    resetGrowthTablesReady();
    expect((await sendBatch({ db: { app: db.app, auth: null }, limit: 5, mode: "notice", base: "https://pmrfp.com", unsubscribeFor: unsub, send })).stoppedReason).toBe("auth_unavailable");
    expect((await run(send, 5, { unsubscribeFor: () => null })).stoppedReason).toBe("unsubscribe_unavailable");
    expect(send).not.toHaveBeenCalled();
  });

  it("strict mode sends only to people who ticked marketing", async () => {
    seed();
    app.prepare("INSERT INTO email_consents(user_id,scope,source,wording_version,lang) VALUES(?,'marketing','onboarding','2026-10-22.1','en')").run(PM);
    const send = okSender();
    await run(send, 10, { mode: "opted_in" });
    expect(send.mock.calls.map((c) => c[0].to)).toEqual(["dana@harbourpm.ca"]);
  });
});

describe("tracking and results", () => {
  it("records opens and clicks by random token, and counts results", async () => {
    seed();
    await sendBatch({ db, limit: 10, mode: "notice", base: "https://pmrfp.com", unsubscribeFor: unsub, send: okSender() });
    const bob = rows().find((r) => r.user_id === TRADE)!;
    expect(bob.ref).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(await sendByRef(db.app, "x".repeat(22))).toBeNull();
    const send = (await sendByRef(db.app, bob.ref))!;
    expect(send).toEqual({ userId: TRADE, organizationId: TRADE_ORG, variant: "business" });
    await recordOpen(db.app, bob.ref);
    await recordClick(db.app, send, bob.ref, "badge");
    await recordClick(db.app, send, bob.ref, "badge");
    const r = await campaignResults(db.app);
    expect(r).toMatchObject({ sent: 2, uniqueOpens: 1, uniqueClicks: 1, clicksByTask: { badge: 1 } });
    expect(r.after.paid).toBe(0);
    app.prepare("INSERT INTO subscriptions(id,organization_id,status,tier) VALUES('s2',?,'active','pro')").run(TRADE_ORG);
    expect((await campaignResults(db.app)).after.paid).toBe(1);
  });
});
