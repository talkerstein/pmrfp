import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { expect, it, vi } from "vitest";
import { callVpsCustomer } from "../../src/lib/d1/vps-customer";
import { hashAccountToken } from "../../workers/d1-api/customer-password-reset";

vi.mock("server-only", () => ({}));

const origin = "https://signup-relink-fixture.test";
const gateway = "account-signup-relink-gateway-fixture-only";
const env = {
  PMRFP_VPS_CUSTOMER_ENGINE: "d1",
  PMRFP_VPS_LIVE_AUTH: "enabled",
  PMRFP_CUSTOMER_AUTH_ORIGIN: origin,
  PMRFP_CUSTOMER_AUTH_GATEWAY_SECRET: gateway,
  PMRFP_CUSTOMER_AUTH_SESSION_SECRET: "account-signup-relink-cookie-fixture-only",
  PMRFP_CLOUDFLARE_ACCOUNT_ID: "a".repeat(32),
  PMRFP_D1_AUTH_DATABASE_ID: "b91b7c26-3f35-4328-b2bb-397eff208ca7",
  PMRFP_D1_APP_DATABASE_ID: "e5952844-51ad-4ff4-9632-b25ef0ba6759",
  PMRFP_D1_RUNTIME_TOKEN: "local-test-token-that-does-not-allow-real-access",
  PMRFP_PRIVATE_R2_GATEWAY_KEY: "b".repeat(64),
};

/** The live native path: the sign-up worker in-process, both databases in SQLite. */
function harness() {
  const auth = new DatabaseSync(":memory:");
  const app = new DatabaseSync(":memory:");
  auth.exec(readFileSync("workers/auth-preview/schema.sql", "utf8").split("-- Explicit sandbox marker")[0]);
  auth.exec(readFileSync("deploy/vps/customer-auth-authority.sql", "utf8"));
  auth.exec("INSERT INTO _auth_native_authority VALUES(1,'native-v1')");
  auth.exec("DROP TABLE IF EXISTS _staging_saved_rfps");
  app.exec(readFileSync("d1/production-staging-copy-2026-11-05.sql", "utf8"));
  app.exec(readFileSync("deploy/vps/customer-app-authority.sql", "utf8"));
  const fetcher: typeof fetch = async (input, init) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    expect(url.origin).toBe("https://api.cloudflare.com");
    const db = url.pathname.includes(env.PMRFP_D1_AUTH_DATABASE_ID) ? auth : app;
    type Query = { sql: string; params: (string | number | null)[] };
    const payload = await request.json() as Query | { batch: Query[] };
    const queries = "batch" in payload ? payload.batch : [payload];
    db.exec("BEGIN");
    try {
      const result = queries.map(({ sql, params }) => {
        const results = db.prepare(sql).all(...params);
        return { success: true, results, meta: { changes: Number(db.prepare("SELECT changes() AS n").get()?.n) } };
      });
      db.exec("COMMIT");
      return Response.json({ success: true, result });
    } catch {
      db.exec("ROLLBACK");
      return Response.json({ success: false }, { status: 400 });
    }
  };
  const post = (path: string, body: object, from = origin) => callVpsCustomer(new Request(origin + path, {
    method: "POST", headers: { "x-pmrfp-auth-gateway": gateway, origin: from, "content-type": "application/json" },
    body: JSON.stringify(body),
  }), env, fetcher);
  const expire = () => auth.prepare("UPDATE _auth_pending_signup SET expires_at=?").run(Date.now() - 1000);
  return { auth, app, post, expire, close: () => { auth.close(); app.close(); } };
}

const input = {
  email: "relink.person@example.test", password: "Local-fixture-only-password",
  fullName: "Local Relink", role: "trade", lang: "en", preferences: {},
};
const relinkPath = "/v1/account/signup-relink";

it("renews a dead sign-up link once, only for its own address, and never for a fresh or used one", async () => {
  const { auth, app, post, expire, close } = harness();
  try {
    const relink = (token: string) => post(relinkPath, { token });
    const confirm = (token: string) => post("/v1/account/signup-confirm", { token, password: input.password });
    expect((await relink("1".repeat(64))).status).toBe(503);
    app.exec("INSERT INTO _customer_app_authority VALUES(1,'native-v1')");
    expect((await relink("not-a-link")).status).toBe(400);
    expect((await post(relinkPath, { token: "1".repeat(64) }, "https://elsewhere.test")).status).toBe(403);

    const { token: first } = await (await post("/v1/account/signup-request", input)).json();
    expect(first).toMatch(/^[a-f0-9]{64}$/);
    // A link that still works is not renewed (the same one-minute floor as the resend button).
    expect(await (await relink(first)).json()).toEqual({ token: null });
    expect(await (await relink("0".repeat(64))).json()).toEqual({ token: null });

    expire();
    const both = await Promise.all([relink(first), relink(first)].map(async r => (await r).json()));
    const renewed = both.find(result => result.token);
    expect(both.filter(result => result.token)).toHaveLength(1);
    // The new link is for the address the sign-up was made with, and nobody else.
    expect(renewed).toEqual({ token: expect.stringMatching(/^[a-f0-9]{64}$/), email: input.email });
    expect(renewed.token).not.toBe(first);
    expect(await (await relink(first)).json()).toEqual({ token: null });
    expect(await (await relink(renewed.token)).json()).toEqual({ token: null });
    expect(auth.prepare("SELECT count(*) AS n FROM _auth_pending_signup").get()?.n).toBe(1);

    const mailbox = auth.prepare("SELECT mailbox FROM _auth_pending_signup").get()?.mailbox as string;
    expect((await confirm(first)).status).toBe(400);
    expect(await (await confirm(renewed.token)).json()).toMatchObject({ ok: true, created: true, role: "trade" });
    // A used link is gone, so it cannot be renewed either.
    expect(auth.prepare("SELECT count(*) AS n FROM _auth_pending_signup").get()?.n).toBe(0);
    expect(await (await relink(renewed.token)).json()).toEqual({ token: null });

    // A dead sign-up waits for an address that already has an account (made another way, say Google): no new link.
    const stray = "2".repeat(64);
    auth.prepare(`INSERT INTO _auth_pending_signup
        (mailbox,token_hash,user_id,email,name,role,lang,preferences,signed_up_at,expires_at)
      VALUES(?,?,?,?,?,?,?,?,?,?)`).run(mailbox, await hashAccountToken(stray), crypto.randomUUID(), input.email,
      "Stray", "trade", "en", "{}", new Date().toISOString(), Date.now() - 1000);
    expect(await (await relink(stray)).json()).toEqual({ token: null });
    expect(auth.prepare("SELECT confirmed FROM _auth_pending_signup").get()?.confirmed).toBe(0);
    expect(auth.prepare("SELECT count(*) AS n FROM user").get()?.n).toBe(1);
  } finally {
    close();
  }
});
