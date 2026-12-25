import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionContext } from "@/lib/access/access";
import { emptyRoom } from "@/lib/bid-room/model";
import { saveRoom } from "@/lib/bid-room/store";
import type { D1Binding, D1Statement } from "@/lib/d1/contracts";
import { readVpsBillingAccount } from "@/lib/d1/vps-billing-account";
import { uploadCompanyMedia } from "@/lib/d1/vps-company-media";
import { readVpsCompanySelections } from "@/lib/d1/vps-company-profile";
import { reserveVpsReviewInvite } from "@/lib/d1/vps-project-reviews";
import { readVpsRfpDetail } from "@/lib/d1/vps-rfp-detail";
import { readVpsRfpRespondState, submitVpsRfpInterest } from "@/lib/d1/vps-rfp-interest";
import { planIsOn, planIsOnSql } from "@/lib/entitlement/plan-on";
import { followBuyer } from "@/lib/follows/server";
import { getJob } from "@/lib/jobs/data";
import { readNativeProjectProFields } from "@/lib/major-projects/data";
import { proOrgIds } from "@/lib/pm-jobs/server";
import type { ProjectSession } from "@/lib/projects/server";
import { isRealtorPro } from "@/lib/trusted/data";
import { recordVpsTrustedQuote, toggleVpsTrustedTrade, updateVpsTrustedPage } from "@/lib/trusted/native";
import { readCustomerSession } from "../../workers/d1-api/customer-session";
import { requireSaveAccess } from "../../workers/d1-api/saved-rfps";

/**
 * What a member keeps while Stripe retries their card. Many places ask the database for themselves
 * whether a company's plan is on, so each one is asked here, against the live database's schema.
 */
const h = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("@/lib/d1/http-binding", () => ({ vpsAppDatabase: () => h.db, vpsDatabase: () => h.db }));
vi.mock("@/lib/email/send", () => ({ sendAdminNewInterest: vi.fn(), sendInterestConfirmation: vi.fn(), sendPmNewInterest: vi.fn() }));

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const USER = id(1), ORG = id(11), TENDER = id(101), PACKAGE = id(102), PROJECT = id(201);
const session = { userId: USER, profile: { full_name: "Someone" }, organization: { id: ORG, name: "Company", organization_type: "trade_company" } } as unknown as SessionContext;
const DAY = 86_400_000;

let sqlite: DatabaseSync;
let db: D1Binding;
const run = (sql: string, ...params: (string | number | null)[]) => sqlite.prepare(sql).run(...params);

function binding(): D1Binding {
  const prepare = (sql: string, params: (string | number | null)[] = []): D1Statement => ({
    bind: (...values) => prepare(sql, values),
    first: async <T>() => (sqlite.prepare(sql).get(...params) ?? null) as T | null,
    all: async <T>() => ({ success: true, results: sqlite.prepare(sql).all(...params) as T[], meta: { changes: Number(sqlite.prepare("SELECT changes() AS n").get()?.n) } }),
    run: async () => ({ success: true, results: [], meta: { changes: Number(sqlite.prepare(sql).run(...params).changes) } }),
  });
  return {
    prepare,
    async batch<T>(statements: D1Statement[]) {
      sqlite.exec("SAVEPOINT batch");
      try {
        const out = [];
        for (const statement of statements) out.push(await statement.all<T>());
        sqlite.exec("RELEASE batch");
        return out;
      } catch (error) {
        sqlite.exec("ROLLBACK TO batch; RELEASE batch");
        throw error;
      }
    },
  };
}

/** What happened, the plan's status, the days since that status began, and whether the plan is on. */
const STATES = [
  ["paid", "active", 200, true],
  ["given by hand", "comped", 200, true],
  ["the card failed 3 days ago", "past_due", 3, true],
  ["the card failed 30 days ago", "past_due", 30, true],
  ["Stripe stopped trying and left it past due", "past_due", 32, false],
  ["Stripe gave up and marked it unpaid", "unpaid", 1, false],
  ["cancelled", "canceled", 1, false],
  ["never started", "inactive", 1, false],
] as const;

function plan(tier: string, status: string, days: number) {
  run("DELETE FROM subscriptions");
  run("INSERT INTO subscriptions(id,organization_id,status,tier,updated_at) VALUES('s',?,?,?,?)", ORG, status, tier, new Date(Date.now() - days * DAY).toISOString());
}

/** Asks the same question for every state of the plan. Whatever the question writes is undone. */
async function answers(tier: string, ask: () => Promise<unknown>) {
  const out: Record<string, boolean> = {};
  for (const [what, status, days] of STATES) {
    sqlite.exec("SAVEPOINT state");
    plan(tier, status, days);
    out[what] = Boolean(await ask());
    sqlite.exec("ROLLBACK TO state; RELEASE state");
  }
  return out;
}
const onOnlyWhilePaidOrRetried = Object.fromEntries(STATES.map(([what, , , on]) => [what, on]));

