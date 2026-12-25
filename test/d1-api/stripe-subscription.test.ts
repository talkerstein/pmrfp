import Stripe from "stripe";
import { deliverD1Billing, rehearseD1TradeCheckout } from "../../src/lib/stripe/d1-rehearsal";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { D1Binding, D1Statement } from "../../src/lib/d1/contracts";
import { handleCustomerAuth } from "../../workers/d1-api/customer-auth";
import { readCustomerSession } from "../../workers/d1-api/customer-session";
import { canStartPlan } from "../../workers/d1-api/stripe-subscription";
import rehearsalWorker from "../../workers/d1-api/stripe-rehearsal";
import { sendSpotlightCheckoutEmails } from "../../src/lib/spotlight/delivery";
import { sendSubscriptionCheckoutUpdates, syncSubscriptionContact } from "../../src/lib/stripe/subscription-delivery";

vi.mock("../../src/lib/spotlight/delivery", () => ({ sendSpotlightCheckoutEmails: vi.fn() }));
vi.mock("../../src/lib/stripe/subscription-delivery", () => ({ sendSubscriptionCheckoutUpdates: vi.fn(), syncSubscriptionContact: vi.fn() }));

const userId = "5da718a5-f971-4944-a61b-8734c0767d29";
const organizationId = "0edfcabe-6f55-43d2-aab7-f9ab454c90f4";
const origin = "https://billing-fixtures.test";
const secret = "billing-gateway-local-fixture-key-32-characters";
let db: DatabaseSync;
let binding: D1Binding;

