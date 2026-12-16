import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { D1Binding, D1Statement } from "@/lib/d1/contracts";
import { growthTablesReady, recordGrowthEvent, resetGrowthTablesReady, GROWTH_TABLES } from "@/lib/growth/member-tables";
import {
  adminReferralReport, countReferralClick, creditReferral, memberReferralStats, referralCodeFor, referrerFor, torontoDay,
} from "@/lib/referrals/store";

const ALICE = "00000000-0000-4000-8000-0000000000a1"; // the referrer
const BOB = "00000000-0000-4000-8000-0000000000a2"; // joins through Alice's link
const CAROL = "00000000-0000-4000-8000-0000000000a3"; // Alice's colleague (same company domain)
const DAN = "00000000-0000-4000-8000-0000000000a4"; // old account
const ERIN = "00000000-0000-4000-8000-0000000000a5"; // Alice's own second mailbox (gmail dots)
const GONE = "00000000-0000-4000-8000-0000000000a6"; // suspended member
const BOB_ORG = "00000000-0000-4000-8000-0000000000c2";

function binding(sqlite: DatabaseSync): D1Binding {
  const prepare = (sql: string, params: (string | number | null)[] = []): D1Statement => ({
    bind: (...values) => prepare(sql, values),
    first: async <T>() => (sqlite.prepare(sql).get(...params) ?? null) as T | null,
    all: async <T>() => ({ success: true, results: sqlite.prepare(sql).all(...params) as T[], meta: { changes: 0 } }),
    run: async () => ({ success: true, results: [], meta: { changes: Number(sqlite.prepare(sql).run(...params).changes) } }),
  });
  return { prepare, batch: async () => [] };
}

let sqlite: DatabaseSync;
let db: D1Binding;
const NOW = Date.parse("2026-12-20T15:00:00Z");
const iso = (ms: number) => new Date(ms).toISOString();

function seed({ growth = true, authority = true } = {}) {
  sqlite.exec(readFileSync("d1/production-staging-copy-2026-11-05.sql", "utf8"));
  sqlite.exec(readFileSync("deploy/vps/customer-app-authority.sql", "utf8"));
  if (authority) sqlite.exec("INSERT INTO _customer_app_authority VALUES(1,'native-v1')");
  const people: [string, string, string, string, string][] = [
    [ALICE, "alice@acme-electric.ca", "trade", "Alice Smith", iso(NOW - 200 * 86_400_000)],
    [BOB, "bob@bobplumbing.ca", "trade", "Bob Jones", iso(NOW - 2 * 86_400_000)],
    [CAROL, "carol@acme-electric.ca", "trade", "Carol Lee", iso(NOW - 1 * 86_400_000)],
    [DAN, "dan@dan.ca", "property_manager", "Dan Wu", iso(NOW - 40 * 86_400_000)],
    [ERIN, "a.lice.smith@gmail.com", "trade", "Alice Again", iso(NOW - 1 * 86_400_000)],
    [GONE, "gone@gone.ca", "trade", "Gone", iso(NOW - 300 * 86_400_000)],
  ];
  for (const [id, email, role, name, created] of people) {
    sqlite.prepare("INSERT INTO _auth_users(id) VALUES(?)").run(id);
    sqlite.prepare("INSERT INTO users_profile(id,email,primary_role,full_name,created_at) VALUES(?,?,?,?,?)").run(id, email, role, name, created);
  }
  sqlite.prepare("UPDATE users_profile SET status='suspended' WHERE id=?").run(GONE);
  sqlite.prepare(`INSERT INTO organizations(id,name,slug,organization_type,profile_status,logo_url,short_description,full_description,website,phone,city,province,country,insurance_status,wsib_status,employee_count_range)
    VALUES(?,'Bob Plumbing','bob-plumbing','trade_company','approved','https://x/logo.png','Plumbing for condos across the GTA.','Full text','https://bobplumbing.ca','4165550000','Toronto','Ontario','CA','insured','registered','1-10')`).run(BOB_ORG);
  sqlite.prepare("INSERT INTO organization_members(id,organization_id,user_id,role) VALUES('m1',?,?,'owner')").run(BOB_ORG, BOB);
  if (growth) sqlite.exec(readFileSync("deploy/vps/member-growth.sql", "utf8"));
}