beforeEach(() => {
  sqlite = new DatabaseSync(":memory:");
  db = binding();
  h.db = db;
  vi.stubEnv("PMRFP_VPS_LIVE_AUTH", "enabled");
  vi.stubEnv("PMRFP_PRIVATE_R2_GATEWAY_KEY", "c".repeat(64));
  for (const file of ["d1/production-staging-copy-2026-11-05.sql", "deploy/vps/customer-app-authority.sql", "deploy/vps/company-media.sql", "deploy/vps/company-insurance-policies.sql"]) {
    sqlite.exec(readFileSync(file, "utf8"));
  }
  run("INSERT INTO _customer_app_authority VALUES(1,'native-v1')");
  run("INSERT INTO _auth_users(id) VALUES(?)", USER);
  run("INSERT INTO users_profile(id,email,primary_role) VALUES(?,'member@example.test','trade')", USER);
  run("INSERT INTO organizations(id,name,slug,organization_type,profile_status) VALUES(?,'Company','company','trade_company','approved')", ORG);
  run("INSERT INTO organization_members(id,organization_id,user_id,role) VALUES('m',?,?,'owner')", ORG, USER);
  run("INSERT INTO rfp_posts(id,title,slug,status,source_type,keep_alive_token) VALUES(?,'Roof','roof','published','public_source','t1')", TENDER);
  run("INSERT INTO rfp_posts(id,title,slug,status,source_type,keep_alive_token) VALUES(?,'Package','package','published','gc_package','t2')", PACKAGE);
});
afterEach(() => {
  vi.unstubAllEnvs();
  sqlite.close();
});

it.each(STATES)("the rule, in code and in a query: %s", (_what, status, days, on) => {
  plan("pro", status, days);
  expect(planIsOn(sqlite.prepare("SELECT status,updated_at FROM subscriptions").get() as { status: string; updated_at: string })).toBe(on);
  expect(sqlite.prepare(`SELECT ${planIsOnSql} AS answer FROM subscriptions s`).get()?.answer).toBe(Number(on));
});

it("no plan at all is not a plan that is on", () => {
  expect([planIsOn(null), planIsOn(undefined), planIsOn({ status: null, updated_at: null }), planIsOn({ status: "past_due" })]).toEqual([false, false, false, false]);
});

it("no other query makes its own rule", () => {
  // These follow the money, so a failed payment ends them at once: revenue and trial counts, and the
  // followed website link. The two synthetic ones are only for the staging copy.
  const followTheMoney = [
    "src/app/[lang]/admin/page.tsx", "src/app/[lang]/admin/trials/page.tsx",
    "src/lib/d1/vps-admin-organizations.ts", "workers/d1-api/synthetic-detail.ts", "workers/d1-api/synthetic-interest.ts",
  ];
  const own = ["src", "workers"].flatMap(root => readdirSync(root, { recursive: true, encoding: "utf8" }).map(file => `${root}/${file.replaceAll("\\", "/")}`))
    .filter(file => /\.tsx?$/.test(file) && /status IN \(\s*'active',\s*'comped'\s*\)/.test(readFileSync(file, "utf8")));
  expect(own.sort()).toEqual([...followTheMoney, "src/lib/entitlement/plan-on.ts"].sort());
});

