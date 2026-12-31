import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { expect, it } from "vitest";
import type { D1Binding, D1Statement } from "@/lib/d1/contracts";
import { createVpsCompanyForMember, readVpsCompanyBlockers } from "@/lib/d1/vps-admin-company";

/**
 * Staff "Create company" (/admin/users/[id]) for a trade account that has no
 * company, on a copy of the live table layout. Synthetic people only.
 */

function binding(sqlite: DatabaseSync): D1Binding {
  const prepare = (sql: string, params: (string | number | null)[] = []): D1Statement => ({
    bind: (...values) => prepare(sql, values),
    first: async <T>() => (sqlite.prepare(sql).get(...params) ?? null) as T | null,
    all: async <T>() => /^\s*SELECT/i.test(sql) || /\bRETURNING\b/i.test(sql)
      ? { success: true, results: sqlite.prepare(sql).all(...params) as T[], meta: {} }
      : { success: true, results: [], meta: { changes: Number(sqlite.prepare(sql).run(...params).changes) } },
    run: async () => ({ success: true, results: [], meta: { changes: Number(sqlite.prepare(sql).run(...params).changes) } }),
  });
  return { prepare, async batch<T>(statements: D1Statement[]) {
    sqlite.exec("BEGIN");
    try {
      const results = [];
      for (const statement of statements) results.push(await statement.all<T>());
      sqlite.exec("COMMIT");
      return results;
    } catch (error) {
      sqlite.exec("ROLLBACK");
      throw error;
    }
  } };
}

const admin = "1c0493ce-be10-4606-8a87-a46adcd75c23";
const trade = "a6aca462-a5cf-49c7-8cb8-a037cb0920f1";
const other = "b7bdb573-b6d0-48d8-9dc9-b148dc1a31f2";
const visitor = "c8cec684-c7e1-49e9-8eda-c259ed2b42a3";

function app() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(readFileSync("d1/production-staging-copy-2026-11-05.sql", "utf8"));
  sqlite.exec(readFileSync("deploy/vps/customer-app-authority.sql", "utf8"));
  sqlite.exec("INSERT INTO _customer_app_authority VALUES(1,'native-v1')");
  for (const [user, role, done] of [[admin, "admin", 1], [trade, "trade", 0], [other, "trade", 0], [visitor, "visitor", 1]] as const) {
    sqlite.prepare("INSERT INTO _auth_users(id) VALUES(?)").run(user);
    sqlite.prepare("INSERT INTO users_profile(id,email,primary_role,onboarding_completed) VALUES(?,?,?,?)")
      .run(user, `${role}-${user.slice(0, 4)}@example.test`, role, done);
  }
  sqlite.exec(`INSERT INTO trade_categories(id,name,slug) VALUES('cat-gc','General Contracting','general-contracting');
    INSERT INTO regions(id,name,slug) VALUES('reg-gta','Greater Toronto Area','greater-toronto-area')`);
  return sqlite;
}

const input = {
  userId: trade, actorUserId: admin, name: "  Example Construction Ltd. ", website: "https://example.test",
  phone: "416-555-0100", email: "", city: "Toronto", province: "Ontario",
  category: "general-contracting", region: "greater-toronto-area",
};
const n = (sqlite: DatabaseSync, table: string) => Number(sqlite.prepare(`SELECT count(*) AS n FROM ${table}`).get()?.n);

it("creates the company, owner, trade, region and finishes set-up, once", async () => {
  const sqlite = app();
  try {
    const db = binding(sqlite);
    const made = await createVpsCompanyForMember(input, db);
    expect(made.state).toBe("created");
    const org = sqlite.prepare("SELECT * FROM organizations").get();
    expect(org).toMatchObject({
      name: "Example Construction Ltd.", organization_type: "trade_company", profile_status: "approved",
      city: "Toronto", province: "Ontario", country: "Canada", phone: "416-555-0100",
      email: `trade-${trade.slice(0, 4)}@example.test`, // blank box: the account's own address
    });
    expect(String(org?.slug)).toMatch(/^example-construction-ltd-[0-9a-f]{8}$/);
    expect(sqlite.prepare("SELECT user_id,role FROM organization_members").get()).toMatchObject({ user_id: trade, role: "owner" });
    expect(n(sqlite, "organization_categories")).toBe(1);
    expect(n(sqlite, "organization_regions")).toBe(1);
    expect(sqlite.prepare("SELECT onboarding_completed AS c FROM users_profile WHERE id=?").get(trade)?.c).toBe(1);
    expect(sqlite.prepare("SELECT onboarding_completed AS c FROM users_profile WHERE id=?").get(other)?.c).toBe(0);
    expect(sqlite.prepare("SELECT actor_user_id,action FROM audit_logs").get())
      .toMatchObject({ actor_user_id: admin, action: "organization.created_by_staff" });

    expect(made).toMatchObject({ detached: 0 });
    expect(JSON.parse(String(sqlite.prepare("SELECT metadata FROM audit_logs").get()?.metadata))).not.toHaveProperty("detached_from");

    // A second tap: nothing more.
    expect(await createVpsCompanyForMember(input, db)).toEqual({ state: "has_company" });
    expect(n(sqlite, "organizations")).toBe(1);
    expect(n(sqlite, "audit_logs")).toBe(1);
  } finally {
    sqlite.close();
  }
});