const n = (sql: string, ...params: (string | number)[]) => Number(sqlite.prepare(sql).get(...params)?.n);
const fixedBytes = (seed: number) => (len: number) => Uint8Array.from({ length: len }, (_, i) => (seed + i * 7) % 256);

beforeEach(() => {
  sqlite = new DatabaseSync(":memory:");
  db = binding(sqlite);
  resetGrowthTablesReady();
});
afterEach(() => sqlite.close());

describe("member-growth.sql", () => {
  it("adds only the six growth tables and can be applied twice", () => {
    seed({ growth: false });
    const before = new Set((sqlite.prepare("SELECT name FROM sqlite_master WHERE type='table'").all() as { name: string }[]).map((r) => r.name));
    const sql = readFileSync("deploy/vps/member-growth.sql", "utf8");
    sqlite.exec(sql);
    sqlite.exec(sql);
    const added = (sqlite.prepare("SELECT name FROM sqlite_master WHERE type='table'").all() as { name: string }[]).map((r) => r.name).filter((t) => !before.has(t));
    expect(added.sort()).toEqual([...GROWTH_TABLES].sort());
  });

  it("reads as switched off until the tables exist and the database is the app authority", async () => {
    seed({ growth: false });
    expect(await growthTablesReady(db)).toBe(false);
    resetGrowthTablesReady();
    sqlite.exec(readFileSync("deploy/vps/member-growth.sql", "utf8"));
    expect(await growthTablesReady(db)).toBe(true);
    resetGrowthTablesReady();
    sqlite.exec("DELETE FROM _customer_app_authority");
    expect(await growthTablesReady(db)).toBe(false);
  });
});

describe("referral codes and clicks", () => {
  it("makes one code per member, keeps it, and refuses inactive members", async () => {
    seed();
    const code = await referralCodeFor(ALICE, db, fixedBytes(1));
    expect(code).toMatch(/^[2-9a-hjkmnp-z]{8}$/);
    expect(await referralCodeFor(ALICE, db, fixedBytes(99))).toBe(code);
    expect(n("SELECT count(*) AS n FROM referral_codes")).toBe(1);
    expect(await referralCodeFor(GONE, db, fixedBytes(2))).toBeNull();
    expect((await referrerFor(code!, db))?.userId).toBe(ALICE);
  });

  it("counts visits only for codes that exist", async () => {
    seed();
    const code = (await referralCodeFor(ALICE, db, fixedBytes(1)))!;
    expect(await countReferralClick(code, db, new Date(NOW))).toBe(true);
    expect(await countReferralClick(code, db, new Date(NOW))).toBe(true);
    expect(await countReferralClick("zzzzzzzz", db, new Date(NOW))).toBe(false);
    expect(await countReferralClick("BAD!", db, new Date(NOW))).toBe(false);
    expect(n("SELECT clicks AS n FROM referral_clicks WHERE code=? AND day=?", code, torontoDay(new Date(NOW)))).toBe(2);
  });
});

