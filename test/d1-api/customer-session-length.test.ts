import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { afterEach, expect, it, vi } from "vitest";
import { customerAuthBootstrap, mapMigrationAccount } from "../../scripts/d1-auth/import-plan.mjs";
import { CUSTOMER_SESSION_RENEW_AFTER_SECONDS, CUSTOMER_SESSION_SECONDS } from "../../scripts/d1-auth/customer-auth.mjs";
import { handleCustomerAuth } from "../../workers/d1-api/customer-auth";
import type { D1Binding, D1Statement } from "../../src/lib/d1/contracts";

vi.mock("server-only", () => ({}));

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

function d1(db: DatabaseSync): D1Binding & { exec: (sql: string) => void } {
  function prepare(sql: string, values: (string | number | null)[] = []): D1Statement {
    return {
      bind: (...bound) => prepare(sql, bound),
      first: async <T>() => (db.prepare(sql).get(...values) ?? null) as T | null,
      all: async <T>() => ({
        success: true, results: db.prepare(sql).all(...values) as T[],
        meta: { changes: Number(db.prepare("SELECT changes() AS n").get()?.n) },
      }),
      run: async () => ({ success: true, results: [], meta: { changes: Number(db.prepare(sql).run(...values).changes) } }),
    };
  }
  return {
    // better-auth recognises a D1 binding by prepare + batch + exec.
    prepare, exec: (sql: string) => db.exec(sql),
    batch: async <T>(statements: D1Statement[]) => Promise.all(statements.map(statement => statement.all<T>())),
  };
}

afterEach(() => {
  vi.useRealTimers();
});

it("keeps a member signed in for 30 days from their last visit, and signs them out after 30 idle days", async () => {
  expect(CUSTOMER_SESSION_SECONDS).toBe(30 * 24 * 60 * 60);
  expect(CUSTOMER_SESSION_RENEW_AFTER_SECONDS).toBe(24 * 60 * 60);

  const auth = new DatabaseSync(":memory:");
  const app = new DatabaseSync(":memory:");
  const origin = "https://customer-auth.test";
  const gateway = "customer-auth-gateway-secret-local-only";
  const env = { MODE: "customer-staging", AUTH_ORIGIN: origin, GATEWAY_SECRET: gateway,
    AUTH_SECRET: "customer-auth-cookie-secret-local-only", AUTH_DB: d1(auth), APP_DB: d1(app) };
  const id = "b91b7c26-3f35-4328-b2bb-397eff208ca7";
  const date = "2026-11-09T00:00:00Z";
  const account = mapMigrationAccount({
    id, email: "customer@example.test",
    // bcrypt("password") for this local database only.
    encrypted_password: "$2b$04$RXFyXBpvg9QIpAYYeYvt6OOBYevqzrE/j2UVrabDQSn4ofyivnHKK",
    email_confirmed_at: date, phone: null, phone_confirmed_at: null, created_at: date, updated_at: date,
    banned_until: null, deleted_at: null, is_anonymous: false, is_sso_user: false,
    raw_user_meta_data: {}, raw_app_meta_data: {},
  });
  const schema = readFileSync("workers/auth-preview/schema.sql", "utf8").split("-- Explicit sandbox marker")[0];
  for (const { sql, params } of customerAuthBootstrap({ accounts: [account], records: 1, sourceSha256: "a".repeat(64) }, schema)) {
    auth.prepare(sql).run(...params);
  }
  app.exec(readFileSync("d1/production-staging-copy-2026-11-05.sql", "utf8"));
  app.prepare("INSERT INTO _auth_users VALUES (?)").run(id);
  app.prepare("INSERT INTO users_profile(id,email,full_name,primary_role,onboarding_completed) VALUES(?,?,'Customer','trade',1)")
    .run(id, account.user.email);

  const call = (path: string, body?: object, cookie?: string) => {
    // The staging gate wants a freshly checked database on every request.
    auth.prepare("UPDATE _auth_customer_staging SET verified_at=?").run(new Date().toISOString());
    return handleCustomerAuth(new Request(origin + path, {
      method: body ? "POST" : "GET",
      headers: { "x-pmrfp-auth-gateway": gateway, ...(cookie ? { cookie } : {}),
        ...(body ? { origin, "content-type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    }), env);
  };
  const expiry = () => Date.parse(String(auth.prepare("SELECT expiresAt FROM session").get()?.expiresAt));

  try {
    const start = Date.parse("2026-12-02T13:00:00Z");
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(start);

    const signIn = await call("/api/auth/sign-in/email", { email: account.user.email, password: "password" });
    expect(signIn.status).toBe(200);
    const cookie = signIn.headers.getSetCookie().find(value => value.startsWith("__Secure-better-auth.session_token="))!.split(";")[0];
    const visit = () => call("/api/auth/get-session", undefined, cookie);
    expect(expiry()).toBe(start + 30 * DAY);

    // Two hours later (the old limit was one hour): still signed in, and no write yet.
    vi.setSystemTime(start + 2 * HOUR);
    expect((await visit()).status).toBe(200);
    expect(expiry()).toBe(start + 30 * DAY);

    // A visit on day 20 pushes the end date out to 30 days from that visit.
    vi.setSystemTime(start + 20 * DAY);
    expect((await visit()).status).toBe(200);
    expect(expiry()).toBe(start + 50 * DAY);

    // Day 45 is past the first end date and inside the renewed one.
    vi.setSystemTime(start + 45 * DAY);
    expect((await visit()).status).toBe(200);
    expect(expiry()).toBe(start + 75 * DAY);

    // Nothing for more than 30 days: signed out, and the same cookie stays dead.
    vi.setSystemTime(start + 76 * DAY);
    expect((await visit()).status).toBe(401);
    expect((await visit()).status).toBe(401);
    expect(auth.prepare("SELECT count(*) AS n FROM session").get()?.n).toBe(0);
  } finally {
    auth.close();
    app.close();
  }
});
