import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * "Trade Pro also makes this a followed link", on the live server: the real
 * sign-up, checkout, daily job, public pages and member's card, against the
 * live schema. Sign-up there approves a company at once and writes no approval
 * date, so the 14 days never started for anyone who joined after the move to
 * D1 (Nov 27, 2026), and a member who paid kept a nofollow link.
 */
vi.mock("server-only", () => ({}));
const h = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("../../src/lib/d1/http-binding", () => ({ vpsAppDatabase: () => h.db }));
vi.mock("../../src/lib/links/clicks", () => ({ getOrgClickStats: async () => null }));
vi.mock("../../src/i18n/link", () => ({ default: () => null }));
vi.mock("../../src/i18n/server", async () => {
  const { getDictionary } = await import("../../src/i18n/dictionaries");
  return { getT: (ns: string) => (getDictionary("en") as unknown as Record<string, unknown>)[ns] };
});

import { WebsiteLinkCard } from "../../src/components/dashboard/website-link-card";
import type { D1Binding, D1Statement } from "../../src/lib/d1/contracts";
import { getVendor } from "../../src/lib/data/directory";
import { FOUNDING } from "../../src/lib/founding/config";
import { getOrgLinkOrg } from "../../src/lib/links/data";
import { REL_EARNED, REL_UNEARNED, websiteLink } from "../../src/lib/links/policy";
import { syncD1LinkSignals } from "../../src/lib/links/sync";
import { completeCustomerOnboarding } from "../../workers/d1-api/customer-onboarding";
import { readCustomerSession } from "../../workers/d1-api/customer-session";
import { applyFoundingCheckout } from "../../workers/d1-api/stripe-founding";
import { applyPaidTradeCheckout } from "../../workers/d1-api/stripe-subscription";

type Company = { id: string; slug: string; user: string; site: string };

const secret = "billing-gateway-local-fixture-key-32-characters";
const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();

let app: DatabaseSync;
let binding: D1Binding;
let events = 0;
let pro: Company, lifetime: Company, free: Company, young: Company, cleared: Company, suspended: Company;

function d1(db: DatabaseSync): D1Binding {
  const prepare = (sql: string, values: (string | number | null)[] = []): D1Statement => ({
    bind: (...bound) => prepare(sql, bound),
    first: async <T>() => (db.prepare(sql).get(...values) ?? null) as T | null,
    all: async <T>() => {
      const results = db.prepare(sql).all(...values) as T[];
      return { success: true, results, meta: { changes: Number(db.prepare("SELECT changes() AS n").get()?.n) } };
    },
    run: async () => ({ success: true, results: [], meta: { changes: Number(db.prepare(sql).run(...values).changes) } }),
  });
  return { prepare, batch: async <T>(list: D1Statement[]) => Promise.all(list.map((s) => s.all<T>())) };
}

/** A company that joined through the live sign-up `joined` days ago. */
async function signUp(name: string, joined: number, publicContactVisibility = "show_contact"): Promise<Company> {
  const user = crypto.randomUUID();
  const host = `${name.toLowerCase().replace(" ", "-")}.example`;
  app.prepare("INSERT INTO _auth_users VALUES(?)").run(user);
  app.prepare("INSERT INTO users_profile(id,email,primary_role) VALUES(?,?,'trade')").run(user, `owner@${host}`);
  expect(await completeCustomerOnboarding(binding, user, {
    lang: "en", marketing: false, browsing: false, buyerKind: null, acknowledged: [],
    company: {
      name, website: `https://${host}/`, email: `owner@${host}`, city: "Toronto", province: "Ontario",
      publicContactVisibility, categories: ["roofing"], regions: ["toronto"],
    },
  })).toEqual({ ok: true, alreadyComplete: false });
  const org = app.prepare(`SELECT o.id,o.slug,o.profile_status,o.approved_at FROM organizations o
    JOIN organization_members m ON m.organization_id=o.id WHERE m.user_id=?`).get(user) as Record<string, string>;
  expect(org).toMatchObject({ profile_status: "approved", approved_at: null });
  app.prepare("UPDATE organizations SET created_at=? WHERE id=?").run(daysAgo(joined), org.id);
  return { id: org.id, slug: org.slug, user, site: `https://${host}/` };
}

const checkout = (body: object) => new Request("https://billing-fixtures.test/", {
  method: "POST", headers: { "content-type": "application/json", "x-pmrfp-stripe-gateway": secret }, body: JSON.stringify(body),
});

async function buyTradePro({ id, user }: Company) {
  const n = ++events;
  expect(await applyPaidTradeCheckout(checkout({
    eventId: `evt_${n}`, organizationId: id, userId: user, subscriptionId: `sub_${n}`, customerId: `cus_${n}`,
    priceId: "price_fixtureMonthly", periodEnd: daysAgo(-30),
  }), { APP_DB: binding, STRIPE_BILLING_GATEWAY_SECRET: secret, STRIPE_PRICE_TRADE_PRO_MONTHLY: "price_fixtureMonthly" }))
    .toMatchObject({ applied: true });
}

async function buyFounding({ id, user }: Company) {
  const n = ++events;
  expect(await applyFoundingCheckout(checkout({
    eventId: `evt_${n}`, checkoutId: `cs_live_${n}`, organizationId: id, userId: user, customerId: null,
    amount: FOUNDING.priceCad, currency: "CAD",
  }), { APP_DB: binding, STRIPE_BILLING_GATEWAY_SECRET: secret })).toMatchObject({ applied: true });
}

