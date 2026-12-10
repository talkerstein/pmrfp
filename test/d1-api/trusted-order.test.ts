import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { expect, it } from "vitest";
import {
  listVpsTrustedIntros, recordVpsTrustedQuote, reorderVpsTrustedTrades, toggleVpsTrustedTrade,
} from "../../src/lib/trusted/native";
import type { D1Binding, D1Statement } from "../../src/lib/d1/contracts";
import type { SessionContext } from "../../src/lib/access/access";

function d1(db: DatabaseSync): D1Binding {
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
    prepare,
    batch: async <T>(statements: D1Statement[]) => {
      db.exec("BEGIN");
      try {
        const results = await Promise.all(statements.map(statement => statement.all<T>()));
        db.exec("COMMIT");
        return results;
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
  };
}

/** Two realtors, six listed vendors; `realtor` has all six saved (the sixth while on Realtor Pro, since lapsed). */
async function seed(db: DatabaseSync) {
  db.exec(readFileSync("d1/production-staging-copy-2026-11-05.sql", "utf8"));
  db.exec(readFileSync("deploy/vps/customer-app-authority.sql", "utf8"));
  db.exec(`INSERT INTO _customer_app_authority VALUES(1,'native-v1');
    INSERT INTO _auth_users VALUES('realtor'),('rival'),('trade');
    INSERT INTO users_profile(id,email,full_name,primary_role) VALUES
      ('realtor','realtor@example.test','Listed Realtor','real_estate_agent'),
      ('rival','rival@example.test','Rival Realtor','real_estate_agent'),
      ('trade','trade@example.test','Listed Trade','trade');
    INSERT INTO organizations(id,name,slug,organization_type,status,profile_status)
      VALUES('broker','Broker','broker','owner','active','approved');
    INSERT INTO organization_members(id,organization_id,user_id) VALUES('member','broker','realtor');`);
  for (let i = 1; i <= 6; i++) db.prepare(`INSERT INTO organizations(id,name,slug,organization_type,status,profile_status,email)
    VALUES(?,?,?,'trade_company','active','approved',?)`).run(`vendor-${i}`, `Vendor ${i}`, `vendor-${i}`, `vendor-${i}@example.test`);
  const connection = d1(db);
  const realtor = { userId: "realtor", profile: { full_name: "Listed Realtor" }, organization: { id: "broker", name: "Broker" } } as SessionContext;
  const rival = { userId: "rival", profile: { full_name: "Rival Realtor" }, organization: null } as unknown as SessionContext;
  db.exec("INSERT INTO subscriptions(id,organization_id,tier,status) VALUES('pro','broker','realtor','active')");
  for (let i = 1; i <= 6; i++) expect(await toggleVpsTrustedTrade(realtor, `vendor-${i}`, connection)).toMatchObject({ saved: true });
  db.exec("UPDATE subscriptions SET status='canceled'");
  const quote = (handle: string, organizationId: string, name = "Client") => recordVpsTrustedQuote({
    handle, organizationId, name, email: "client@example.test", message: "Please quote the repairs.", phone: "" }, connection);
  const saved = () => (db.prepare("SELECT organization_id FROM trusted_list_items WHERE owner_id='realtor' ORDER BY position,organization_id")
    .all() as { organization_id: string }[]).map(row => row.organization_id);
  return { connection, realtor, rival, quote, saved };
}

it("lets only the owner reorder, and the order decides which five a free page shows", async () => {
  const db = new DatabaseSync(":memory:");
  try {
    const { connection, quote, saved } = await seed(db);
    const start = ["vendor-1", "vendor-2", "vendor-3", "vendor-4", "vendor-5", "vendor-6"];
    expect(saved()).toEqual(start);
    // Free page: the sixth trade is not shown, so a client cannot reach it.
    expect(await quote("listed-realtor", "vendor-6")).toBeNull();
    expect(await quote("listed-realtor", "vendor-5")).toMatchObject({ tradeName: "Vendor 5" });

    // Nobody else can move the owner's trades; a made-up or repeated id changes nothing.
    const wanted = ["vendor-6", "vendor-1", "vendor-2", "vendor-3", "vendor-4", "vendor-5"];
    expect(await reorderVpsTrustedTrades("rival", wanted, connection)).toBeNull();
    expect(await reorderVpsTrustedTrades("trade", wanted, connection)).toBeNull();
    expect(await reorderVpsTrustedTrades("realtor", ["vendor-6", "vendor-9"], connection)).toBeNull();
    expect(await reorderVpsTrustedTrades("realtor", ["vendor-6", "vendor-6"], connection)).toBeNull();
    expect(saved()).toEqual(start);

    expect(await reorderVpsTrustedTrades("realtor", wanted, connection)).toBe("listed-realtor");
    expect(saved()).toEqual(wanted);
    expect(await quote("listed-realtor", "vendor-6")).toMatchObject({ tradeName: "Vendor 6" });
    expect(await quote("listed-realtor", "vendor-5")).toBeNull();

    // A trade the editor doesn't show (its listing is suspended) keeps its slot.
    db.exec("UPDATE organizations SET status='suspended' WHERE id='vendor-1'");
    expect(await reorderVpsTrustedTrades("realtor", ["vendor-2", "vendor-6", "vendor-3", "vendor-4", "vendor-5"], connection)).toBe("listed-realtor");
    expect(saved()).toEqual(["vendor-2", "vendor-1", "vendor-6", "vendor-3", "vendor-4", "vendor-5"]);
  } finally {
    db.close();
  }
});

it("shows an owner only the quote requests sent through their own page", async () => {
  const db = new DatabaseSync(":memory:");
  try {
    const { connection, rival, quote } = await seed(db);
    expect(await toggleVpsTrustedTrade(rival, "vendor-1", connection)).toMatchObject({ saved: true, handle: "rival-realtor" });
    expect(await listVpsTrustedIntros("realtor", connection)).toEqual([]);

    expect(await quote("listed-realtor", "vendor-1", "Sarah")).not.toBeNull();
    expect(await quote("listed-realtor", "vendor-2", "Omar")).not.toBeNull();
    expect(await quote("rival-realtor", "vendor-1", "Priya")).not.toBeNull();
    // Requests that did not come through a trusted-trades page, even for the same trade.
    db.exec(`INSERT INTO contact_requests(id,request_type,requester_name,target_organization_id,message) VALUES
      ('direct','directory_intro','Direct','vendor-1','Found you in the directory.'),
      ('spam','directory_intro','Spammer','vendor-1','[Quote request via /trusted/listed-realtor] buy now'),
      ('lookalike','directory_intro','Lookalike','vendor-1','[Quote request via /trusted/listed-realtor-2] hello')`);
    db.exec("UPDATE contact_requests SET status='spam' WHERE id='spam'");
    // A request older than the owner's page is someone else's history with that link.
    db.exec(`INSERT INTO contact_requests(id,request_type,requester_name,target_organization_id,message,created_at) VALUES
      ('old','directory_intro','Old','vendor-1','[Quote request via /trusted/listed-realtor] earlier owner','2020-01-01T00:00:00.000Z')`);

    const mine = await listVpsTrustedIntros("realtor", connection);
    expect(mine.map(row => row.name).sort()).toEqual(["Omar", "Sarah"]);
    expect(mine.find(row => row.name === "Omar")).toMatchObject({ organizationId: "vendor-2" });
    expect((await listVpsTrustedIntros("rival", connection)).map(row => row.name)).toEqual(["Priya"]);
    expect(await listVpsTrustedIntros("trade", connection)).toEqual([]);
  } finally {
    db.close();
  }
});