beforeEach(() => {
  db = new DatabaseSync(":memory:");
  db.exec(readFileSync("d1/production-staging-copy-2026-11-05.sql", "utf8"));
  db.prepare("INSERT INTO _auth_users VALUES(?)").run(userId);
  db.prepare("INSERT INTO users_profile(id,email,primary_role) VALUES(?,?,'trade')")
    .run(userId, "billing@example.invalid");
  db.prepare("INSERT INTO organizations(id,name,slug) VALUES(?,?,?)")
    .run(organizationId, "Local company", "local-company");
  db.prepare("INSERT INTO organization_members(id,organization_id,user_id,role) VALUES('local',?,?,'owner')")
    .run(organizationId, userId);

  const prepare = (sql: string, args: (number | string | null)[] = []): D1Statement => ({
    bind: (...values) => prepare(sql, values),
    first: async <T>() => (db.prepare(sql).get(...args) ?? null) as T | null,
    all: async <T>() => {
      const rows = db.prepare(sql).all(...args) as T[];
      return { success: true, results: rows, meta: { changes: Number(db.prepare("SELECT changes() AS count").get()?.count) } };
    },
    run: async () => ({ success: true, results: [], meta: { changes: Number(db.prepare(sql).run(...args).changes) } }),
  });
  binding = {
    prepare,
    batch: async <T>(statements: D1Statement[]) => {
      db.exec("BEGIN");
      try {
        const results = [];
        for (const statement of statements) results.push(await statement.all<T>());
        db.exec("COMMIT");
        return results;
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
  };
});
afterEach(() => db.close());

const activateAuthority = () => db.exec(`
  CREATE TABLE _billing_authority(id INTEGER PRIMARY KEY, mode TEXT NOT NULL);
  INSERT INTO _billing_authority VALUES(1,'d1-authoritative-v1');
`);

function checkout(overrides: object = {}, mode = "customer-native", key = secret) {
  const payload = {
    eventId: "evt_fixture1", userId, organizationId, subscriptionId: "sub_fixture1",
    customerId: "cus_fixture1", priceId: "price_fixtureMonthly",
    periodEnd: new Date(Date.now() + 86400000).toISOString(), ...overrides,
  };
  return handleCustomerAuth(new Request(origin + "/v1/billing/paid-trade-checkout", {
    method: "POST", headers: { "content-type": "application/json", "x-pmrfp-stripe-gateway": key },
    body: JSON.stringify(payload),
  }), {
    MODE: mode, AUTH_ORIGIN: origin, APP_DB: binding, AUTH_DB: binding,
    GATEWAY_SECRET: "", AUTH_SECRET: "",
    STRIPE_BILLING_GATEWAY_SECRET: secret, STRIPE_PRICE_TRADE_PRO_MONTHLY: "price_fixtureMonthly",
    STRIPE_PRICE_REALTOR_ANNUAL: "price_fixtureRealtor", STRIPE_PRICE_TRADE_PRO_ANNUAL_USD: "price_fixtureAnnualUsd",
  });
}

it("grants Founding Lifetime once and retains the prior recurring customer", async () => {
  const write = (eventId: string, checkoutId: string) => handleCustomerAuth(new Request(origin + "/v1/billing/founding-checkout", {
    method: "POST",
    headers: { "content-type": "application/json", "x-pmrfp-stripe-gateway": secret },
    body: JSON.stringify({ eventId, checkoutId, organizationId, userId, customerId: null, amount: 250, currency: "CAD" }),
  }), { MODE: "customer-native", AUTH_ORIGIN: origin, APP_DB: binding, AUTH_DB: binding,
    GATEWAY_SECRET: "", AUTH_SECRET: "", STRIPE_BILLING_GATEWAY_SECRET: secret });

  db.prepare("INSERT INTO subscriptions(id,organization_id,status,stripe_subscription_id,stripe_customer_id) VALUES('fixture',?,'active','sub_prior','cus_prior')")
    .run(organizationId);
  expect((await write("evt_founding", "cs_live_founding")).status).toBe(503);
  activateAuthority();
  expect(await (await write("evt_founding", "cs_live_founding")).json()).toMatchObject({
    applied: true, duplicate: false, secondPurchase: false, previousSubscription: "sub_prior", sold: 1,
  });
  expect(db.prepare("SELECT stripe_subscription_id,stripe_customer_id,CAST(amount AS REAL) AS amount,tier,status FROM subscriptions").get())
    .toEqual({ stripe_subscription_id: "lifetime_cs_live_founding", stripe_customer_id: "cus_prior", amount: 250, tier: "pro", status: "active" });
  expect(await (await write("evt_founding", "cs_live_founding")).json()).toMatchObject({ applied: false, duplicate: true });
  expect(await (await write("evt_second", "cs_live_second")).json()).toMatchObject({ applied: false, duplicate: false, secondPurchase: true });
  expect(db.prepare("SELECT stripe_subscription_id AS id FROM subscriptions").get()?.id).toBe("lifetime_cs_live_founding");
});

it("keeps staging read-only and requires the dedicated gateway key and billing authority", async () => {
  expect((await checkout({}, "customer-staging")).status).toBe(404);
  expect((await checkout({}, "customer-native", "wrong")).status).toBe(401);
  expect((await checkout()).status).toBe(503);
  expect(db.prepare("SELECT count(*) AS count FROM subscriptions").get()?.count).toBe(0);
});

it("atomically grants Trade Pro once and exposes it through the existing session reader", async () => {
  activateAuthority();
  expect((await readCustomerSession(binding, userId)).hasTradeAccess).toBe(false);
  expect(await (await checkout()).json()).toEqual({ applied: true, duplicate: false });
  expect((await readCustomerSession(binding, userId)).hasTradeAccess).toBe(true);
  expect(await (await checkout()).json()).toEqual({ applied: false, duplicate: true });
  expect(db.prepare("SELECT count(*) AS count FROM stripe_webhook_events").get()?.count).toBe(1);
});

it("records a U.S. checkout in USD at the U.S. price, and a Canadian one in CAD", async () => {
  activateAuthority();
  expect(await (await checkout()).json()).toEqual({ applied: true, duplicate: false });
  expect(db.prepare("SELECT currency,CAST(amount AS REAL) AS amount FROM subscriptions").get())
    .toEqual({ currency: "CAD", amount: 29 });
  db.exec("DELETE FROM subscriptions; DELETE FROM stripe_webhook_events;");
  expect(await (await checkout({ eventId: "evt_fixtureUsd", priceId: "price_fixtureAnnualUsd" })).json())
    .toEqual({ applied: true, duplicate: false });
  expect(db.prepare("SELECT tier,currency,CAST(amount AS REAL) AS amount FROM subscriptions").get())
    .toEqual({ tier: "pro", currency: "USD", amount: 249 });
  expect((await readCustomerSession(binding, userId)).hasTradeAccess).toBe(true);
});

it("rejects an unrelated price and rolls back the grant if receipt persistence fails", async () => {
  activateAuthority();
  expect((await checkout({ priceId: "price_unrelated" })).status).toBe(400);
  db.exec(`CREATE TRIGGER reject_receipt BEFORE INSERT ON stripe_webhook_events
    BEGIN SELECT RAISE(ABORT, 'fixture receipt failure'); END;`);
  expect((await checkout()).status).toBe(503);
  expect((await readCustomerSession(binding, userId)).hasTradeAccess).toBe(false);
});

it("preserves lifetime access and does not replace a different active Stripe subscription", async () => {
  activateAuthority();
  db.prepare("INSERT INTO subscriptions(id,organization_id,status,stripe_subscription_id) VALUES('fixture',?,'active','sub_prior')")
    .run(organizationId);
  expect((await checkout()).status).toBe(503);
  expect(db.prepare("SELECT stripe_subscription_id AS id FROM subscriptions").get()?.id).toBe("sub_prior");
  expect(db.prepare("SELECT count(*) AS count FROM stripe_webhook_events").get()?.count).toBe(0);
  db.exec("UPDATE subscriptions SET stripe_subscription_id='lifetime_previous'");
  expect(await (await checkout()).json()).toEqual({ applied: false, duplicate: false });
  expect(db.prepare("SELECT stripe_subscription_id AS id FROM subscriptions").get()?.id).toBe("lifetime_previous");
});

/** The signed-in write for a renewal, a failed payment or a cancellation. */
function subscriptionState(overrides: object = {}) {
  return handleCustomerAuth(new Request(origin + "/v1/billing/subscription-state", {
    method: "POST", headers: { "content-type": "application/json", "x-pmrfp-stripe-gateway": secret },
    body: JSON.stringify({
      eventId: "evt_state1", organizationId, userId, subscriptionId: "sub_fixture1", customerId: "cus_fixture1",
      priceId: "price_fixtureMonthly", periodEnd: new Date(Date.now() + 86400000).toISOString(),
      observedEventTime: 100, status: "canceled", cancelAtPeriodEnd: false, ...overrides,
    }),
  }), {
    MODE: "customer-native", AUTH_ORIGIN: origin, APP_DB: binding, AUTH_DB: binding,
    GATEWAY_SECRET: "", AUTH_SECRET: "", STRIPE_BILLING_GATEWAY_SECRET: secret,
    STRIPE_PRICE_TRADE_PRO_MONTHLY: "price_fixtureMonthly", STRIPE_PRICE_REALTOR_ANNUAL: "price_fixtureRealtor",
  });
}
const company = () => db.prepare("SELECT status,profile_status FROM organizations WHERE id=?").get(organizationId);
const plan = () => db.prepare("SELECT status,stripe_subscription_id AS id FROM subscriptions").get();

describe("a member who cancels", () => {
  beforeEach(() => {
    activateAuthority();
    db.exec(readFileSync("deploy/vps/stripe-subscription-state.sql", "utf8"));
    db.exec("UPDATE organizations SET profile_status='approved'");
  });

  it("goes back to the free listing: Pro ends, the company stays", async () => {
    await checkout();
    expect(await (await subscriptionState()).json()).toMatchObject({ applied: true, duplicate: false });
    expect(plan()).toEqual({ status: "canceled", id: "sub_fixture1" });
    expect(company()).toEqual({ status: "active", profile_status: "approved" });
    const session = await readCustomerSession(binding, userId);
    expect(session.hasTradeAccess).toBe(false);
    expect(session.organization?.id).toBe(organizationId);
  });

  it("does not keep the paid extras for free: the Featured spot (even after moving down to Pro) or the followed link", async () => {
    const extras = () => db.prepare("SELECT featured,link_paid FROM organizations").get();
    await checkout();
    db.exec("UPDATE organizations SET featured=1,link_paid=1");
    await subscriptionState({ eventId: "evt_renewal", status: "active", cancelAtPeriodEnd: true });
    expect(extras()).toEqual({ featured: 1, link_paid: 1 });
    await subscriptionState({ observedEventTime: 200 });
    expect(plan()?.status).toBe("canceled");
    expect(extras()).toEqual({ featured: 0, link_paid: 0 });
  });

  it("gets Pro back by paying again, and a late event of the old plan changes nothing", async () => {
    const leaving = () => db.prepare("SELECT cancel_at_period_end FROM subscriptions").get()?.cancel_at_period_end;
    await checkout();
    await subscriptionState({ eventId: "evt_asked", status: "active", cancelAtPeriodEnd: true });
    await checkout({ eventId: "evt_sameCheckoutLate" });
    expect(leaving()).toBe(1); // they did ask to leave: a late copy of their first checkout does not undo it
    await subscriptionState({ cancelAtPeriodEnd: true });
    expect(await (await checkout({ eventId: "evt_back", subscriptionId: "sub_back", customerId: "cus_back" })).json())
      .toEqual({ applied: true, duplicate: false });
    const followedLink = () => db.prepare("SELECT link_paid FROM organizations").get()?.link_paid;
    expect(plan()).toEqual({ status: "active", id: "sub_back" });
    expect(leaving()).toBe(0);
    expect(followedLink()).toBe(1);
    expect((await readCustomerSession(binding, userId)).hasTradeAccess).toBe(true);
    expect(await (await subscriptionState({ eventId: "evt_lateOld", observedEventTime: 900 })).json())
      .toMatchObject({ applied: false });
    expect(plan()).toEqual({ status: "active", id: "sub_back" });
    expect(followedLink()).toBe(1);
    expect(company()).toEqual({ status: "active", profile_status: "approved" });
    expect((await readCustomerSession(binding, userId)).hasTradeAccess).toBe(true);
  });

  it("is brought back by paying again if the old rule had hidden the company", async () => {
    await checkout();
    await subscriptionState();
    // What a cancellation did until Dec 24, 2026. After a move from Featured down to Pro it left the Featured flag on.
    db.exec("UPDATE organizations SET status='suspended',featured=1");
    const back = { eventId: "evt_back", subscriptionId: "sub_back", customerId: "cus_back" };
    expect(await (await checkout(back)).json()).toEqual({ applied: true, duplicate: false });
    expect(company()).toEqual({ status: "active", profile_status: "approved" });
    expect(db.prepare("SELECT featured FROM organizations").get()?.featured).toBe(0); // Pro does not buy that spot
    expect((await readCustomerSession(binding, userId)).hasTradeAccess).toBe(true);
    expect(await (await checkout(back)).json()).toEqual({ applied: false, duplicate: true });
  });

  it("does not get round an admin's ban by paying again: Pro starts, the listing stays off", async () => {
    await checkout();
    await subscriptionState();
    db.exec("UPDATE organizations SET profile_status='suspended'");
    await checkout({ eventId: "evt_back", subscriptionId: "sub_back", customerId: "cus_back" });
    expect(plan()).toEqual({ status: "active", id: "sub_back" });
    expect(company()).toEqual({ status: "active", profile_status: "suspended" });
  });

  it("stays hidden if an admin banned it too: status is what keeps its project pages off the site", async () => {
    await checkout();
    await subscriptionState();
    db.exec("UPDATE organizations SET status='suspended',profile_status='suspended'");
    expect((await checkout({ eventId: "evt_back", subscriptionId: "sub_back", customerId: "cus_back" })).ok).toBe(false);
    expect(plan()).toEqual({ status: "canceled", id: "sub_fixture1" });
    expect(company()).toEqual({ status: "suspended", profile_status: "suspended" });
  });

  it("is not brought back by a late checkout of the plan that already ended", async () => {
    await checkout();
    await subscriptionState();
    db.exec("UPDATE organizations SET status='suspended'");
    expect(await (await checkout({ eventId: "evt_lateCheckout" })).json()).toEqual({ applied: false, duplicate: false });
    expect(plan()).toEqual({ status: "canceled", id: "sub_fixture1" });
    expect(company()?.status).toBe("suspended");
  });
});

describe("a member whose card fails", () => {
  let messages = 0;
  const stripeSays = async (status: string) => {
    messages++;
    expect((await (await subscriptionState({ eventId: `evt_message${messages}`, observedEventTime: 100 + messages, status })).json()).applied).toBe(true);
  };
  const hasPro = async () => (await readCustomerSession(binding, userId)).hasTradeAccess;
  /** Moves the clock: the row was last changed this many days ago. */
  const daysPass = (days: number) => db.prepare("UPDATE subscriptions SET updated_at=?").run(new Date(Date.now() - days * 86400000).toISOString());
  beforeEach(async () => {
    activateAuthority();
    db.exec(readFileSync("deploy/vps/stripe-subscription-state.sql", "utf8"));
    await checkout();
  });

  it("keeps Pro while Stripe tries it again, until Stripe gives up", async () => {
    for (const end of ["unpaid", "canceled"]) {
      await stripeSays("past_due");
      expect(await hasPro()).toBe(true);
      await stripeSays(end);
      expect(await hasPro()).toBe(false);
      if (end === "unpaid") await stripeSays("active");
    }
  });

  it("keeps it for a month at most, counted from the first failed try", async () => {
    await stripeSays("past_due");
    daysPass(20);
    await stripeSays("past_due"); // the next try fails too
    const since = db.prepare("SELECT julianday('now')-julianday(updated_at) AS days FROM subscriptions").get()?.days;
    expect(Math.round(Number(since))).toBe(20);
    expect(await hasPro()).toBe(true);
    daysPass(32); // Stripe can be set to leave a plan past due for good
    await stripeSays("past_due");
    expect(await hasPro()).toBe(false);
  });

  it("gets a new month if a card fails again after they paid", async () => {
    await stripeSays("past_due");
    daysPass(32);
    expect(await hasPro()).toBe(false);
    await stripeSays("active");
    expect(await hasPro()).toBe(true);
    daysPass(300);
    await stripeSays("past_due");
    expect(await hasPro()).toBe(true);
  });
});

/**
 * Stripe takes the money first and the write comes after. So the checkout asks the writer's own
 * question before it opens (lib/billing/checkout): a card is never charged for a plan that cannot start.
 */
describe("the checkout and the billing writer agree on who can start a plan", () => {
  const row = (status: string, id: string | null) => db.prepare(
    "INSERT INTO subscriptions(id,organization_id,status,stripe_subscription_id,tier) VALUES('fixture',?,?,?,'pro')",
  ).run(organizationId, status, id);
  const cases: [name: string, starts: boolean, arrange: () => void][] = [
    ["a company that never paid", true, () => {}],
    ["a company whose plan ended", true, () => row("canceled", "sub_old")],
    ["a company the old cancel rule hid", true, () => { row("canceled", "sub_old"); db.exec("UPDATE organizations SET status='suspended'"); }],
    ["a company given Pro for free by an admin", true, () => row("comped", null)],
    ["a company an admin banned (its listing stays off)", true, () => db.exec("UPDATE organizations SET profile_status='suspended'")],
    ["a company an admin banned, hidden by the old cancel rule too", false, () => { row("canceled", "sub_old"); db.exec("UPDATE organizations SET status='suspended',profile_status='suspended'"); }],
    ["a hidden company with no ended plan", false, () => db.exec("UPDATE organizations SET status='suspended'")],
    ["a company merged into another", false, () => { row("canceled", "sub_old"); db.exec("UPDATE organizations SET status='deleted'"); }],
    ["a sample company", false, () => db.exec("UPDATE organizations SET is_demo=1")],
    ["a property manager's company", false, () => db.exec("UPDATE organizations SET organization_type='property_manager'")],
    ["a suspended person", false, () => db.exec("UPDATE users_profile SET status='suspended'")],
    ["someone who left the company", false, () => db.exec("DELETE FROM organization_members")],
    ["a member who is already paying", false, () => row("active", "sub_other")],
    ["a member with an unpaid plan", false, () => row("unpaid", "sub_other")],
    ["a Founding member, paid once for life", false, () => row("active", "lifetime_cs_live_founding")],
  ];
  it.each(cases)("%s", async (_name, starts, arrange) => {
    activateAuthority();
    arrange();
    expect(await canStartPlan(binding, { organizationId, userId, tier: "pro" })).toBe(starts);
    const written = await checkout();
    expect(written.ok && (await written.json()).applied).toBe(starts);
    if (starts) expect((await readCustomerSession(binding, userId)).hasTradeAccess).toBe(true);
  });

  it("Realtor Pro is for buyers, never for a trade", async () => {
    activateAuthority();
    expect(await canStartPlan(binding, { organizationId, userId, tier: "realtor" })).toBe(false);
    db.exec("UPDATE organizations SET organization_type='property_manager'");
    expect(await canStartPlan(binding, { organizationId, userId, tier: "realtor" })).toBe(true);
  });
});

it("records Realtor Pro for a buyer without granting Trade Pro", async () => {
  activateAuthority();
  expect((await checkout({ priceId: "price_fixtureRealtor" })).status).toBe(503);
  db.prepare("UPDATE organizations SET organization_type='property_manager' WHERE id=?").run(organizationId);
  expect(await (await checkout({ priceId: "price_fixtureRealtor" })).json()).toEqual({ applied: true, duplicate: false });
  expect(db.prepare("SELECT tier FROM subscriptions").get()?.tier).toBe("realtor");
  expect((await readCustomerSession(binding, userId)).hasTradeAccess).toBe(false);
});


it("verifies a signed sandbox checkout and delivers it to the D1 activation route", async () => {
  activateAuthority();
  const workerEnv = {
    MODE: "stripe-fixtures-only", APP_DB: binding, STRIPE_BILLING_GATEWAY_SECRET: secret,
    STRIPE_PRICE_TRADE_PRO_MONTHLY: "price_fixtureMonthly",
  };
  const status = () => rehearsalWorker.fetch(new Request(origin + "/v1/billing/rehearsal/status", {
    headers: { "x-pmrfp-stripe-gateway": secret },
  }), workerEnv);
  expect((await status()).status).toBe(503);
  db.exec(`CREATE TABLE _billing_rehearsal(id INTEGER PRIMARY KEY, mode TEXT NOT NULL);
    INSERT INTO _billing_rehearsal VALUES(1,'stripe-fixtures-only');`);
  db.exec(readFileSync("deploy/vps/stripe-subscription-state.sql", "utf8"));
  const signing = "whsec_local_fixture";
  const key = "sk_test_local_fixture";
  let subscriptionStatus = "active";
  let cancelAtPeriodEnd = false;
  const stripe = Object.assign(new Stripe(key), {
    subscriptions: { retrieve: async () => ({
      id: "sub_fixture1", livemode: false, status: subscriptionStatus, customer: "cus_fixture1",
      cancel_at_period_end: cancelAtPeriodEnd,
      metadata: { organization_id: organizationId, user_id: userId },
      items: { data: [{ current_period_end: Math.floor(Date.now() / 1000) + 86400,
        price: { id: "price_fixtureMonthly", currency: "cad" } }] },
    }) },
  });
  const env = {
    STRIPE_SECRET_KEY: key, STRIPE_WEBHOOK_SECRET: signing, STRIPE_PRICE_TRADE_PRO_MONTHLY: "price_fixtureMonthly",
    PMRFP_STRIPE_BILLING_GATEWAY_SECRET: secret, PMRFP_STRIPE_BILLING_GATEWAY_URL: origin,
  };
  const deliver = (async (url: URL, init: RequestInit) =>
    rehearsalWorker.fetch(new Request(url, init), workerEnv)) as typeof fetch;
  const payload = JSON.stringify({
    id: "evt_fixtureSigned", object: "event", type: "checkout.session.completed", livemode: false,
    data: { object: { mode: "subscription", payment_status: "paid", subscription: "sub_fixture1",
      customer: "cus_fixture1", metadata: { plan: "pro", organization_id: organizationId, user_id: userId } } },
  });
  const signature = stripe.webhooks.generateTestHeaderString({ payload, secret: signing });
  const otherUser = await rehearsalWorker.fetch(new Request(origin + "/v1/billing/paid-trade-checkout", {
    method: "POST", headers: { "content-type": "application/json", "x-pmrfp-stripe-gateway": secret },
    body: JSON.stringify({ userId: organizationId }),
  }), workerEnv);
  expect(await otherUser.json()).toEqual({ error: "fixture_user_required" });
  await expect(rehearseD1TradeCheckout(stripe, payload + " ", signature, env, deliver)).rejects.toThrow("invalid_signature");
  expect(await (await status()).json()).toEqual({ pro: false });
  expect(await rehearseD1TradeCheckout(stripe, payload, signature, env, deliver))
    .toEqual({ received: true, applied: true, duplicate: false });
  expect(await (await status()).json()).toEqual({ pro: true });
  expect(await rehearseD1TradeCheckout(stripe, payload, signature, env, deliver))
    .toEqual({ received: true, applied: false, duplicate: true });

  const subscriptionEvent = (id: string, created: number, type = "customer.subscription.updated") => {
    const body = JSON.stringify({ id, created, type, livemode: false, data: { object: { id: "sub_fixture1" } } });
    return rehearseD1TradeCheckout(stripe, body, stripe.webhooks.generateTestHeaderString({ payload: body,
      secret: signing }), env, deliver);
  };
  cancelAtPeriodEnd = true;
  expect((await subscriptionEvent("evt_cancelScheduled", 200)).applied).toBe(true);
  expect(db.prepare("SELECT cancel_at_period_end FROM subscriptions").get()?.cancel_at_period_end).toBe(1);
  expect(await (await status()).json()).toEqual({ pro: true });
  cancelAtPeriodEnd = false;
  expect((await subscriptionEvent("evt_olderUpdate", 100)).applied).toBe(false);
  expect(db.prepare("SELECT cancel_at_period_end FROM subscriptions").get()?.cancel_at_period_end).toBe(1);
  subscriptionStatus = "canceled";
  expect((await subscriptionEvent("evt_canceled", 300, "customer.subscription.deleted")).applied).toBe(true);
  expect(await (await status()).json()).toEqual({ pro: false });
  expect((await subscriptionEvent("evt_canceled", 300, "customer.subscription.deleted")).duplicate).toBe(true);
  subscriptionStatus = "active";
  expect((await subscriptionEvent("evt_lateActive", 400)).applied).toBe(false);
  expect(await (await status()).json()).toEqual({ pro: false });
});

it("handles signed recurring events inside the VPS process and writes authoritative D1 receipts atomically", async () => {
  const signing = "whsec_live_fixture";
  const key = "rk_live_fixture";
  let subscriptionStatus = "active";
  let priceId = "price_fixtureMonthly";
  let priceCurrency = "cad";
  const stripe = Object.assign(new Stripe(key), {
    subscriptions: { retrieve: async () => ({
      id: "sub_fixture1", livemode: true, status: subscriptionStatus, cancel_at_period_end: false,
      customer: "cus_fixture1", metadata: { organization_id: organizationId, user_id: userId },
      items: { data: [{ current_period_end: Math.floor(Date.now() / 1000) + 86400,
        price: { id: priceId, currency: priceCurrency, unit_amount: 14900 } }] },
    }) },
  });
  const env = { STRIPE_SECRET_KEY: key, STRIPE_WEBHOOK_SECRET: signing,
    STRIPE_PRICE_TRADE_PRO_MONTHLY: "price_fixtureMonthly",
    STRIPE_PRICE_TRADE_PRO_ANNUAL_USD: "price_fixtureAnnualUsd",
    STRIPE_PRICE_FEATURED_ANNUAL: "price_fixtureFeatured",
    STRIPE_PRICE_SEO_ANNUAL: "price_fixtureSeo",
    PMRFP_STRIPE_BILLING_GATEWAY_SECRET: secret,
    PMRFP_VPS_CUSTOMER_ENGINE: "d1",
    PMRFP_CUSTOMER_AUTH_ORIGIN: origin,
    PMRFP_CUSTOMER_AUTH_GATEWAY_SECRET: "local-customer-gateway-unused-in-billing",
    PMRFP_CUSTOMER_AUTH_SESSION_SECRET: "local-customer-session-unused-in-billing",
    PMRFP_CLOUDFLARE_ACCOUNT_ID: "a".repeat(32),
    PMRFP_D1_AUTH_DATABASE_ID: userId,
    PMRFP_D1_APP_DATABASE_ID: organizationId,
    PMRFP_D1_RUNTIME_TOKEN: "local-billing-fixture-cloudflare-token",
  };
  const gateway: typeof fetch = async (input, init) => {
    const request = new Request(input, init);
    expect(request.url).toBe(`https://api.cloudflare.com/client/v4/accounts/${env.PMRFP_CLOUDFLARE_ACCOUNT_ID}/d1/database/${organizationId}/query`);
    expect(request.headers.get("authorization")).toBe(`Bearer ${env.PMRFP_D1_RUNTIME_TOKEN}`);
    expect(request.headers.get("stripe-signature")).toBeNull();
    type Query = { sql: string; params: (string | number | null)[] };
    const payload = await request.json() as Query | { batch: Query[] };
    const prepare = ({ sql, params }: Query) => binding.prepare(sql).bind(...params);
    try {
      const result = "batch" in payload
        ? await binding.batch(payload.batch.map(prepare)) : [await prepare(payload).all()];
      return Response.json({ success: true, result });
    } catch {
      return Response.json({ success: false }, { status: 400 });
    }
  };
  const send = (type: string, object: object, livemode = true, id = "evt_liveFixture") => {
    const body = JSON.stringify({ id, created: 300, type, livemode, data: { object } });
    const signature = stripe.webhooks.generateTestHeaderString({ payload: body, secret: signing });
    return deliverD1Billing(stripe, body, signature, { env, fetcher: gateway, live: true });
  };
  const session = { mode: "subscription", payment_status: "paid", subscription: "sub_fixture1",
    customer: "cus_fixture1", metadata: { plan: "pro", organization_id: organizationId, user_id: userId } };
  await expect(send("checkout.session.completed", session, false)).rejects.toThrow("incorrect_stripe_mode");
  await expect(send("checkout.session.completed", session)).rejects.toThrow("billing_write_failed");
  expect((await readCustomerSession(binding, userId)).hasTradeAccess).toBe(false);

  activateAuthority();
  db.exec(readFileSync("deploy/vps/stripe-subscription-state.sql", "utf8"));
  expect(await send("checkout.session.expired", { payment_status: "unpaid" }, true, "evt_unpaidExpiry"))
    .toEqual({ received: true, applied: false, duplicate: false });
  expect(await send("checkout.session.expired", { payment_status: "unpaid" }, true, "evt_unpaidExpiry"))
    .toEqual({ received: true, applied: false, duplicate: true });
  expect((await readCustomerSession(binding, userId)).hasTradeAccess).toBe(false);
  priceId = "price_otherProduct";
  await expect(send("checkout.session.completed", session)).rejects.toThrow("subscription_mismatch");
  // A USD charge on a CAD price, or a CAD charge on a USD price, is never granted.
  priceCurrency = "usd";
  await expect(send("checkout.session.completed", session)).rejects.toThrow("subscription_mismatch");
  priceId = "price_fixtureAnnualUsd";
  priceCurrency = "cad";
  await expect(send("checkout.session.completed", session)).rejects.toThrow("subscription_mismatch");
  priceId = "price_fixtureMonthly";
  expect((await send("checkout.session.completed", session)).applied).toBe(true);
  expect(db.prepare("SELECT profile_status FROM organizations").get()?.profile_status).toBe("approved");
  expect((await send("checkout.session.completed", session)).duplicate).toBe(true);
  expect(sendSubscriptionCheckoutUpdates).toHaveBeenCalledTimes(1);
  expect((await readCustomerSession(binding, userId)).hasTradeAccess).toBe(true);

  subscriptionStatus = "past_due";
  const invoice = { parent: { subscription_details: { subscription: "sub_fixture1" } } };
  expect((await send("invoice.payment_failed", invoice, true, "evt_failedPayment")).applied).toBe(true);
  expect(db.prepare("SELECT status FROM subscriptions").get()?.status).toBe("past_due");
  expect((await readCustomerSession(binding, userId)).hasTradeAccess).toBe(true); // Stripe is still trying the card
  subscriptionStatus = "active";
  expect((await send("invoice.paid", invoice, true, "evt_recoveredPayment")).applied).toBe(true);
  expect((await readCustomerSession(binding, userId)).hasTradeAccess).toBe(true);
  expect((await send("invoice.paid", invoice, true, "evt_recoveredPayment")).duplicate).toBe(true);

  // Moving to the U.S. annual price records USD at the U.S. amount; moving back records CAD.
  priceId = "price_fixtureAnnualUsd";
  priceCurrency = "usd";
  expect((await send("customer.subscription.updated", { id: "sub_fixture1" }, true, "evt_usdSwitch")).applied).toBe(true);
  expect(db.prepare("SELECT tier,currency,CAST(amount AS REAL) AS amount FROM subscriptions").get())
    .toEqual({ tier: "pro", currency: "USD", amount: 249 });
  expect((await readCustomerSession(binding, userId)).hasTradeAccess).toBe(true);
  priceCurrency = "cad";

  db.prepare("UPDATE organizations SET email='billing@example.invalid'").run();
  priceId = "price_fixtureFeatured";
  expect((await send("customer.subscription.updated", { id: "sub_fixture1" }, true, "evt_featuredUpgrade")).applied)
    .toBe(true);
  expect((await send("customer.subscription.updated", { id: "sub_fixture1" }, true, "evt_featuredUpgrade")).duplicate).toBe(true);
  expect(syncSubscriptionContact).toHaveBeenCalledTimes(1);
  expect(syncSubscriptionContact).toHaveBeenCalledWith(organizationId, "active", expect.objectContaining({ email: "billing@example.invalid" }));
  expect(db.prepare("SELECT tier,currency FROM subscriptions").get()).toEqual({ tier: "featured", currency: "CAD" });
  expect(db.prepare("SELECT featured FROM organizations").get()?.featured).toBe(1);
  // A failed payment takes the spot at once, though Trade Pro stays on. Billing tells the member so.
  subscriptionStatus = "past_due";
  await send("invoice.payment_failed", invoice, true, "evt_featuredFailed");
  expect(db.prepare("SELECT featured FROM organizations").get()?.featured).toBe(0);
  expect((await readCustomerSession(binding, userId)).hasTradeAccess).toBe(true);
  subscriptionStatus = "active";
  await send("invoice.paid", invoice, true, "evt_featuredRecovered");
  expect(db.prepare("SELECT featured FROM organizations").get()?.featured).toBe(1);
  subscriptionStatus = "canceled";
  expect((await send("customer.subscription.deleted", { id: "sub_fixture1" }, true, "evt_featuredCancelled")).applied)
    .toBe(true);
  expect(db.prepare("SELECT featured FROM organizations").get()?.featured).toBe(0);
  // Cancelling ends the paid plan, not the listing: "Your profile and saved tenders stay" (platformMoney.cancelNote).
  expect(db.prepare("SELECT status,profile_status FROM organizations").get()).toEqual({ status: "active", profile_status: "approved" });
  expect((await readCustomerSession(binding, userId)).hasTradeAccess).toBe(false);

  // Grandfathered SEO renewals retain directory-only access. Checkout stays closed.
  db.prepare("UPDATE subscriptions SET tier='seo', status='active', amount=99").run();
  subscriptionStatus = "active";
  priceId = "price_fixtureSeo";
  await expect(send("checkout.session.completed", { ...session, metadata: { ...session.metadata, plan: "seo" } },
    true, "evt_seoCheckout")).rejects.toThrow("subscription_mismatch");
  expect((await send("invoice.paid", invoice, true, "evt_seoRenewal")).applied).toBe(true);
  expect(db.prepare("SELECT tier,CAST(amount AS REAL) AS amount FROM subscriptions").get()).toEqual({ tier: "seo", amount: 149 });
  expect((await readCustomerSession(binding, userId)).hasTradeAccess).toBe(false);
});

it("turns Trade Pro on when a promotion code brings the checkout to $0, but not for a $0 trial or price", async () => {
  activateAuthority();
  db.exec(readFileSync("deploy/vps/stripe-subscription-state.sql", "utf8"));
  vi.mocked(sendSubscriptionCheckoutUpdates).mockClear();
  const signing = "whsec_live_comp_fixture";
  const key = "rk_live_comp_fixture";
  let subscriptionStatus = "trialing";
  const stripe = Object.assign(new Stripe(key), {
    subscriptions: { retrieve: async () => ({
      id: "sub_comp", livemode: true, status: subscriptionStatus, cancel_at_period_end: false,
      customer: "cus_comp", metadata: { organization_id: organizationId, user_id: userId },
      items: { data: [{ current_period_end: Math.floor(Date.now() / 1000) + 86400,
        price: { id: "price_fixtureMonthly", currency: "cad", unit_amount: 14900 } }] },
    }) },
  });
  const env = { STRIPE_SECRET_KEY: key, STRIPE_WEBHOOK_SECRET: signing,
    STRIPE_PRICE_TRADE_PRO_MONTHLY: "price_fixtureMonthly",
    PMRFP_STRIPE_BILLING_GATEWAY_SECRET: secret, PMRFP_STRIPE_BILLING_GATEWAY_URL: origin };
  const fetcher = ((url: URL, init: RequestInit) => handleCustomerAuth(new Request(url, init), {
    MODE: "customer-native", AUTH_ORIGIN: origin, APP_DB: binding, AUTH_DB: binding,
    GATEWAY_SECRET: "", AUTH_SECRET: "", STRIPE_BILLING_GATEWAY_SECRET: secret,
    STRIPE_PRICE_TRADE_PRO_MONTHLY: "price_fixtureMonthly",
  })) as typeof fetch;
  const send = (id: string, totals: object) => {
    const body = JSON.stringify({ id, created: 300, type: "checkout.session.completed", livemode: true, data: { object: {
      mode: "subscription", payment_status: "no_payment_required", subscription: "sub_comp", customer: "cus_comp",
      metadata: { plan: "pro", organization_id: organizationId, user_id: userId }, ...totals } } });
    const signature = stripe.webhooks.generateTestHeaderString({ payload: body, secret: signing });
    return deliverD1Billing(stripe, body, signature, { env, fetcher, live: true });
  };
  const comp = { amount_subtotal: 14900, amount_total: 0, total_details: { amount_discount: 14900 } };

  await expect(send("evt_zeroPrice", { amount_subtotal: 0, amount_total: 0, total_details: { amount_discount: 0 } }))
    .rejects.toThrow("unsupported_paid_checkout");
  await expect(send("evt_noTotals", {})).rejects.toThrow("unsupported_paid_checkout");
  await expect(send("evt_trial", comp)).rejects.toThrow("subscription_mismatch");
  expect((await readCustomerSession(binding, userId)).hasTradeAccess).toBe(false);
  expect(db.prepare("SELECT count(*) AS n FROM subscriptions").get()).toEqual({ n: 0 });

  subscriptionStatus = "active";
  expect(await send("evt_comp", comp)).toEqual({ received: true, applied: true, duplicate: false });
  expect((await send("evt_comp", comp)).duplicate).toBe(true);
  expect(db.prepare("SELECT tier,status FROM subscriptions").get()).toEqual({ tier: "pro", status: "active" });
  expect((await readCustomerSession(binding, userId)).hasTradeAccess).toBe(true);
  expect(sendSubscriptionCheckoutUpdates).toHaveBeenCalledTimes(1);
});

it("extends Marketplace placement once per paid checkout and rolls back when the receipt fails", async () => {
  db.exec(readFileSync("deploy/vps/stripe-marketplace-state.sql", "utf8"));
  const listingId = "2bdb408d-2bce-4a4d-b0c9-3e15dfcbf061";
  db.prepare(`INSERT INTO marketplace_listings(id,user_id,title,slug,category,condition,description,
    expires_at,featured_until) VALUES(?,?,'Fixture generator','fixture-generator','generators','used',
    'A locally seeded generator listing','2099-02-01','2099-01-01T00:00:00.000Z')`).run(listingId, userId);
  const featureEnds = () => db.prepare("SELECT featured_until FROM marketplace_listings")
    .get()?.featured_until;
  const signing = "whsec_live_marketplace_fixture";
  const key = "rk_live_marketplace_fixture";
  const stripe = new Stripe(key);
  let amount = 1900;
  let currency = "cad";
  stripe.checkout.sessions.listLineItems = (() => Promise.resolve({
    has_more: false, data: [{ price: { currency, unit_amount: amount }, quantity: 1, amount_discount: 0 }],
  })) as unknown as typeof stripe.checkout.sessions.listLineItems;
  const env = { STRIPE_SECRET_KEY: key, STRIPE_WEBHOOK_SECRET: signing,
    PMRFP_STRIPE_BILLING_GATEWAY_SECRET: secret, PMRFP_STRIPE_BILLING_GATEWAY_URL: origin };
  let mode = "customer-native";
  const gateway = (async (url: URL, init: RequestInit) => handleCustomerAuth(new Request(url, init), {
    MODE: mode, AUTH_ORIGIN: origin, APP_DB: binding, AUTH_DB: binding,
    GATEWAY_SECRET: "", AUTH_SECRET: "", STRIPE_BILLING_GATEWAY_SECRET: secret,
  })) as typeof fetch;
  const send = (event: string, checkout: string, owner = userId, paymentStatus = "paid",
    type = "checkout.session.completed") => {
    const body = JSON.stringify({ id: `evt_${event}`, type, livemode: true, data: {
      object: { id: `cs_live_${checkout}`, mode: "payment", payment_status: paymentStatus, currency: "inr",
        metadata: { product: "marketplace_featured", listing_id: listingId, user_id: owner } },
    } });
    const signature = stripe.webhooks.generateTestHeaderString({ payload: body, secret: signing });
    return deliverD1Billing(stripe, body, signature, { env, fetcher: gateway, live: true });
  };

  await expect(send("first", "first")).rejects.toThrow("billing_write_failed");
  activateAuthority();
  mode = "customer-staging";
  await expect(send("first", "first")).rejects.toThrow("billing_write_failed");
  mode = "customer-native";
  expect(await send("unpaid", "first", userId, "unpaid")).toEqual({ received: true, applied: false, duplicate: false });
  await expect(send("unpaidAsync", "first", userId, "unpaid", "checkout.session.async_payment_succeeded"))
    .rejects.toThrow("marketplace_checkout_unverified");
  amount = 1899;
  await expect(send("underprice", "underprice")).rejects.toThrow("marketplace_price_mismatch");
  amount = 1900;
  await expect(send("wrongOwner", "wrongOwner", organizationId)).rejects.toThrow("billing_write_failed");
  expect(featureEnds()).toBe("2099-01-01T00:00:00.000Z");
  expect(db.prepare("SELECT count(*) AS count FROM stripe_webhook_events").get()?.count).toBe(0);

  expect(await send("first", "first", userId, "paid", "checkout.session.async_payment_succeeded"))
    .toEqual({ received: true, applied: true, duplicate: false });
  expect((await send("first", "first")).duplicate).toBe(true);
  expect((await send("retry", "first")).duplicate).toBe(true);
  await expect(send("wrongOwner", "first", organizationId)).rejects.toThrow("billing_write_failed");
  expect(featureEnds()).toBe("2099-01-15T00:00:00.000Z");
  currency = "usd";
  amount = 1500;
  db.exec(`CREATE TRIGGER reject_receipt BEFORE INSERT ON stripe_webhook_events
    BEGIN SELECT RAISE(ABORT, 'fixture receipt failure'); END;`);
  await expect(send("second", "second")).rejects.toThrow("billing_write_failed");
  expect(featureEnds()).toBe("2099-01-15T00:00:00.000Z");
  expect(db.prepare("SELECT count(*) AS count FROM _billing_marketplace_checkouts").get()?.count).toBe(1);
  db.exec("DROP TRIGGER reject_receipt");
  expect((await send("second", "second")).applied).toBe(true);
  expect(featureEnds()).toBe("2099-01-29T00:00:00.000Z");
});

it("records a paid Spotlight once and suppresses emails on replays and unpaid events", async () => {
  db.exec(readFileSync("deploy/vps/stripe-marketplace-state.sql", "utf8"));
  activateAuthority();
  vi.mocked(sendSpotlightCheckoutEmails).mockClear();
  const signing = "whsec_live_spotlight_fixture";
  const key = "rk_live_spotlight_fixture";
  const stripe = new Stripe(key);
  let amount = 15900;
  stripe.checkout.sessions.listLineItems = (() => Promise.resolve({
    has_more: false, data: [{ price: { currency: "cad", unit_amount: amount }, quantity: 1, amount_discount: 0 }],
  })) as unknown as typeof stripe.checkout.sessions.listLineItems;
  const env = { STRIPE_SECRET_KEY: key, STRIPE_WEBHOOK_SECRET: signing,
    PMRFP_STRIPE_BILLING_GATEWAY_SECRET: secret, PMRFP_STRIPE_BILLING_GATEWAY_URL: origin };
  const fetcher = ((url: URL, init: RequestInit) => handleCustomerAuth(new Request(url, init), {
    MODE: "customer-native", AUTH_ORIGIN: origin, APP_DB: binding, AUTH_DB: binding,
    GATEWAY_SECRET: "", AUTH_SECRET: "", STRIPE_BILLING_GATEWAY_SECRET: secret,
  })) as typeof fetch;
  const send = (id: string, paymentStatus = "paid", type = "checkout.session.completed") => {
    const body = JSON.stringify({ id, type, livemode: true, data: { object: { id: "cs_live_spotlight",
      mode: "payment", payment_status: paymentStatus, metadata: { product: "spotlight", market: "CA" } } } });
    const signature = stripe.webhooks.generateTestHeaderString({ payload: body, secret: signing });
    return deliverD1Billing(stripe, body, signature, { env, fetcher, live: true });
  };
  expect((await send("evt_unpaid", "unpaid")).applied).toBe(false);
  amount--;
  await expect(send("evt_wrongPrice")).rejects.toThrow("spotlight_price_mismatch");
  expect(sendSpotlightCheckoutEmails).not.toHaveBeenCalled();
  amount++;
  expect((await send("evt_paid", "paid", "checkout.session.async_payment_succeeded")).applied).toBe(true);
  expect((await send("evt_paidRetry")).duplicate).toBe(true);
  expect(sendSpotlightCheckoutEmails).toHaveBeenCalledTimes(1);
});

it("keeps Award Intelligence separate from Trade Pro and preserves an admin grant on cancellation", async () => {
  db.exec(readFileSync("deploy/vps/stripe-subscription-state.sql", "utf8"));
  db.exec("INSERT INTO _billing_authority VALUES(1,'d1-authoritative-v1')");
  const write = (fields: Record<string, unknown>, key = secret) => handleCustomerAuth(new Request(origin + "/v1/billing/intel-subscription", {
    method: "POST", headers: { "content-type": "application/json", "x-pmrfp-stripe-gateway": key },
    body: JSON.stringify({
      organizationId, userId, subscriptionId: "sub_intel", customerId: "cus_intel", priceId: "price_intel",
      periodEnd: "2026-12-27T15:00:00Z", eventCreated: 200, status: "active",
      interval: "monthly", currency: "CAD", cents: 9900, cancelAtPeriodEnd: false, ...fields,
    }),
  }), { MODE: "customer-native", AUTH_ORIGIN: origin, APP_DB: binding, AUTH_DB: binding,
    GATEWAY_SECRET: "", AUTH_SECRET: "", STRIPE_BILLING_GATEWAY_SECRET: secret });

  expect((await write({ eventId: "evt_denied" }, "wrong")).status).toBe(401);
  db.prepare("INSERT INTO intel_access(organization_id,status,source) VALUES(?,'comped','admin')").run(organizationId);
  expect(await (await write({ eventId: "evt_cancel", status: "canceled" })).json())
    .toEqual({ applied: false, duplicate: false });
  expect(db.prepare("SELECT source,status FROM intel_access").get()).toEqual({ source: "admin", status: "comped" });
  expect(await (await write({ eventId: "evt_paid", eventCreated: 300 })).json()).toEqual({ applied: true, duplicate: false });
  expect(await (await write({ eventId: "evt_paid", eventCreated: 300 })).json()).toEqual({ applied: false, duplicate: true });
  expect(await (await write({ eventId: "evt_old", eventCreated: 250, status: "canceled" })).json())
    .toEqual({ applied: false, duplicate: false });
  expect(db.prepare("SELECT status,source,stripe_subscription_id FROM intel_access").get())
    .toEqual({ status: "active", source: "stripe", stripe_subscription_id: "sub_intel" });
  expect(db.prepare("SELECT count(*) AS n FROM subscriptions").get()).toEqual({ n: 0 });
});

it("routes a signed Award Intelligence event to its configured price and D1 entitlement", async () => {
  db.exec(readFileSync("deploy/vps/stripe-subscription-state.sql", "utf8"));
  db.exec("INSERT INTO _billing_authority VALUES(1,'d1-authoritative-v1')");
  const stripe = new Stripe("sk_test_fixture");
  const signing = "whsec_intel_fixture";
  const body = JSON.stringify({
    id: "evt_intelsync", created: 200, livemode: true, type: "customer.subscription.updated", data: { object: { id: "sub_intel" } },
  });
  const signature = stripe.webhooks.generateTestHeaderString({ payload: body, secret: signing });
  vi.spyOn(stripe.subscriptions, "retrieve").mockResolvedValue({
    id: "sub_intel", livemode: true, status: "active", customer: "cus_intel", cancel_at_period_end: false,
    metadata: { product: "pmrfp_award_intel", organization_id: organizationId, user_id: userId },
    items: { data: [{ current_period_end: 1798383600, price: { id: "price_intel", currency: "cad", recurring: { interval: "month" }, unit_amount: 9900 } }] },
  } as unknown as Awaited<ReturnType<typeof stripe.subscriptions.retrieve>>);
  const fetcher = ((url: string | URL | Request, init: RequestInit) => handleCustomerAuth(new Request(url, init), {
    MODE: "customer-native", AUTH_ORIGIN: origin, APP_DB: binding, AUTH_DB: binding,
    GATEWAY_SECRET: "", AUTH_SECRET: "", STRIPE_BILLING_GATEWAY_SECRET: secret,
  })) as typeof fetch;
  const env = {
    STRIPE_SECRET_KEY: "sk_live_fixture", STRIPE_WEBHOOK_SECRET: signing,
    PMRFP_STRIPE_BILLING_GATEWAY_SECRET: secret, PMRFP_STRIPE_BILLING_GATEWAY_URL: origin,
  };
  await expect(deliverD1Billing(stripe, body, signature, { live: true, env, fetcher })).rejects.toMatchObject({ code: "intel_subscription_mismatch" });
  const configured = { ...env, STRIPE_PRICE_INTEL_MONTHLY_CAD: "price_intel" };
  expect(await deliverD1Billing(stripe, body, signature, { live: true, env: configured, fetcher }))
    .toEqual({ received: true, applied: true, duplicate: false });
  expect(db.prepare("SELECT status,currency,billing_interval FROM intel_access").get())
    .toEqual({ status: "active", currency: "CAD", billing_interval: "monthly" });
});
