import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { D1Binding, D1Statement } from "@/lib/d1/contracts";
import {
  addTask, addVendor, createProperty, deleteProperty, linkRecord, loadCommandCentre, loadProperty, propertiesReady,
  removeVendor, resetPropertiesReady, setPropertyArchived, setTaskDone, unlinkRecord, updateProperty, type Scope,
} from "@/lib/properties/store";
import { buildAttention, type PropertyInput } from "@/lib/properties/rules";

const OWNER = "00000000-0000-4000-8000-0000000000a1";
const MEMBER = "00000000-0000-4000-8000-0000000000a2";
const STRANGER = "00000000-0000-4000-8000-0000000000b1";
const ORG = "00000000-0000-4000-8000-0000000000c1";
const OTHER_ORG = "00000000-0000-4000-8000-0000000000c2";
const TRADE_ORG = "00000000-0000-4000-8000-0000000000c3";

const owner: Scope = { userId: OWNER, orgId: ORG };
const member: Scope = { userId: MEMBER, orgId: ORG };
/** A real PM of another company, pointing at this company's records. */
const stranger: Scope = { userId: STRANGER, orgId: ORG };

const tower: PropertyInput = {
  name: "Harbour Tower", address: "10 Queens Quay W", city: "Toronto", province: "Ontario", postal_code: "M5J 2R9",
  property_type: "condo", units: 220, notes: null,
};

function binding(sqlite: DatabaseSync): D1Binding {
  const prepare = (sql: string, params: (string | number | null)[] = []): D1Statement => ({
    bind: (...values) => prepare(sql, values),
    first: async <T>() => (sqlite.prepare(sql).get(...params) ?? null) as T | null,
    all: async <T>() => {
      const results = sqlite.prepare(sql).all(...params) as T[];
      return { success: true, results, meta: { changes: Number(sqlite.prepare("SELECT changes() AS n").get()?.n) } };
    },
    run: async () => ({ success: true, results: [], meta: { changes: Number(sqlite.prepare(sql).run(...params).changes) } }),
  });
  return {
    prepare,
    async batch<T>(statements: D1Statement[]) {
      sqlite.exec("BEGIN");
      try {
        const out = [];
        for (const statement of statements) out.push(await statement.all<T>());
        sqlite.exec("COMMIT");
        return out;
      } catch (error) {
        sqlite.exec("ROLLBACK");
        throw error;
      }
    },
  };
}

let sqlite: DatabaseSync;
let db: D1Binding;

function seedSchema(withProperties = true) {
  sqlite.exec(readFileSync("d1/production-staging-copy-2026-11-05.sql", "utf8"));
  sqlite.exec(readFileSync("deploy/vps/customer-app-authority.sql", "utf8"));
  sqlite.exec("INSERT INTO _customer_app_authority VALUES(1,'native-v1')");
  for (const [id, role] of [[OWNER, "property_manager"], [MEMBER, "property_manager"], [STRANGER, "property_manager"]]) {
    sqlite.prepare("INSERT INTO _auth_users(id) VALUES(?)").run(id);
    sqlite.prepare("INSERT INTO users_profile(id,email,primary_role,full_name) VALUES(?,?,?,?)").run(id, `${id}@example.test`, role, `Person ${id.slice(-2)}`);
  }
  sqlite.prepare("INSERT INTO organizations(id,name,slug,organization_type) VALUES(?,'Harbour PM','harbour-pm','property_manager')").run(ORG);
  sqlite.prepare("INSERT INTO organizations(id,name,slug,organization_type) VALUES(?,'Other PM','other-pm','property_manager')").run(OTHER_ORG);
  sqlite.prepare("INSERT INTO organizations(id,name,slug,organization_type,email) VALUES(?,'Lift Co','lift-co','trade_company','service@liftco.test')").run(TRADE_ORG);
  sqlite.prepare("INSERT INTO organization_members(id,organization_id,user_id,role) VALUES('m1',?,?,'owner')").run(ORG, OWNER);
  sqlite.prepare("INSERT INTO organization_members(id,organization_id,user_id,role) VALUES('m2',?,?,'member')").run(ORG, MEMBER);
  sqlite.prepare("INSERT INTO organization_members(id,organization_id,user_id,role) VALUES('m3',?,?,'owner')").run(OTHER_ORG, STRANGER);
  if (withProperties) sqlite.exec(readFileSync("deploy/vps/pm-properties.sql", "utf8"));
}

