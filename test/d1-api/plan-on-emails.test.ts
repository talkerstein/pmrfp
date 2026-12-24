import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GET as leadAlerts } from "@/app/api/cron/lead-alerts/route";
import { GET as dailyMatches } from "@/app/api/cron/rfp-alerts/route";
import { GET as freeDigest } from "@/app/api/cron/tender-digest/route";
import type { D1Binding, D1Statement } from "@/lib/d1/contracts";
import { runBuyerFollowAlerts } from "@/lib/follows/alerts-server";
import { runInsightsBrief } from "@/lib/insights/server";
import { claimD1Lifecycle } from "@/lib/lifecycle/d1";
import { runLifecycle } from "@/lib/lifecycle/server";

/**
 * Which emails a company gets while Stripe retries its card. The site's real mail jobs run here against
 * the live database's schema; only the mail server and the shared board, project and buyer lists are played.
 */
const h = vi.hoisted(() => ({
  db: null as unknown,
  mail: [] as string[],
  projects: [] as unknown[],
  taxonomy: {} as Record<string, unknown[]>,
}));
vi.mock("@/lib/d1/http-binding", () => ({ vpsAppDatabase: () => h.db, vpsDatabase: () => h.db }));
vi.mock("@/lib/email/send", async (original) => {
  const named = (name: string) => async (to: string) => { h.mail.push(`${name}: ${to.split("@")[0]}`); };
  return {
    ...await original<typeof import("@/lib/email/send")>(),
    sendLeadAlert: named("new leads"), sendDailyMatches: named("daily matches"), sendTenderDigest: named("free digest"),
    sendInsightsBrief: named("Monday brief"), sendFollowAlert: named("followed buyer"), sendTownJobEmail: named("followed buyer"),
  };
});
vi.mock("@/lib/data/rfps", async (original) => ({ ...await original<object>(), listRfps: async () => [] }));
vi.mock("@/lib/data/taxonomy", async (original) => ({ ...await original<object>(), getTaxonomyRows: async (table: string) => h.taxonomy[table] ?? [] }));
vi.mock("@/lib/major-projects/data", async (original) => ({ ...await original<object>(), getMajorProjects: async () => h.projects }));
vi.mock("@/lib/sponsors/data", async (original) => ({ ...await original<object>(), getSponsorSnapshot: async () => [] }));
vi.mock("@/lib/buyers/load", () => ({ loadBuyers: async () => ({ pages: [], categories: [] }) }));
vi.mock("@/lib/insights/load", () => ({
  loadInsightData: async () => ({ today: new Date().toISOString().slice(0, 10), rfps: [], awards: [], refs: [], benchmarkAwards: [], regionProvince: new Map(), leads: null, categories: [] }),
}));

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const DAILY = id(1), WEEKLY = id(2), ORG = id(11), TOWN = id(12), JOB = id(101), TOWN_JOB = id(102);
const BUYER = "ontario/sampleton";
const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();

let sqlite: DatabaseSync;
let db: D1Binding;
const run = (sql: string, ...params: (string | number | null)[]) => sqlite.prepare(sql).run(...params);

function binding(): D1Binding {
  const prepare = (sql: string, params: (string | number | null)[] = []): D1Statement => ({
    bind: (...values) => prepare(sql, values),
    first: async <T>() => (sqlite.prepare(sql).get(...params) ?? null) as T | null,
    all: async <T>() => ({ success: true, results: sqlite.prepare(sql).all(...params) as T[], meta: { changes: 0 } }),
    run: async () => ({ success: true, results: [], meta: { changes: Number(sqlite.prepare(sql).run(...params).changes) } }),
  });
  return {
    prepare,
    async batch<T>(statements: D1Statement[]) {
      const out = [];
      for (const statement of statements) out.push(await statement.all<T>());
      return out;
    },
  };
}

