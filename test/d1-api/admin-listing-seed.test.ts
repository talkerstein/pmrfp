import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { expect, it } from "vitest";
import type { D1Binding, D1Statement } from "@/lib/d1/contracts";
import { publishListingSeed, publishListingSeedAsSystem, validListingSeed, type ListingSeed } from "@/lib/d1/vps-listing-seeds";
import { LISTING_SEEDS } from "@/data/listing-seeds";

/**
 * Staff "Publish listing" (/admin/portfolio-imports) for a listing kept in
 * src/data/listing-seeds, on a copy of the live table layout. Synthetic people.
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

function app() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(readFileSync("d1/production-staging-copy-2026-11-05.sql", "utf8"));
  sqlite.exec(readFileSync("deploy/vps/customer-app-authority.sql", "utf8"));
  sqlite.exec("INSERT INTO _customer_app_authority VALUES(1,'native-v1')");
  for (const [user, role] of [[admin, "admin"], [trade, "trade"]] as const) {
    sqlite.prepare("INSERT INTO _auth_users(id) VALUES(?)").run(user);
    sqlite.prepare("INSERT INTO users_profile(id,email,primary_role,onboarding_completed) VALUES(?,?,?,1)")
      .run(user, `${role}-${user.slice(0, 4)}@example.test`, role);
  }
  sqlite.exec(`INSERT INTO trade_categories(id,name,slug) VALUES('cat-ar','Appliance Repair','appliance-repair');
    INSERT INTO regions(id,name,slug) VALUES('reg-gta','Greater Toronto Area','greater-toronto-area'),('reg-tor','Toronto','toronto'),('reg-ott','Ottawa','ottawa');
    INSERT INTO property_types(id,name,slug) VALUES('pt-condo','Condominium','condominium')`);
  return sqlite;
}

const seed = LISTING_SEEDS.find((s) => s.slug === "goldstar-appliance-repair") as ListingSeed;
const n = (sqlite: DatabaseSync, table: string) => Number(sqlite.prepare(`SELECT count(*) AS n FROM ${table}`).get()?.n);

it("every listing seed in the repository is valid", () => {
  expect(LISTING_SEEDS.length).toBeGreaterThan(0);
  for (const s of LISTING_SEEDS) expect(validListingSeed(s), s.slug).toBe(true);
});

it("publishes the listing approved and public, with known trades, areas and property types, once", async () => {
  const sqlite = app();
  try {
    const db = binding(sqlite);
    const made = await publishListingSeed(seed, admin, db);
    expect(made).toEqual({ state: "created", slug: seed.slug, categories: 1, regions: 3, propertyTypes: 1 });
    expect(sqlite.prepare("SELECT * FROM organizations").get()).toMatchObject({
      id: seed.id, name: "Gold Star Appliance Repair", slug: "goldstar-appliance-repair", organization_type: "trade_company",
      profile_status: "approved", public_contact_visibility: "show_contact", status: "active", country: "Canada",
      logo_url: "/logos/goldstar-appliance-repair.png", is_demo: 0,
    });
    expect(sqlite.prepare("SELECT actor_user_id,action,entity_id FROM audit_logs").get())
      .toMatchObject({ actor_user_id: admin, action: "organization.published_from_seed", entity_id: seed.id });

    const again = await publishListingSeed(seed, admin, db);
    expect(again.state).toBe("already");
    expect(n(sqlite, "organizations")).toBe(1);
    expect(n(sqlite, "organization_regions")).toBe(3);
    expect(n(sqlite, "organization_categories")).toBe(1);
  } finally {
    sqlite.close();
  }
});

it("never overwrites a listing that already exists", async () => {
  const sqlite = app();
  try {
    sqlite.prepare("INSERT INTO organizations(id,name,slug,profile_status) VALUES(?,?,?,?)")
      .run("0f0f0f0f-0000-4000-8000-000000000001", "Owner Edited Name", seed.slug, "approved");
    const result = await publishListingSeed(seed, admin, binding(sqlite));
    expect(result.state).toBe("already");
    expect(sqlite.prepare("SELECT name FROM organizations WHERE slug=?").get(seed.slug)?.name).toBe("Owner Edited Name");
  } finally {
    sqlite.close();
  }
});

it("refuses anyone who is not an active admin, and writes nothing", async () => {
  const sqlite = app();
  try {
    expect((await publishListingSeed(seed, trade, binding(sqlite))).state).toBe("not_admin");
    expect(n(sqlite, "organizations")).toBe(0);
    expect(n(sqlite, "audit_logs")).toBe(0);
  } finally {
    sqlite.close();
  }
});

it("publishes on first visit with no admin (repo seed is the approval), never overwriting", async () => {
  const sqlite = app();
  try {
    const db = binding(sqlite);
    expect((await publishListingSeedAsSystem(seed, db)).state).toBe("created");
    expect(sqlite.prepare("SELECT profile_status,status FROM organizations WHERE slug=?").get(seed.slug))
      .toMatchObject({ profile_status: "approved", status: "active" });
    expect(sqlite.prepare("SELECT actor_user_id,action FROM audit_logs").get())
      .toMatchObject({ actor_user_id: null, action: "organization.published_from_seed" });
    sqlite.prepare("UPDATE organizations SET name='Owner Edited Name' WHERE slug=?").run(seed.slug);
    expect((await publishListingSeedAsSystem(seed, db)).state).toBe("already");
    expect(sqlite.prepare("SELECT name FROM organizations WHERE slug=?").get(seed.slug)?.name).toBe("Owner Edited Name");
    expect(n(sqlite, "organizations")).toBe(1);
  } finally {
    sqlite.close();
  }
});