/** The member's own card, from their real session. */
async function card({ user }: Company) {
  const { organization, paid } = await readCustomerSession(binding, user);
  if (!organization) throw new Error("Missing fixture company");
  return renderToStaticMarkup(await WebsiteLinkCard({ org: organization, lang: "en", paid: Boolean(paid) }));
}

beforeEach(async () => {
  vi.stubEnv("PMRFP_VPS_LIVE_AUTH", "enabled");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");
  app = new DatabaseSync(":memory:");
  app.exec(readFileSync("d1/production-staging-copy-2026-11-05.sql", "utf8"));
  app.exec(readFileSync("deploy/vps/customer-app-authority.sql", "utf8"));
  app.exec(readFileSync("deploy/vps/company-media.sql", "utf8"));
  app.exec(`INSERT INTO _customer_app_authority VALUES(1,'native-v1');
    CREATE TABLE _billing_authority(id INTEGER PRIMARY KEY, mode TEXT NOT NULL);
    INSERT INTO _billing_authority VALUES(1,'d1-authoritative-v1');
    INSERT INTO trade_categories(id,name,slug) VALUES('roofing','Roofing','roofing');
    INSERT INTO regions(id,name,slug) VALUES('toronto','Toronto','toronto');`);
  h.db = binding = d1(app);

  pro = await signUp("Monthly Roofing", 15);
  lifetime = await signUp("Lifetime Paving", 15);
  free = await signUp("Freebie Plumbing", 15);
  young = await signUp("Newcomer Glazing", 5);
  cleared = await signUp("Cleared Masonry", 40);
  suspended = await signUp("Suspended Painting", 15);
  for (const company of [pro, young, cleared, suspended]) await buyTradePro(company);
  await buyFounding(lifetime);
  // An admin approved this one 5 days ago: with a real approval date, the 14 days run from there.
  app.prepare("UPDATE organizations SET approved_at=? WHERE id=?").run(daysAgo(5), cleared.id);
  app.prepare("UPDATE organizations SET profile_status='suspended' WHERE id=?").run(suspended.id);
  await syncD1LinkSignals(binding);
});
afterEach(() => {
  vi.unstubAllEnvs();
  app.close();
});

describe("the followed link a paying member is promised, for companies that signed up on the live server", () => {
  it("the daily job gives it to Trade Pro and Founding 500 members after 14 days, and to nobody else", () => {
    const earned = app.prepare("SELECT slug FROM organizations WHERE link_earned_at IS NOT NULL").all().map((row) => row.slug);
    expect(earned.sort()).toEqual([lifetime.slug, pro.slug].sort());
    // The date is read, never filled in: the new-member emails go out by approved_at.
    expect(app.prepare("SELECT slug FROM organizations WHERE approved_at IS NOT NULL").all()).toEqual([{ slug: cleared.slug }]);
  });

  it("their directory profile links straight to their website; the others go through /out, nofollow", async () => {
    const link = async ({ slug }: Company) => {
      const v = await getVendor(slug);
      return v && websiteLink({ ...v.link, website: v.website, slug: v.slug });
    };
    for (const company of [pro, lifetime]) expect(await link(company), company.slug).toMatchObject({ href: company.site, rel: REL_EARNED });
    for (const company of [free, young, cleared]) {
      expect(await link(company), company.slug).toMatchObject({ href: `/out/${company.slug}`, rel: REL_UNEARNED });
    }
    // Suspended: no public profile at all.
    expect(await link(suspended)).toBeNull();
  });

  it("the jobs and contract-winner pages give the same answer", async () => {
    const rel = async ({ slug }: Company) => {
      const org = await getOrgLinkOrg(slug);
      return org && websiteLink(org)?.rel;
    };
    for (const company of [pro, lifetime]) expect(await rel(company), company.slug).toBe(REL_EARNED);
    for (const company of [free, young, cleared]) expect(await rel(company), company.slug).toBe(REL_UNEARNED);
    expect(await rel(suspended)).toBeNull();
  });

  it("the member's own card says so, and counts the days for one still waiting", async () => {
    for (const company of [pro, lifetime]) expect(await card(company), company.slug).toContain('data-status="followed"');
    for (const company of [free, young, cleared, suspended]) expect(await card(company), company.slug).toContain('data-status="nofollow"');
    for (const company of [young, cleared]) expect(await card(company), company.slug).toContain("Your profile has been live 5 of 14 days.");
  });

  it("a paying member who keeps the contact setting sign-up starts with: no link on the page, and the card says it is hidden", async () => {
    const quiet = await signUp("Quiet Flooring", 15, "request_intro");
    await buyTradePro(quiet);
    await syncD1LinkSignals(binding);
    // The link is earned all the same: only the setting keeps it off the page.
    expect(app.prepare("SELECT link_earned_at FROM organizations WHERE id=?").get(quiet.id)?.link_earned_at).toBeTruthy();
    const page = await getVendor(quiet.slug);
    expect(page).toMatchObject({ slug: quiet.slug, contactVisibility: "request_intro" });
    expect(page?.website).toBeFalsy();
    expect(await card(quiet)).toContain('data-status="hidden"');
  });
});