it("refuses anyone who is not an active admin, and accounts that are not a business", async () => {
  const sqlite = app();
  try {
    const db = binding(sqlite);
    expect(await createVpsCompanyForMember({ ...input, actorUserId: other }, db)).toEqual({ state: "error" });
    expect(await createVpsCompanyForMember({ ...input, actorUserId: trade }, db)).toEqual({ state: "error" });
    sqlite.prepare("UPDATE users_profile SET status='suspended' WHERE id=?").run(admin);
    expect(await createVpsCompanyForMember(input, db)).toEqual({ state: "error" });
    sqlite.prepare("UPDATE users_profile SET status='active' WHERE id=?").run(admin);
    expect(await createVpsCompanyForMember({ ...input, userId: visitor }, db)).toEqual({ state: "invalid" });
    expect(n(sqlite, "organizations")).toBe(0);
  } finally {
    sqlite.close();
  }
});

it("rejects bad input and unknown trades or regions without writing", async () => {
  const sqlite = app();
  try {
    const db = binding(sqlite);
    expect(await createVpsCompanyForMember({ ...input, name: " " }, db)).toEqual({ state: "invalid" });
    expect(await createVpsCompanyForMember({ ...input, userId: "nope" }, db)).toEqual({ state: "invalid" });
    expect(await createVpsCompanyForMember({ ...input, category: "no-such-trade" }, db)).toEqual({ state: "invalid" });
    expect(await createVpsCompanyForMember({ ...input, region: "x'; DROP TABLE regions;--" }, db)).toEqual({ state: "invalid" });
    expect(n(sqlite, "organizations")).toBe(0);
    expect(sqlite.prepare("SELECT onboarding_completed AS c FROM users_profile WHERE id=?").get(trade)?.c).toBe(0);
  } finally {
    sqlite.close();
  }
});

it("leaves a member alone who already has a company or asked to join one", async () => {
  const sqlite = app();
  try {
    const db = binding(sqlite);
    sqlite.exec(`INSERT INTO organizations(id,name,slug) VALUES('org-own','Their Own Co','their-own-co')`);
    sqlite.prepare("INSERT INTO organization_join_requests(id,organization_id,user_id) VALUES('j1','org-own',?)").run(trade);
    expect(await createVpsCompanyForMember(input, db)).toEqual({ state: "pending_join" });
    sqlite.exec("DELETE FROM organization_join_requests");
    sqlite.prepare("INSERT INTO organization_members(id,organization_id,user_id,role) VALUES('m1','org-own',?,'owner')").run(trade);
    expect(await createVpsCompanyForMember(input, db)).toEqual({ state: "has_company" });
    // Suspended is still their company (the session and the admin page both count it).
    sqlite.exec("UPDATE organizations SET status='suspended' WHERE id='org-own'");
    expect(await createVpsCompanyForMember(input, db)).toEqual({ state: "has_company" });
    expect(n(sqlite, "organizations")).toBe(1);
    expect(n(sqlite, "organization_members")).toBe(1);
  } finally {
    sqlite.close();
  }
});

/** A live listing, a duplicate merged into it, and a removed one, with the trade left on the last two only. */
function leftovers(sqlite: DatabaseSync) {
  sqlite.exec(`INSERT INTO organizations(id,name,slug,profile_status) VALUES('org-kept','Kept Co','kept-co','approved');
    INSERT INTO organizations(id,name,slug,status,profile_status,merged_into)
      VALUES('org-merged','Merged Co','merged-co','deleted','suspended','org-kept');
    INSERT INTO organizations(id,name,slug,status) VALUES('org-gone','Gone Co','gone-co','deleted')`);
  sqlite.prepare("INSERT INTO organization_members(id,organization_id,user_id,role) VALUES('m-merged','org-merged',?,'owner')").run(trade);
  sqlite.prepare("INSERT INTO organization_members(id,organization_id,user_id,role) VALUES('m-gone','org-gone',?,'member')").run(trade);
  sqlite.prepare("INSERT INTO organization_members(id,organization_id,user_id,role) VALUES('m-other','org-kept',?,'owner')").run(other);
}

