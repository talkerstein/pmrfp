import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, expect, it } from "vitest";
import { vpsDatabase } from "../../src/lib/d1/http-binding";
import { callVpsCustomer } from "../../src/lib/d1/vps-customer";
import { listSavedRfps } from "../../workers/d1-api/saved-rfps";

/**
 * On the live site every database read is a trip to Cloudflare of about a
 * third of a second, and this check runs before every page a member opens
 * (Dec 23, 2026: signed-in pages took about 2 seconds longer than signed-out
 * ones). So the check asks for what it can at the same time, and still turns
 * away everyone it turned away before.
 */
const origin = "https://session-fixture.test";
const gateway = "session-trips-gateway-fixture-only";
const user = "b91b7c26-3f35-4328-b2bb-397eff208ca7";
const org = "c37e2f0c-7a67-4d3b-9d1f-2b8f1f0f5a11";
const email = "session-trips@example.test";
// bcrypt of "password", cost 4: a local fixture, never a real account.
const hash = "$2b$04$RXFyXBpvg9QIpAYYeYvt6OOBYevqzrE/j2UVrabDQSn4ofyivnHKK";
const env = {
  PMRFP_VPS_CUSTOMER_ENGINE: "d1",
  PMRFP_VPS_LIVE_AUTH: "enabled",
  PMRFP_CUSTOMER_AUTH_ORIGIN: origin,
  PMRFP_CUSTOMER_AUTH_GATEWAY_SECRET: gateway,
  PMRFP_CUSTOMER_AUTH_SESSION_SECRET: "session-trips-cookie-fixture-only",
  PMRFP_CLOUDFLARE_ACCOUNT_ID: "a".repeat(32),
  PMRFP_D1_AUTH_DATABASE_ID: "b91b7c26-3f35-4328-b2bb-397eff208ca7",
  PMRFP_D1_APP_DATABASE_ID: "e5952844-51ad-4ff4-9632-b25ef0ba6759",
  PMRFP_D1_RUNTIME_TOKEN: "local-test-token-that-does-not-allow-real-access",
};

type Query = { sql: string; params: (string | number | null)[] };
type Trip = { sql: string; depth: number };

let auth: DatabaseSync;
let app: DatabaseSync;
let trips: Trip[];
let answered: number;

/** Each trip takes a moment; its depth is how many trips had to come back before it could leave. */
const fetcher: typeof fetch = async (input, init) => {
  const request = new Request(input, init);
  const db = new URL(request.url).pathname.includes(env.PMRFP_D1_AUTH_DATABASE_ID) ? auth : app;
  const payload = await request.json() as Query | { batch: Query[] };
  const queries = "batch" in payload ? payload.batch : [payload];
  const depth = answered + 1;
  trips.push({ sql: queries.map(q => q.sql.replace(/\s+/g, " ").trim()).join(" ; "), depth });
  await new Promise(resolve => setTimeout(resolve, 25));
  answered = Math.max(answered, depth);
  try {
    const result = queries.map(({ sql, params }) => {
      const results = db.prepare(sql).all(...params);
      return { success: true, results, meta: { changes: Number(db.prepare("SELECT changes() AS n").get()?.n) } };
    });
    return Response.json({ success: true, result });
  } catch {
    return Response.json({ success: false }, { status: 400 });
  }
};

/** The trips, grouped by step: everything in one step left before any of it came back. */
const steps = () => {
  const out: string[][] = [];
  for (const trip of trips) (out[trip.depth - 1] ??= []).push(trip.sql);
  return out.map(step => step.sort((a, b) => Number(b.includes("_auth_native")) - Number(a.includes("_auth_native")) || Number(b.includes("banned")) - Number(a.includes("banned"))));
};

const signIn = async () => {
  const response = await callVpsCustomer(new Request(origin + "/api/auth/sign-in/email", {
    method: "POST",
    headers: { "x-pmrfp-auth-gateway": gateway, origin, "content-type": "application/json" },
    body: JSON.stringify({ email, password: "password" }),
  }), env, fetcher);
  expect(response.status).toBe(200);
  return response.headers.getSetCookie()[0].split(";", 1)[0];
};
const readSession = (cookie: string) => {
  trips = [];
  answered = 0;
  return callVpsCustomer(new Request(origin + "/api/auth/get-session", {
    headers: { "x-pmrfp-auth-gateway": gateway, cookie },
  }), env, fetcher);
};