describe("creditReferral", () => {
  async function aliceCode() {
    return (await referralCodeFor(ALICE, db, fixedBytes(1)))!;
  }
  const member = (id: string) => {
    const row = sqlite.prepare("SELECT id,email,created_at FROM users_profile WHERE id=?").get(id) as { id: string; email: string; created_at: string };
    return { userId: row.id, email: row.email, createdAt: row.created_at };
  };

  it("credits a new account once, and never twice", async () => {
    seed();
    const code = await aliceCode();
    const visited = NOW - 3 * 86_400_000;
    expect(await creditReferral(member(BOB), code, db, { now: NOW, visitedAt: visited })).toBe("credited");
    expect(await creditReferral(member(BOB), code, db, { now: NOW, visitedAt: visited })).toBe("already");
    expect(n("SELECT count(*) AS n FROM referrals WHERE referred_user_id=?", BOB)).toBe(1);
  });

  it("refuses self-referral and the referrer's own other mailbox", async () => {
    seed();
    const code = await aliceCode();
    sqlite.prepare("UPDATE users_profile SET created_at=? WHERE id=?").run(iso(NOW - 86_400_000), ALICE);
    expect(await creditReferral(member(ALICE), code, db, { now: NOW })).toBe("self");
    sqlite.prepare("UPDATE users_profile SET email='alicesmith@gmail.com' WHERE id=?").run(ALICE);
    expect(await creditReferral(member(ERIN), code, db, { now: NOW })).toBe("same_mailbox");
    expect(n("SELECT count(*) AS n FROM referrals")).toBe(0);
  });

  it("refuses accounts older than the window, or made before the link was followed", async () => {
    seed();
    const code = await aliceCode();
    expect(await creditReferral(member(DAN), code, db, { now: NOW })).toBe("stale");
    // Bob's account is two days old; a visit yesterday can't have brought him.
    expect(await creditReferral(member(BOB), code, db, { now: NOW, visitedAt: NOW - 86_400_000 })).toBe("stale");
    expect(n("SELECT count(*) AS n FROM referrals")).toBe(0);
  });

  it("refuses unknown codes and writes nothing without the app authority", async () => {
    seed();
    const code = await aliceCode();
    expect(await creditReferral(member(BOB), "zzzzzzzz", db, { now: NOW })).toBe("unknown_code");
    sqlite.exec("DELETE FROM _customer_app_authority");
    resetGrowthTablesReady();
    expect(await creditReferral(member(BOB), code, db, { now: NOW })).toBe("unavailable");
  });

  it("keeps a same-company referral but flags it, and does not count it", async () => {
    seed();
    const code = await aliceCode();
    expect(await creditReferral(member(CAROL), code, db, { now: NOW })).toBe("credited");
    expect(sqlite.prepare("SELECT flag FROM referrals WHERE referred_user_id=?").get(CAROL)).toEqual({ flag: "same_company_domain" });
    const stats = (await memberReferralStats(ALICE, db))!;
    expect(stats.joined).toBe(0);
    expect(stats.flagged).toBe(1);
  });
});

describe("stats", () => {
  it("shows the member joined, profile complete and paid from live data", async () => {
    seed();
    const code = (await referralCodeFor(ALICE, db, fixedBytes(1)))!;
    await countReferralClick(code, db, new Date(NOW));
    const bob = sqlite.prepare("SELECT id,email,created_at FROM users_profile WHERE id=?").get(BOB) as { id: string; email: string; created_at: string };
    await creditReferral({ userId: bob.id, email: bob.email, createdAt: bob.created_at }, code, db, { now: NOW });
    let stats = (await memberReferralStats(ALICE, db))!;
    expect(stats).toMatchObject({ code, clicks: 1, joined: 1, profileComplete: 1, paid: 0 });
    expect(stats.recent[0].name).toBe("Bob Plumbing");

    sqlite.prepare("INSERT INTO subscriptions(id,organization_id,status,tier) VALUES('s1',?,'active','pro')").run(BOB_ORG);
    stats = (await memberReferralStats(ALICE, db))!;
    expect(stats.paid).toBe(1);

    // An unfinished listing is not "profile complete".
    sqlite.prepare("UPDATE organizations SET logo_url=NULL WHERE id=?").run(BOB_ORG);
    stats = (await memberReferralStats(ALICE, db))!;
    expect(stats.profileComplete).toBe(0);

    const report = (await adminReferralReport(db, 30, new Date(NOW)))!;
    expect(report.totals).toMatchObject({ codes: 1, clicks: 1, joined: 1, paid: 1, referrers: 1 });
    expect(report.top[0]).toMatchObject({ userId: ALICE, joined: 1, clicks: 1 });
    expect(report.recent[0]).toMatchObject({ referredUserId: BOB, referrerUserId: ALICE, source: "link", paid: true });
  });

  it("records growth events only for real users and orgs", async () => {
    seed();
    expect(await recordGrowthEvent({ kind: "referral_share", userId: ALICE, detail: "whatsapp" }, db)).toBe(true);
    expect(await recordGrowthEvent({ kind: "badge_visit", userId: "00000000-0000-4000-8000-00000000dead", organizationId: BOB_ORG }, db)).toBe(true);
    const rows = sqlite.prepare("SELECT kind,user_id,organization_id,detail FROM member_growth_events ORDER BY id").all();
    expect(rows).toEqual([
      { kind: "referral_share", user_id: ALICE, organization_id: null, detail: "whatsapp" },
      { kind: "badge_visit", user_id: null, organization_id: BOB_ORG, detail: null },
    ]);
  });
});