describe("Trade Pro stays on while Stripe retries the card, and ends with it", () => {
  const doors: [string, () => Promise<unknown>][] = [
    ["signing in", async () => (await readCustomerSession(db, USER)).hasTradeAccess],
    ["the full details of a tender", () => readVpsRfpDetail("roof", USER, db)],
    ["responding to a job", () => readVpsRfpRespondState("package", session, db)],
    ["sending the response", async () => (await submitVpsRfpInterest(session, { rfpId: PACKAGE, message: "We can do this work." } as Parameters<typeof submitVpsRfpInterest>[1], db)).ok],
    ["saving in a Bid Room", async () => (await saveRoom(db, { userId: USER, slug: "roof", room: { ...emptyRoom(), notes: "x" }, rev: 0, by: "page", seq: 1 })).status === "saved"],
    ["saving a tender without a trade account", async () => {
      run("UPDATE users_profile SET primary_role='property_manager'");
      return requireSaveAccess(db, USER, new Date().toISOString()).then(() => true, () => false);
    }],
    ["asking a client for a review", async () => {
      run("INSERT INTO case_studies(id,organization_id,title,slug,challenge,approach,outcome,status) VALUES(?,?,'Job','job','a','b','c','published')", PROJECT, ORG);
      return reserveVpsReviewInvite(session as unknown as ProjectSession, { caseStudyId: PROJECT, clientName: "Client", clientEmail: "client@example.test" }, "token", 5);
    }],
    ["the contractor and bid list of a major project", async () => {
      run("INSERT INTO major_projects(id,slug,source,source_key,name,license,general_contractor) VALUES('mp','civic','feed','civic-1','Civic roof','Open data','General contractor')");
      return (await readNativeProjectProFields(USER, ["mp"], db)).size;
    }],
    ["following a fourth buyer", async () => {
      for (const buyer of ["a", "b", "c"]) run("INSERT INTO buyer_follows(user_id,buyer_slug) VALUES(?,?)", USER, buyer);
      return (await followBuyer(db, { userId: USER, orgId: ORG, key: "d", pro: false })).status === "followed";
    }],
    ["the Pro mark on a hiring post", async () => {
      run(`INSERT INTO job_posts(id,slug,organization_id,title,city,employment_type,description,expires_at)
        VALUES('j','roofer',?,'Roofer','Toronto','full_time','A roofer who likes heights and early mornings.','2099-01-01')`, ORG);
      return (await getJob("roofer"))?.pro;
    }],
    ["being written to as a Pro member", async () => (await proOrgIds(db as unknown as Parameters<typeof proOrgIds>[0])).has(ORG)],
  ];
  it.each(doors)("%s", async (_what, ask) => {
    expect(await answers("pro", ask)).toEqual(onOnlyWhilePaidOrRetried);
    // The same plan in another product's name opens none of these.
    expect(Object.values(await answers("realtor", ask)).some(Boolean)).toBe(false);
  });

  // Every paid plan has these, the retired SEO Listing too.
  it.each([
    ["a second photo", () => {
      run("INSERT INTO _company_media(id,organization_id,kind,sha256,bytes,ready,created_at) VALUES(?,?,'portfolio',?,99,1,1)", id(301), ORG, "a".repeat(64));
      return uploadCompanyMedia(session, "portfolio", Buffer.alloc(20), db, async () => new Response(null, { status: 204 })).then(() => true, () => false);
    }],
    ["the photo allowance on the company page", async () => (await readVpsCompanySelections(session, db)).paid],
    ["what Billing says about it", async () => planIsOn(await readVpsBillingAccount(session, "subscription", db))],
  ] as [string, () => Promise<unknown>][])("%s", async (_what, ask) => {
    expect(await answers("pro", ask)).toEqual(onOnlyWhilePaidOrRetried);
    expect(await answers("seo", ask)).toEqual(onOnlyWhilePaidOrRetried);
  });

  it("the sign-in says the payment failed, whether or not the plan is still on", async () => {
    expect(await answers("pro", async () => (await readCustomerSession(db, USER)).paymentFailed)).toEqual({
      ...Object.fromEntries(STATES.map(([what]) => [what, false])),
      "the card failed 3 days ago": true, "the card failed 30 days ago": true,
      "Stripe stopped trying and left it past due": true, "Stripe gave up and marked it unpaid": true,
    });
  });

  it("a member with Pro on is a paying one, not one on a trial", async () => {
    plan("pro", "past_due", 3);
    expect(await readCustomerSession(db, USER)).toMatchObject({ paid: true, hasTradeAccess: true, trial: { status: "none" } });
  });
});

describe("Realtor Pro stays on the same way", () => {
  const realtor = { ...session, organization: { id: ORG, name: "Broker" } } as SessionContext;
  beforeEach(async () => {
    run("UPDATE users_profile SET primary_role='real_estate_agent'");
    run("UPDATE organizations SET organization_type='owner'");
    plan("realtor", "active", 0); // a free page keeps five
    for (let i = 1; i <= 6; i++) {
      run("INSERT INTO organizations(id,name,slug,organization_type,profile_status,email) VALUES(?,?,?,'trade_company','approved',?)", `vendor-${i}`, `Vendor ${i}`, `vendor-${i}`, `vendor-${i}@example.test`);
      await toggleVpsTrustedTrade(realtor, `vendor-${i}`, db);
    }
  });

  it("the plan itself", async () => {
    expect(await answers("realtor", () => isRealtorPro(ORG))).toEqual(onOnlyWhilePaidOrRetried);
  });

  it("the sixth trade on the public page", async () => {
    const handle = String(sqlite.prepare("SELECT handle FROM trusted_lists").get()?.handle);
    expect(await answers("realtor", () => recordVpsTrustedQuote({ handle, organizationId: "vendor-6", name: "Client", email: "client@example.test", phone: "", message: "Please quote the repairs." }, db)))
      .toEqual(onOnlyWhilePaidOrRetried);
  });

  it("the phone and email, which saving the page without the plan clears", async () => {
    expect(await answers("realtor", async () => {
      await updateVpsTrustedPage(realtor, { handle: "my-trades", displayName: "My trades", brokerage: "", headline: "", contactPhone: "416-555-0100", contactEmail: "me@example.test", published: true }, db);
      return sqlite.prepare("SELECT 1 FROM trusted_lists WHERE contact_phone='416-555-0100' AND contact_email='me@example.test'").get();
    })).toEqual(onOnlyWhilePaidOrRetried);
  });
});