beforeEach(() => {
  trips = [];
  answered = 0;
  auth = new DatabaseSync(":memory:");
  app = new DatabaseSync(":memory:");
  auth.exec(readFileSync("workers/auth-preview/schema.sql", "utf8").split("-- Explicit sandbox marker")[0]);
  auth.exec(readFileSync("deploy/vps/customer-auth-authority.sql", "utf8"));
  auth.exec("INSERT INTO _auth_native_authority VALUES(1,'native-v1')");
  auth.prepare("INSERT INTO user(id,name,email,emailVerified,createdAt,updatedAt,role,banned) VALUES(?,'Fixture',?,1,1,1,'user',0)").run(user, email);
  auth.prepare("INSERT INTO account(id,accountId,providerId,userId,password,createdAt,updatedAt) VALUES(?,?,'credential',?,?,1,1)").run("credential:" + user, user, user, hash);
  app.exec(readFileSync("d1/production-staging-copy-2026-11-05.sql", "utf8"));
  app.exec(readFileSync("deploy/vps/customer-app-authority.sql", "utf8"));
  app.exec("INSERT INTO _customer_app_authority VALUES(1,'native-v1')");
  app.prepare("INSERT INTO _auth_users VALUES(?)").run(user);
  app.prepare("INSERT INTO users_profile(id,email,primary_role) VALUES(?,?,'trade')").run(user, email);
  app.prepare("INSERT INTO organizations(id,name,slug,organization_type) VALUES(?,'Fixture Roofing','fixture-roofing','trade_company')").run(org);
  app.prepare("INSERT INTO organization_members(id,organization_id,user_id) VALUES('m1',?,?)").run(org, user);
});
afterEach(() => {
  auth.close();
  app.close();
});

it("checks a signed-in member without waiting on one read after another", async () => {
  const response = await readSession(await signIn());
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ userId: user, organization: { id: org, name: "Fixture Roofing" } });
  expect(steps()).toEqual([
    [expect.stringContaining("_auth_native_authority"), expect.stringContaining('"session"')],
    [expect.stringContaining('"user"')],
    [expect.stringContaining("SELECT emailVerified, banned, banExpires"), expect.stringContaining("FROM users_profile")],
  ]);
});

it("reads a member's saved list in one trip, and still refuses an account that may not save", async () => {
  const db = vpsDatabase("app", env, fetcher);
  const now = new Date().toISOString();
  app.prepare("INSERT INTO rfp_posts(id,title,slug,status,keep_alive_token) VALUES('r1','Synthetic roof','synthetic-roof','published','synthetic-token')").run();
  app.prepare("INSERT INTO saved_rfps(id,user_id,rfp_id,created_at) VALUES('s1',?,'r1',?)").run(user, now);
  expect(await listSavedRfps(db, user, now, true)).toEqual([expect.objectContaining({ slug: "synthetic-roof", status: "published" })]);
  expect(trips).toHaveLength(1);
  app.prepare("UPDATE users_profile SET primary_role='property_manager' WHERE id=?").run(user);
  // The company itself pays for nothing here, so a manager has no saved list: told so, never shown an empty one.
  await expect(listSavedRfps(db, user, now, true)).rejects.toMatchObject({ status: 403, code: "trade_or_supplier_required" });
  app.prepare("UPDATE users_profile SET status='suspended' WHERE id=?").run(user);
  await expect(listSavedRfps(db, user, now, true)).rejects.toMatchObject({ status: 403, code: "account_inactive" });
  await expect(listSavedRfps(db, "e5952844-51ad-4ff4-9632-b25ef0ba6759", now, true)).rejects.toMatchObject({ status: 409, code: "profile_not_synced" });
});

it("turns away a banned or unverified account, a paused profile and a signed-out session, as before", async () => {
  const cookie = await signIn();
  auth.prepare("UPDATE user SET banned=1 WHERE id=?").run(user);
  // Both say no here: the account's own block is the answer.
  app.prepare("UPDATE users_profile SET status='suspended' WHERE id=?").run(user);
  const banned = await readSession(cookie);
  expect([banned.status, await banned.json()]).toEqual([401, { error: "sign_in_required" }]);
  auth.prepare("UPDATE user SET banned=0, emailVerified=0 WHERE id=?").run(user);
  expect((await readSession(cookie)).status).toBe(401);
  auth.prepare("UPDATE user SET emailVerified=1 WHERE id=?").run(user);
  const paused = await readSession(cookie);
  expect([paused.status, await paused.json()]).toEqual([403, { error: "account_inactive" }]);
  app.prepare("UPDATE users_profile SET status='active' WHERE id=?").run(user);
  expect((await readSession(cookie)).status).toBe(200);
  auth.exec("DELETE FROM session");
  expect((await readSession(cookie)).status).toBe(401);
});

it("serves nobody from a database that isn't marked as the live one", async () => {
  const cookie = await signIn();
  auth.exec("DELETE FROM _auth_native_authority");
  const response = await readSession(cookie);
  expect([response.status, await response.json()]).toEqual([503, { error: "customer_auth_not_current" }]);
  // The same answer when the session itself is no good: the database comes first.
  auth.exec("DELETE FROM session");
  expect((await readSession(cookie)).status).toBe(503);
});