beforeEach(() => {
  for (const [name, value] of Object.entries({
    PMRFP_VPS_LIVE_AUTH: "enabled", PMRFP_VPS_CUSTOMER_ENGINE: "d1", CRON_SECRET: "cron", UNSUBSCRIBE_SECRET: "unsubscribe",
    BUSINESS_MAILING_ADDRESS: "1 Sample St., Toronto", NEXT_PUBLIC_SITE_URL: "https://pmrfp.com",
    PMRFP_SMTP_ENABLED: "enabled", PMRFP_SMTP_USER: "info@pmrfp.com", PMRFP_SMTP_PASSWORD: "x",
    LEAD_ALERTS_ENABLED: "1", INSIGHTS_EMAIL_ENABLED: "1", BUYER_FOLLOW_ALERTS_ENABLED: "1", LIFECYCLE_START_AT: "",
  })) vi.stubEnv(name, value);
  sqlite = new DatabaseSync(":memory:");
  db = binding();
  h.db = db;
  h.mail = [];
  h.taxonomy = {
    regions: [{ id: "on", slug: "ontario", name: "Ontario", province: "Ontario", country: "Canada", parent_id: null }],
    trade_categories: [{ id: "roofing", slug: "roofing", name: "Roofing" }],
  };
  h.projects = [{
    id: "mp", slug: "civic", source: "feed", name: "Civic roof", description: null, category: "institutional", owner: null, city: "Toronto",
    province: "Ontario", regionId: "on", estValueCad: 5_000_000, size: null, status: "proposed", statusRaw: null, statusDate: ago(1).slice(0, 10),
    timeline: null, tradesNeeded: ["roofing"], sources: [], license: "Open data", evidence: "F", caveats: null, firstSeen: ago(0.2), lastSeen: ago(0.1),
    stale: false, staleSince: null, statusChangedAt: null, updatedAt: ago(0.1), hasGc: false, hasBidRoute: false, sourceUpdated: null, linkGroup: null,
  }];
  for (const file of ["d1/production-staging-copy-2026-11-05.sql", "deploy/vps/customer-app-authority.sql"]) sqlite.exec(readFileSync(file, "utf8"));
  run("INSERT INTO _customer_app_authority VALUES(1,'native-v1')");
  run("INSERT INTO regions(id,name,slug,province,country) VALUES('on','Ontario','ontario','Ontario','Canada')");
  run("INSERT INTO trade_categories(id,name,slug) VALUES('roofing','Roofing','roofing')");
  for (const [user, name] of [[DAILY, "daily"], [WEEKLY, "weekly"]]) {
    run("INSERT INTO _auth_users(id) VALUES(?)", user);
    run("INSERT INTO users_profile(id,email,full_name,primary_role,onboarding_completed,created_at) VALUES(?,?,?,'trade',1,?)", user, `${name}@acme.example`, name, ago(12));
  }
  run("INSERT INTO notification_preferences(user_id,new_rfps) VALUES(?,'weekly')", WEEKLY);
  run("INSERT INTO organizations(id,name,slug,organization_type,profile_status,province,country,approved_at,created_at) VALUES(?,'Acme Roofing','acme','trade_company','approved','Ontario','Canada',?,?)", ORG, ago(11), ago(12));
  for (const user of [DAILY, WEEKLY]) run("INSERT INTO organization_members(id,organization_id,user_id,created_at) VALUES(?,?,?,?)", `m-${user}`, ORG, user, ago(12));
  run("INSERT INTO organization_categories(id,organization_id,category_id) VALUES('oc',?,'roofing')", ORG);
  run("INSERT INTO organization_regions(id,organization_id,region_id) VALUES('or',?,'on')", ORG);
  // A new tender in their trade, and one from a town they follow.
  run("INSERT INTO organizations(id,name,slug,organization_type) VALUES(?,'Town of Sampleton','sampleton','owner')", TOWN);
  run("INSERT INTO buyer_pages(buyer_key,province_code,buyer_name,organization_id,verified_method) VALUES(?,'ON','Town of Sampleton',?,'admin')", BUYER, TOWN);
  for (const user of [DAILY, WEEKLY]) run("INSERT INTO buyer_follows(user_id,buyer_slug) VALUES(?,?)", user, BUYER);
  const tender = "INSERT INTO rfp_posts(id,title,slug,status,source_type,province,region_id,published_at,deadline,keep_alive_token,posted_by_organization_id,buyer_key) VALUES(?,?,?,'published',?,'Ontario','on',?,'2099-01-01',?,?,?)";
  run(tender, JOB, "Roof", "roof", "public_source", ago(0.1), "t1", null, null);
  run(tender, TOWN_JOB, "Town paving", "town-paving", "public_source", ago(0.1), "t2", TOWN, BUYER);
  run("INSERT INTO rfp_categories(id,rfp_id,category_id) VALUES('rc',?,'roofing')", JOB);
});
afterEach(() => {
  vi.unstubAllEnvs();
  sqlite.close();
});

/** Runs every mail job once with the plan in this state. Answers who got what. */
async function emailsFor(status: string, days: number) {
  sqlite.exec("SAVEPOINT state");
  h.mail = [];
  run("INSERT INTO subscriptions(id,organization_id,status,tier,updated_at) VALUES('s',?,?,'pro',?)", ORG, status, ago(days));
  const cron = (job: (request: Request) => Promise<Response>) => job(new Request("https://pmrfp.com/cron", { headers: { authorization: "Bearer cron" } }));
  for (const job of [leadAlerts, dailyMatches, freeDigest]) {
    const response = await cron(job);
    expect([response.status, await response.clone().text()]).toEqual([200, expect.not.stringContaining("skipped")]);
  }
  expect([null, "no Trade Pro or trial companies"]).toContain((await runInsightsBrief({ dry: false })).skipped);
  expect(await runBuyerFollowAlerts(db as unknown as Parameters<typeof runBuyerFollowAlerts>[0])).toMatchObject({ state: "sent" });
  // The welcome and "try Pro" emails: what the job would send, and the last check before it sends.
  const lifecycle = await runLifecycle({ dry: true });
  expect(lifecycle.skipped).toBeUndefined();
  const told = lifecycle.members!.map(member => `${member.email.split("@")[0]}: ${member.summary}`);
  const claim = await claimD1Lifecycle(db, { userId: DAILY, orgId: ORG, step: "welcome", lang: "en", to: "daily@acme.example" },
    { now: ago(0), todayStart: ago(0.01), last24: ago(1), maxPerDay: 30 });
  sqlite.exec("ROLLBACK TO state; RELEASE state");
  return { mail: [...h.mail].sort(), told, mayPitch: claim !== null };
}

it("a member whose card is being retried gets a paying member's emails; one whose plan ended gets a free member's", async () => {
  const paying = await emailsFor("active", 200);
  expect(paying.mail).toEqual(["Monday brief: weekly", "daily matches: daily", "daily matches: weekly", "followed buyer: daily", "new leads: daily"]);
  expect(paying.mayPitch).toBe(false);
  const free = await emailsFor("canceled", 1);
  expect(free.mail).toEqual(["free digest: daily", "free digest: weekly"]);
  expect(free.mayPitch).toBe(true);
  expect(free.told).not.toEqual(paying.told);

  expect(await emailsFor("comped", 200)).toEqual(paying);
  expect(await emailsFor("past_due", 3)).toEqual(paying);
  expect(await emailsFor("past_due", 40)).toEqual(free);
  expect(await emailsFor("unpaid", 1)).toEqual(free);
});
