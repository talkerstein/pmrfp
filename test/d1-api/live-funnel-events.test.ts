import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { expect, it } from "vitest";
import type { D1Binding, D1Statement } from "@/lib/d1/contracts";
import type { Batch, EventRow } from "@/lib/tracking/buffer";
import { flushNativeTracking } from "@/lib/tracking/native";
import { fetchD1SiteReport } from "@/lib/tracking/d1-report";
import { marketView } from "@/lib/tracking/report";

/**
 * The sign-up funnel rows the live server actions now record, written by the
 * real D1 writer into a local copy of the live schema (its event-name CHECK and
 * user key included), then read back by /admin/analytics' report.
 */
it("writes the live sign-up funnel events and the report counts each step once", async () => {
  const sqlite = new DatabaseSync(":memory:");
  try {
    sqlite.exec(readFileSync("d1/production-staging-copy-2026-11-05.sql", "utf8"));
    sqlite.exec(readFileSync("deploy/vps/customer-app-authority.sql", "utf8"));
    sqlite.exec("INSERT INTO _customer_app_authority VALUES(1,'native-v1')");
    const prepare = (sql: string, args: (string | number | null)[] = []): D1Statement => ({
      bind: (...values) => prepare(sql, values),
      first: async <T>() => (sqlite.prepare(sql).get(...args) ?? null) as T | null,
      all: async <T>() => ({ success: true, results: sqlite.prepare(sql).all(...args) as T[], meta: {} }),
      run: async () => ({ success: true, results: [], meta: { changes: Number(sqlite.prepare(sql).run(...args).changes) } }),
    });
    const db: D1Binding = {
      prepare,
      async batch<T>(statements: D1Statement[]) {
        sqlite.exec("BEGIN");
        try {
          const rows = [];
          for (const statement of statements) rows.push(await statement.all<T>());
          sqlite.exec("COMMIT");
          return rows;
        } catch (error) {
          sqlite.exec("ROLLBACK");
          throw error;
        }
      },
    };
    const user = "00000000-0000-4000-8000-0000000000a1";
    sqlite.prepare("INSERT INTO _auth_users(id) VALUES(?)").run(user);
    sqlite.prepare("INSERT INTO users_profile(id,email,primary_role) VALUES(?,?,?)").run(user, "new.trade@example.test", "trade");
    const day = "2026-12-06";
    const at = new Date(day + "T15:00:00Z");
    const row = (event: string, over: Partial<EventRow>): EventRow => ({
      event, path: null, lang: "en", country: "CA", role: "trade", user_id: null, anon_hash: null,
      utm_source: null, utm_medium: null, utm_campaign: null, props: {}, at: at.toISOString(), ...over,
    });
    const batch: Batch = {
      visitors: [], pages: [], referrers: [], views: [],
      events: [
        row("signup_started", { path: "/sign-up", anon_hash: "a".repeat(32), props: { method: "link", plan: null, hasNext: false } }),
        row("signup_completed", { path: "/reset-password", user_id: user, props: { hasNext: false, method: "link" } }),
        row("email_confirmed", { path: "/reset-password", user_id: user, props: { hasNext: false, method: "link" } }),
        row("onboarding_completed", { path: "/onboarding", user_id: user, props: { gc: false, landlord: false } }),
      ],
    };
    await flushNativeTracking(batch, db, at);
    expect(sqlite.prepare("SELECT event,user_id,role,props FROM site_events ORDER BY id").all()).toEqual([
      { event: "signup_started", user_id: null, role: "trade", props: '{"method":"link","plan":null,"hasNext":false}' },
      { event: "signup_completed", user_id: user, role: "trade", props: '{"hasNext":false,"method":"link"}' },
      { event: "email_confirmed", user_id: user, role: "trade", props: '{"hasNext":false,"method":"link"}' },
      { event: "onboarding_completed", user_id: user, role: "trade", props: '{"gc":false,"landlord":false}' },
    ]);
    const view = marketView(await fetchD1SiteReport(day, day, db), "CA");
    const steps = Object.fromEntries(view.funnel.shared.map((s) => [s.key, s.n]));
    expect(steps).toMatchObject({ signup_started: 1, signup_completed: 1, email_confirmed: 1, onboarding_completed: 1 });
  } finally {
    sqlite.close();
  }
});