const count = (sql: string, ...params: (string | number)[]) => Number(sqlite.prepare(sql).get(...params)?.n);
const activity = (propertyId: string) =>
  sqlite.prepare("SELECT action,subject,record_type,user_id FROM pm_property_activity WHERE property_id=? ORDER BY created_at,rowid").all(propertyId);

beforeEach(() => {
  sqlite = new DatabaseSync(":memory:");
  db = binding(sqlite);
  resetPropertiesReady();
});
afterEach(() => sqlite.close());

describe("pm-properties.sql", () => {
  it("only adds the five tables, and can be applied twice", () => {
    seedSchema(false);
    const before = sqlite.prepare("SELECT name,sql FROM sqlite_master WHERE type='table' ORDER BY name").all();
    const migration = readFileSync("deploy/vps/pm-properties.sql", "utf8");
    sqlite.exec(migration);
    sqlite.exec(migration);
    const after = sqlite.prepare("SELECT name,sql FROM sqlite_master WHERE type='table' ORDER BY name").all();
    const added = after.filter((t) => !before.some((b) => b.name === t.name)).map((t) => t.name);
    expect(added.sort()).toEqual(["pm_properties", "pm_property_activity", "pm_property_links", "pm_property_tasks", "pm_property_vendors"]);
    // Every table that was there is unchanged.
    for (const table of before) expect(after.find((t) => t.name === table.name)).toEqual(table);
    // Nothing but new tables and indexes (the rollback lines are comments).
    const statements = migration.replace(/--[^\n]*/g, "").split(";").map((s) => s.trim()).filter(Boolean);
    expect(statements.length).toBe(12); // 5 tables, 7 indexes
    for (const s of statements) expect(s).toMatch(/^CREATE (TABLE|INDEX) IF NOT EXISTS pm_/);
  });

  it("reports not ready until the tables exist", async () => {
    seedSchema(false);
    expect(await propertiesReady(db)).toBe(false);
    sqlite.exec(readFileSync("deploy/vps/pm-properties.sql", "utf8"));
    resetPropertiesReady();
    expect(await propertiesReady(db)).toBe(true);
  });

  it("rejects rows the app would never write", () => {
    seedSchema();
    const insert = (name: string, country = "CA") => () =>
      sqlite.prepare("INSERT INTO pm_properties(id,organization_id,name,country) VALUES(?,?,?,?)").run("00000000-0000-4000-8000-0000000000f1", ORG, name, country);
    expect(insert("   ")).toThrow();
    expect(insert("Fine", "MX")).toThrow();
    expect(insert("x".repeat(161))).toThrow();
  });
});

