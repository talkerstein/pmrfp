import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { D1Binding } from "@/lib/d1/contracts";
import type { SessionContext } from "@/lib/access/access";
import { binding } from "./assistant-world";

/** The Settings box for emails about work, and the name a new forum member posts under, on the live database's own tables. */
const h = vi.hoisted(() => ({ db: null as unknown as D1Binding, session: null as null | { userId: string; profile: { status: string } } }));
vi.mock("@/lib/d1/http-binding", async (original) => ({ ...(await original<object>()), vpsAppDatabase: () => h.db }));
vi.mock("@/lib/d1/staging-config", async (original) => ({ ...(await original<object>()), isVpsLiveCustomerAuth: () => true }));
vi.mock("@/lib/access/access", () => ({ getSession: async () => h.session }));

import { setOpportunityEmailsAction } from "@/lib/dashboard/opportunity-emails-actions";
import { readOpportunityEmails } from "@/lib/dashboard/opportunity-emails";
import { vpsForumActor } from "@/lib/forum/vps";

let sqlite: DatabaseSync;
const one = (sql: string, ...p: string[]) => sqlite.prepare(sql).get(...p) as Record<string, unknown> | undefined;
const saved = (id = "me") => one("SELECT new_rfps,channel_email FROM notification_preferences WHERE user_id=?", id);
const read = () => readOpportunityEmails("me", "me@example.test");

beforeEach(() => {
  sqlite = new DatabaseSync(":memory:");
  for (const path of ["d1/production-staging-copy-2026-11-05.sql", "deploy/vps/customer-app-authority.sql"]) sqlite.exec(readFileSync(path, "utf8"));
  sqlite.exec("INSERT INTO _customer_app_authority VALUES(1,'native-v1')");
  for (const id of ["me", "other"]) {
    sqlite.prepare("INSERT INTO _auth_users(id) VALUES(?)").run(id);
    sqlite.prepare("INSERT INTO users_profile(id,email,primary_role) VALUES(?,?,'trade')").run(id, `${id}@example.test`);
  }
  h.db = binding(sqlite);
  h.session = { userId: "me", profile: { status: "active" } };
});
afterEach(() => sqlite.close());

describe("the box in Settings", () => {
  it("is on until the member turns it off, and only changes their own row", async () => {
    expect(await read()).toEqual({ on: true, blocked: false });
    expect(await setOpportunityEmailsAction(false)).toEqual({ ok: true });
    expect(saved()).toMatchObject({ new_rfps: "off" });
    expect(await read()).toEqual({ on: false, blocked: false });
    expect(saved("other")).toBeUndefined();
    expect(await setOpportunityEmailsAction(true)).toEqual({ ok: true });
    expect(await read()).toEqual({ on: true, blocked: false });
  });

  it("turning it on keeps a weekly choice", async () => {
    sqlite.exec("INSERT INTO notification_preferences(user_id,new_rfps) VALUES('me','weekly')");
    expect(await setOpportunityEmailsAction(true)).toEqual({ ok: true });
    expect(saved()).toMatchObject({ new_rfps: "weekly" });
  });

  it("signed out or suspended: nothing is saved", async () => {
    h.session = null;
    expect(await setOpportunityEmailsAction(false)).toEqual({ ok: false });
    h.session = { userId: "me", profile: { status: "suspended" } };
    expect(await setOpportunityEmailsAction(false)).toEqual({ ok: false });
    expect(saved()).toBeUndefined();
  });

  it("turning it on never lifts a bounce, an unsubscribed address or the switch for every email, and the page is told", async () => {
    sqlite.exec(`INSERT INTO email_suppressions(email_key,reason) VALUES('me@example.test','bounce');
      INSERT INTO notification_preferences(user_id,new_rfps,channel_email) VALUES('me','off',0)`);
    expect(await setOpportunityEmailsAction(true)).toEqual({ ok: true });
    expect(one("SELECT count(*) AS n FROM email_suppressions")).toMatchObject({ n: 1 });
    expect(saved()).toMatchObject({ new_rfps: "daily", channel_email: 0 });
    expect(await read()).toEqual({ on: true, blocked: true });
    sqlite.exec("UPDATE notification_preferences SET channel_email=1");
    expect(await read()).toEqual({ on: true, blocked: true });
    sqlite.exec("DELETE FROM email_suppressions");
    expect(await read()).toEqual({ on: true, blocked: false });
  });

  it("a failed read is not shown as on", async () => {
    sqlite.exec("DROP TABLE notification_preferences");
    expect(await read()).toBeNull();
  });
});

describe("a new forum member", () => {
  const session = (full_name: string | null) => ({
    userId: "me", organization: null, profile: { id: "me", email: "me.private@example.test", full_name, status: "active" },
  }) as unknown as SessionContext;
  const posted = () => one("SELECT handle,display_name FROM forum_profiles WHERE user_id='me'")!;

  it("no name on file: a neutral handle, shown as the name too", async () => {
    expect(await vpsForumActor(session(null), h.db)).not.toBeNull();
    const p = posted();
    expect(p.handle).toMatch(/^member_[a-z0-9]{8}$/);
    expect(p.display_name).toBe(p.handle);
  });

  it("with a name: the name, as before; an existing handle stays", async () => {
    await vpsForumActor(session("Jane Doe"), h.db);
    expect(posted()).toEqual({ handle: "jane_doe", display_name: "Jane Doe" });
    await vpsForumActor(session(null), h.db);
    expect(posted()).toEqual({ handle: "jane_doe", display_name: "Jane Doe" });
  });
});