it("clears a member's leftover links to merged-away and removed listings, and creates their company", async () => {
  const sqlite = app();
  try {
    const db = binding(sqlite);
    leftovers(sqlite);
    const made = await createVpsCompanyForMember(input, db);
    expect(made).toMatchObject({ state: "created", detached: 2 });
    const id = made.state === "created" ? made.organizationId : "";
    expect(sqlite.prepare("SELECT organization_id,role FROM organization_members WHERE user_id=?").all(trade))
      .toEqual([{ organization_id: id, role: "owner" }]);
    // The old listings themselves, and other people's memberships, are untouched.
    expect(sqlite.prepare("SELECT id,status,merged_into FROM organizations WHERE id IN ('org-merged','org-gone') ORDER BY id").all())
      .toEqual([{ id: "org-gone", status: "deleted", merged_into: null }, { id: "org-merged", status: "deleted", merged_into: "org-kept" }]);
    expect(sqlite.prepare("SELECT user_id FROM organization_members WHERE organization_id='org-kept'").all()).toEqual([{ user_id: other }]);
    const audit = JSON.parse(String(sqlite.prepare("SELECT metadata FROM audit_logs").get()?.metadata));
    expect([...audit.detached_from].sort()).toEqual(["org-gone", "org-merged"]);
  } finally {
    sqlite.close();
  }
});

it("lists what blocks a member's company for the admin page, to admins only", async () => {
  const sqlite = app();
  try {
    const db = binding(sqlite);
    expect(await readVpsCompanyBlockers(trade, admin, db)).toEqual({ dead: [], pendingJoin: null });
    leftovers(sqlite);
    sqlite.prepare("INSERT INTO organization_join_requests(id,organization_id,user_id,created_at) VALUES('j1','org-kept',?,'2026-12-01T10:00:00Z')").run(trade);
    const seen = await readVpsCompanyBlockers(trade, admin, db);
    expect(seen.pendingJoin).toEqual({ name: "Kept Co", slug: "kept-co", createdAt: "2026-12-01T10:00:00Z" });
    expect([...seen.dead].sort((a, b) => a.name.localeCompare(b.name))).toEqual([
      { name: "Gone Co", mergedInto: null },
      { name: "Merged Co", mergedInto: { name: "Kept Co", slug: "kept-co", listed: true } },
    ]);
    expect(await readVpsCompanyBlockers(trade, other, db)).toEqual({ dead: [], pendingJoin: null });
    expect(await readVpsCompanyBlockers("nope", admin, db)).toEqual({ dead: [], pendingJoin: null });
  } finally {
    sqlite.close();
  }
});

it("changes nothing when the member gets a company between the read and the save", async () => {
  const sqlite = app();
  try {
    const plain = binding(sqlite);
    const db: D1Binding = { prepare: plain.prepare, async batch<T>(statements: D1Statement[]) {
      sqlite.exec(`INSERT INTO organizations(id,name,slug) VALUES('org-late','Late Co','late-co')`);
      sqlite.prepare("INSERT INTO organization_members(id,organization_id,user_id,role) VALUES('m-late','org-late',?,'owner')").run(trade);
      return plain.batch<T>(statements);
    } };
    expect(await createVpsCompanyForMember(input, db)).toEqual({ state: "already" });
    expect(n(sqlite, "organizations")).toBe(1);
    expect(n(sqlite, "audit_logs")).toBe(0);
  } finally {
    sqlite.close();
  }
});

it("writes nothing when any step fails", async () => {
  const sqlite = app();
  try {
    const db = binding(sqlite);
    sqlite.exec("CREATE TRIGGER block_audit BEFORE INSERT ON audit_logs BEGIN SELECT RAISE(ABORT,'blocked'); END");
    await expect(createVpsCompanyForMember(input, db)).rejects.toThrow("blocked");
    expect(n(sqlite, "organizations")).toBe(0);
    expect(n(sqlite, "organization_members")).toBe(0);
    expect(sqlite.prepare("SELECT onboarding_completed AS c FROM users_profile WHERE id=?").get(trade)?.c).toBe(0);
  } finally {
    sqlite.close();
  }
});