describe("property store", () => {
  beforeEach(() => seedSchema());

  it("keeps each company's properties to its own active members", async () => {
    const id = await createProperty(member, tower, "CA", db);
    expect(id).toBeTruthy();
    expect(await createProperty(stranger, tower, "CA", db)).toBeNull();
    expect(count("SELECT count(*) AS n FROM pm_properties")).toBe(1);

    const theirs = await loadCommandCentre(stranger, db);
    expect(theirs.properties).toEqual([]);
    expect(await loadProperty(stranger, id!, db)).toBeNull();
    expect(await loadProperty({ userId: STRANGER, orgId: OTHER_ORG }, id!, db)).toBeNull();
    expect(await updateProperty(stranger, id!, { ...tower, name: "Hijacked" }, db)).toBe(false);

    // A suspended member loses access too.
    sqlite.prepare("UPDATE users_profile SET status='suspended' WHERE id=?").run(MEMBER);
    expect((await loadCommandCentre(member, db)).properties).toEqual([]);
    sqlite.prepare("UPDATE users_profile SET status='active' WHERE id=?").run(MEMBER);

    const mine = await loadCommandCentre(member, db);
    expect(mine.properties).toMatchObject([{ id, name: "Harbour Tower", units: 220, country: "CA", archived_at: null }]);
  });

  it("writes nothing unless the database is the native app authority", async () => {
    sqlite.exec("DELETE FROM _customer_app_authority");
    expect(await createProperty(owner, tower, "CA", db)).toBeNull();
    expect(count("SELECT count(*) AS n FROM pm_properties")).toBe(0);
  });

  it("records every change in the property's history, with who made it", async () => {
    const id = (await createProperty(owner, tower, "CA", db))!;
    expect(await updateProperty(member, id, { ...tower, units: 230 }, db)).toBe(true);
    const vendor = (await addVendor(member, id, { vendor_name: "Lift Co", trade_slug: null, service: "Elevator maintenance",
      contact_name: null, contact_email: "service@liftco.test", contact_phone: null, notes: null }, db))!;
    expect(vendor).toBeTruthy();
    expect(await removeVendor(member, id, vendor, db)).toBe(true);
    expect(activity(id)).toEqual([
      { action: "property_added", subject: "Harbour Tower", record_type: null, user_id: OWNER },
      { action: "property_updated", subject: "Harbour Tower", record_type: null, user_id: MEMBER },
      { action: "vendor_assigned", subject: "Lift Co", record_type: null, user_id: MEMBER },
      { action: "vendor_removed", subject: "Lift Co", record_type: null, user_id: MEMBER },
    ]);
    const workspace = (await loadProperty(member, id, db))!;
    expect(workspace.activity.map((a) => a.action)).toEqual(["vendor_removed", "vendor_assigned", "property_updated", "property_added"]);
    expect(workspace.activity[3].user_name).toBe("Person a1");
  });

  it("matches an assigned vendor to its PMRFP company by email", async () => {
    const id = (await createProperty(owner, tower, "CA", db))!;
    await addVendor(owner, id, { vendor_name: "Lift Co", trade_slug: null, service: null, contact_name: null,
      contact_email: "service@liftco.test", contact_phone: null, notes: null }, db);
    await addVendor(owner, id, { vendor_name: "Window Washers", trade_slug: null, service: null, contact_name: null,
      contact_email: null, contact_phone: null, notes: null }, db);
    const { vendors } = (await loadProperty(owner, id, db))!;
    expect(vendors.map((v) => [v.vendor_name, v.vendor_organization_id])).toEqual([["Lift Co", TRADE_ORG], ["Window Washers", null]]);
    expect(vendors[0].vendor_slug).toBe("lift-co");
  });

  it("links a vendor to a PMRFP company from the user's own Trusted trades list only", async () => {
    const id = (await createProperty(owner, tower, "CA", db))!;
    const plain = { trade_slug: null, service: null, contact_name: null, contact_email: null, contact_phone: null, notes: null };
    // Not on the list yet: the company id is ignored.
    await addVendor(owner, id, { ...plain, vendor_name: "Guess" }, db, TRADE_ORG);
    sqlite.exec(`INSERT INTO trusted_lists(owner_id,handle,display_name) VALUES('${OWNER}','harbour','Harbour PM')`);
    sqlite.exec(`INSERT INTO trusted_list_items(owner_id,organization_id) VALUES('${OWNER}','${TRADE_ORG}')`);
    await addVendor(owner, id, { ...plain, vendor_name: "Lift Co" }, db, TRADE_ORG);
    // Someone else's list does not count for the member.
    await addVendor(member, id, { ...plain, vendor_name: "Member guess" }, db, TRADE_ORG);
    const { vendors } = (await loadProperty(owner, id, db))!;
    expect(vendors.map((v) => [v.vendor_name, v.vendor_organization_id])).toEqual([["Guess", null], ["Lift Co", TRADE_ORG], ["Member guess", null]]);
  });

  it("completes a repeating task by adding the next one, once", async () => {
    const id = (await createProperty(owner, tower, "CA", db))!;
    const task = (await addTask(member, id, { title: "Annual fire inspection", details: null, kind: "inspection", priority: "high",
      due_on: "2026-12-20", repeat_months: 12, vendor_id: null }, db))!;
    expect(task).toBeTruthy();
    const done = await setTaskDone(member, id, task, true, new Date("2026-12-18T15:00:00Z"), db);
    expect(done).toEqual({ ok: true, next: "2027-12-20" });
    expect(await setTaskDone(member, id, task, true, new Date("2026-12-18T15:01:00Z"), db)).toEqual({ ok: false, next: null });
    const rows = sqlite.prepare("SELECT title,status,due_on,repeat_months,completed_by FROM pm_property_tasks ORDER BY due_on").all();
    expect(rows).toEqual([
      { title: "Annual fire inspection", status: "done", due_on: "2026-12-20", repeat_months: 12, completed_by: MEMBER },
      { title: "Annual fire inspection", status: "open", due_on: "2027-12-20", repeat_months: 12, completed_by: null },
    ]);
    expect(await setTaskDone(stranger, id, task, false, new Date(), db)).toEqual({ ok: false, next: null });
    expect(await setTaskDone(member, id, task, false, new Date(), db)).toEqual({ ok: true, next: null });
    expect(activity(id).map((a) => a.action)).toEqual(["property_added", "task_added", "task_done", "task_reopened"]);
  });

  it("only lets a task name a vendor assigned to the same property", async () => {
    const a = (await createProperty(owner, tower, "CA", db))!;
    const b = (await createProperty(owner, { ...tower, name: "Bay Lofts" }, "CA", db))!;
    const vendorOfB = (await addVendor(owner, b, { vendor_name: "Roof Pros", trade_slug: null, service: null, contact_name: null,
      contact_email: null, contact_phone: null, notes: null }, db))!;
    const base = { title: "Roof check", details: null, kind: "maintenance" as const, priority: "normal" as const, due_on: null, repeat_months: 0 as const };
    expect(await addTask(owner, a, { ...base, vendor_id: vendorOfB }, db)).toBeNull();
    expect(await addTask(owner, b, { ...base, vendor_id: vendorOfB }, db)).toBeTruthy();
  });

  it("links only the company's own records, once each, and unlinks them", async () => {
    const id = (await createProperty(owner, tower, "CA", db))!;
    sqlite.prepare("INSERT INTO service_contracts(id,organization_id,service_detail,building_name) VALUES('own-contract',?,'Snow removal','Harbour Tower')").run(ORG);
    sqlite.prepare("INSERT INTO service_contracts(id,organization_id,service_detail) VALUES('their-contract',?,'Snow removal')").run(OTHER_ORG);
    sqlite.prepare(`INSERT INTO rfp_posts(id,title,slug,status,posted_by_user_id,keep_alive_token)
      VALUES('member-rfp','Lobby repaint','lobby-repaint','published',?,'t1')`).run(MEMBER);
    sqlite.prepare(`INSERT INTO rfp_posts(id,title,slug,status,posted_by_user_id,keep_alive_token)
      VALUES('their-rfp','Their repaint','their-repaint','published',?,'t2')`).run(STRANGER);

    expect(await linkRecord(member, id, "contract", "own-contract", db)).toBe(true);
    expect(await linkRecord(member, id, "contract", "own-contract", db)).toBe(false);
    expect(await linkRecord(member, id, "contract", "their-contract", db)).toBe(false);
    expect(await linkRecord(stranger, id, "contract", "own-contract", db)).toBe(false);
    expect(await linkRecord(owner, id, "rfp", "member-rfp", db)).toBe(true);
    expect(await linkRecord(owner, id, "rfp", "their-rfp", db)).toBe(false);
    expect(count("SELECT count(*) AS n FROM pm_property_links")).toBe(2);

    expect(await unlinkRecord(stranger, id, "contract", "own-contract", "Snow removal", db)).toBe(false);
    expect(await unlinkRecord(member, id, "contract", "own-contract", "Snow removal", db)).toBe(true);
    expect(activity(id).filter((a) => a.record_type)).toEqual([
      { action: "record_linked", subject: "Snow removal", record_type: "contract", user_id: MEMBER },
      { action: "record_linked", subject: "Lobby repaint", record_type: "rfp", user_id: OWNER },
      { action: "record_unlinked", subject: "Snow removal", record_type: "contract", user_id: MEMBER },
    ]);
    // The contract itself is untouched.
    expect(sqlite.prepare("SELECT id,organization_id,service_detail FROM service_contracts WHERE id='own-contract'").get())
      .toEqual({ id: "own-contract", organization_id: ORG, service_detail: "Snow removal" });
  });

  it("lets only owners and admins archive, restore and delete; archived properties take no changes", async () => {
    const id = (await createProperty(member, tower, "CA", db))!;
    expect((await loadProperty(member, id, db))!.canAdmin).toBe(false);
    expect((await loadProperty(owner, id, db))!.canAdmin).toBe(true);
    expect(await setPropertyArchived(member, id, true, db)).toBe(false);
    expect(await deleteProperty(owner, id, db)).toBe(false); // must be archived first
    expect(await setPropertyArchived(owner, id, true, db)).toBe(true);
    expect(await addTask(member, id, { title: "Late task", details: null, kind: "other", priority: "low", due_on: null, repeat_months: 0, vendor_id: null }, db)).toBeNull();
    expect(await updateProperty(owner, id, tower, db)).toBe(false);
    expect(await setPropertyArchived(owner, id, false, db)).toBe(true);
    expect(activity(id).map((a) => a.action)).toEqual(["property_added", "property_archived", "property_restored"]);

    await addTask(member, id, { title: "Boiler service", details: null, kind: "maintenance", priority: "normal", due_on: null, repeat_months: 0, vendor_id: null }, db);
    sqlite.prepare("INSERT INTO service_contracts(id,organization_id,service_detail) VALUES('kept',?,'Janitorial')").run(ORG);
    await linkRecord(owner, id, "contract", "kept", db);
    await setPropertyArchived(owner, id, true, db);
    expect(await deleteProperty(member, id, db)).toBe(false);
    expect(await deleteProperty(owner, id, db)).toBe(true);
    for (const table of ["pm_properties", "pm_property_tasks", "pm_property_links", "pm_property_activity", "pm_property_vendors"]) {
      expect(count(`SELECT count(*) AS n FROM ${table}`)).toBe(0);
    }
    expect(count("SELECT count(*) AS n FROM service_contracts WHERE id='kept'")).toBe(1);
  });

  it("feeds the attention list from real rows only", async () => {
    const empty = await loadCommandCentre(owner, db);
    expect(buildAttention({ ...empty, today: "2026-12-11" })).toEqual([]);

    const id = (await createProperty(owner, tower, "CA", db))!;
    sqlite.prepare(`INSERT INTO vendor_certificates(id,organization_id,vendor_name,contact_email,cert_type,expires_on)
      VALUES('lift-cert',?,'Lift Co','service@liftco.test','general_liability','2026-12-20')`).run(ORG);
    await addVendor(owner, id, { vendor_name: "Lift Co", trade_slug: null, service: null, contact_name: null,
      contact_email: "service@liftco.test", contact_phone: null, notes: null }, db);
    const data = await loadCommandCentre(owner, db);
    const items = buildAttention({ ...data, today: "2026-12-11" });
    expect(items.map((i) => [i.kind, i.subject, i.propertyIds])).toEqual([
      ["cert_expiring", "Lift Co", [id]],
      ["no_roster", "", [id]],
    ]);
  });
});
