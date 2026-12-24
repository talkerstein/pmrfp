import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { D1Binding, D1Statement } from "@/lib/d1/contracts";
import { claimD1SavedAlerts, readD1SavedAlerts, releaseAlertReceipts } from "@/lib/d1/saved-alerts";
import { emptyRoom, writeRoom, type Room } from "@/lib/bid-room/model";
import { listRooms, loadRoom, saveRoom } from "@/lib/bid-room/store";

/** The Bid Room's own SQL against the live database's schema. */
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const PRO = id(1), FREE = id(2), RIVAL = id(3), SUPPLIER = id(4);
const PRO_ORG = id(11), FREE_ORG = id(12), RIVAL_ORG = id(13), SUPPLIER_ORG = id(14);
const ROOF = id(101), DRAFT = id(102), ENDED = id(103), DEMO = id(104);
const day = 86_400_000;
const from = (ms: number) => new Date(Date.now() + ms).toISOString();

let sqlite: DatabaseSync;
let db: D1Binding;
let asked: { sql: string; params: (string | number | null)[] }[] = [];

function binding(): D1Binding {
  const prepare = (sql: string, params: (string | number | null)[] = []): D1Statement => ({
    bind: (...values) => prepare(sql, values),
    first: async <T>() => (sqlite.prepare(sql).get(...params) ?? null) as T | null,
    all: async <T>() => {
      asked.push({ sql, params });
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

const run = (sql: string, ...params: (string | number | null)[]) => sqlite.prepare(sql).run(...params);
const count = (sql: string, ...params: (string | number)[]) => Number(sqlite.prepare(sql).get(...params)?.n);
const tender = (rfpId: string, slug: string, over: Record<string, string | number | null> = {}) => {
  const row = { id: rfpId, title: `Title of ${slug}`, slug, summary: "A summary", status: "published", source_type: "public_source", city: "Toronto", province: "Ontario", region_id: "toronto", deadline: "2027-01-05", is_demo: 0, keep_alive_token: slug, ...over };
  run(`INSERT INTO rfp_posts(${Object.keys(row).join(",")}) VALUES(${Object.keys(row).map(() => "?").join(",")})`, ...Object.values(row));
};
const plan = (org: string, tier: string | null, status = "active") => {
  run("DELETE FROM subscriptions WHERE organization_id=?", org);
  if (tier) run("INSERT INTO subscriptions(id,organization_id,status,tier) VALUES(?,?,?,?)", `s-${org}`, org, status, tier);
};
const trial = (org: string, endsIn: number) => {
  run("DELETE FROM trade_trials WHERE organization_id=?", org);
  run("INSERT INTO trade_trials(organization_id,started_at,ends_at,source) VALUES(?,?,?,'bid_room')", org, from(-20 * day), from(endsIn));
};

beforeEach(() => {
  sqlite = new DatabaseSync(":memory:");
  asked = [];
  db = binding();
  sqlite.exec("PRAGMA foreign_keys=ON");
  sqlite.exec(readFileSync("d1/production-staging-copy-2026-11-05.sql", "utf8"));
  sqlite.exec(readFileSync("deploy/vps/customer-app-authority.sql", "utf8"));
  sqlite.exec("INSERT INTO _customer_app_authority VALUES(1,'native-v1')");
  run("INSERT INTO regions(id,name,slug) VALUES('toronto','Toronto','toronto')");
  run("INSERT INTO trade_categories(id,name,slug) VALUES('roofing','Roofing','roofing')");
  const orgs = [[PRO, PRO_ORG, "trade_company"], [FREE, FREE_ORG, "trade_company"], [RIVAL, RIVAL_ORG, "trade_company"], [SUPPLIER, SUPPLIER_ORG, "supplier"]];
  for (const [user, org, type] of orgs) {
    run("INSERT INTO _auth_users(id) VALUES(?)", user);
    run("INSERT INTO users_profile(id,email,primary_role,full_name) VALUES(?,?,'trade','Someone')", user, `${user}@example.test`);
    run("INSERT INTO organizations(id,name,slug,organization_type) VALUES(?,?,?,?)", org, `Org ${org.slice(-2)}`, `org-${org.slice(-2)}`, type);
    run("INSERT INTO organization_members(id,organization_id,user_id,role) VALUES(?,?,?,'owner')", `m-${user}`, org, user);
  }
  plan(PRO_ORG, "pro");
  plan(RIVAL_ORG, "featured");
  tender(ROOF, "roof");
  run("INSERT INTO rfp_categories(id,rfp_id,category_id) VALUES('rc1',?,'roofing')", ROOF);
  tender(DRAFT, "draft", { status: "draft" });
  tender(ENDED, "ended", { status: "expired", source_type: "property_manager_direct" });
  tender(DEMO, "demo", { is_demo: 1 });
});
afterEach(() => sqlite.close());

const room = (over: Partial<Room> = {}): Room => ({ ...emptyRoom(), ...over });
/** Each call is another page, unless it says which. */
let pages = 0;
const save = (userId: string, over: Partial<Room>, rev = 0, slug = "roof", by = `page-${++pages}`, seq = 1) => saveRoom(db, { userId, slug, room: room(over), rev, by, seq });
const open = (userId: string, orgId: string, slug = "roof") => loadRoom(db, { userId, orgId, slug });

describe("saving a room", () => {
  it("keeps it, and puts the job on the member's list", async () => {
    expect(await save(PRO, { stage: "pricing", notes: "It's \"soft\"; near the drain" })).toEqual({ status: "saved", rev: 1 });
    expect(await open(PRO, PRO_ORG)).toMatchObject({ rfpId: ROOF, saved: true, stored: { rev: 1, room: { stage: "pricing", notes: "It's \"soft\"; near the drain" } } });
    expect(sqlite.prepare("SELECT user_id,organization_id,rfp_id FROM saved_rfps").all()).toEqual([{ user_id: PRO, organization_id: PRO_ORG, rfp_id: ROOF }]);
    // Read already, so nothing counts it as a new notice.
    expect(sqlite.prepare("SELECT type,link_url,read_at IS NOT NULL AS seen FROM notifications").all()).toEqual([{ type: "bid_room", link_url: "/dashboard/saved-rfps/roof", seen: 1 }]);
  });

  it("only goes on top of the version it was opened from", async () => {
    await save(PRO, { price: 100 });
    expect(await save(PRO, { price: 200 }, 1)).toEqual({ status: "saved", rev: 2 });
    expect(await save(PRO, { price: 300 }, 1)).toMatchObject({ status: "changed", stored: { rev: 2, room: { price: 200 } } });
    // The first save again, from a page that never got its answer.
    expect(await save(PRO, { price: 300 }, 0)).toMatchObject({ status: "changed", stored: { rev: 2 } });
    // The same words twice are one save.
    expect(await save(PRO, { price: 200 }, 1)).toEqual({ status: "saved", rev: 2 });
    expect(count("SELECT count(*) AS n FROM notifications")).toBe(1);
    expect(count("SELECT count(*) AS n FROM saved_rfps")).toBe(1);
  });

  it("a page may write over its own last save when the answer never came", async () => {
    expect(await save(PRO, { price: 100 }, 0, "roof", "office", 1)).toEqual({ status: "saved", rev: 1 });
    // It never heard that, so it still builds on version 0. Another page may not do that; this one may.
    expect(await save(PRO, { price: 200, notes: "It's 10%" }, 0, "roof", "phone", 2)).toMatchObject({ status: "changed", stored: { rev: 1, room: { price: 100 } } });
    expect(await save(PRO, { price: 200, notes: "It's 10%" }, 0, "roof", "office", 2)).toEqual({ status: "saved", rev: 2 });
    expect((await open(PRO, PRO_ORG))?.stored).toMatchObject({ rev: 2, room: { price: 200, notes: "It's 10%" } });
    // The next one, now that it heard.
    expect(await save(PRO, { price: 300 }, 2, "roof", "office", 3)).toEqual({ status: "saved", rev: 3 });
  });

  it("the newest of a page's saves stays, in whatever order they arrive", async () => {
    await save(PRO, { notes: "Start" }, 0, "roof", "office", 1);
    expect(await save(PRO, { notes: "Last words" }, 1, "roof", "office", 3)).toEqual({ status: "saved", rev: 2 });
    // Sent before it, overtaken on the way.
    expect(await save(PRO, { notes: "Last" }, 1, "roof", "office", 2)).toMatchObject({ status: "changed", stored: { rev: 2 } });
    expect((await open(PRO, PRO_ORG))?.stored?.room.notes).toBe("Last words");
  });

  it("but never over what another page wrote in between", async () => {
    await save(PRO, { price: 100 }, 0, "roof", "office", 1);
    expect(await save(PRO, { price: 150 }, 1, "roof", "phone", 1)).toEqual({ status: "saved", rev: 2 });
    expect(await save(PRO, { price: 200 }, 0, "roof", "office", 2)).toMatchObject({ status: "changed", stored: { rev: 2, room: { price: 150 } } });
  });

  it("tells a page which of its saves the other one built on", async () => {
    await save(PRO, { price: 100 }, 0, "roof", "office", 1);
    await save(PRO, { price: 110 }, 1, "roof", "office", 2);
    await save(PRO, { price: 150 }, 2, "roof", "phone", 1);
    await save(PRO, { price: 160 }, 3, "roof", "tablet", 7);
    // The office never heard about its second save. It is in there; what the laptop sent never arrived.
    expect(await save(PRO, { price: 200 }, 1, "roof", "office", 3)).toMatchObject({ status: "changed", stored: { rev: 4, room: { price: 160 } }, seen: 2 });
    expect(await save(PRO, { price: 200 }, 0, "roof", "laptop", 5)).toMatchObject({ status: "changed", stored: { rev: 4 }, seen: 0 });
    // A page that was turned away isn't in it, and its next save, on top of this one, is.
    expect(await save(PRO, { price: 200 }, 4, "roof", "laptop", 6)).toEqual({ status: "saved", rev: 5 });
    expect(await save(PRO, { price: 210 }, 0, "roof", "laptop-2", 1)).toMatchObject({ status: "changed", seen: 0 });
    expect(JSON.parse((sqlite.prepare("SELECT message FROM notifications").get() as { message: string }).message).seen).toEqual({ office: 2, phone: 1, tablet: 7, laptop: 6 });
  });

  it("doesn't keep the list of pages for ever", async () => {
    await save(PRO, { price: 1 }, 0, "roof", "office", 1);
    for (let i = 1; i <= 120; i++) expect(await save(PRO, { price: i + 1 }, i, "roof", `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`, 1)).toEqual({ status: "saved", rev: i + 1 });
    const { message } = sqlite.prepare("SELECT message FROM notifications").get() as { message: string };
    expect(message.length).toBeLessThan(2_500);
    // The last ones are always there.
    expect(await save(PRO, { price: 5 }, 100, "roof", "00000000-0000-4000-8000-000000000120", 2)).toEqual({ status: "saved", rev: 122 });
    expect(await save(PRO, { price: 6 }, 100, "roof", "00000000-0000-4000-8000-000000000119", 2)).toMatchObject({ status: "changed", seen: 1 });
  });

  it("puts the job on the saved list when they start on it, and leaves the list alone after that", async () => {
    const listed = () => count("SELECT count(*) AS n FROM saved_rfps WHERE user_id=? AND rfp_id=?", PRO, ROOF) === 1;
    // Only passing on it: that is no reason to follow it.
    await save(PRO, { decision: "pass" });
    expect(listed()).toBe(false);
    // They changed their mind.
    await save(PRO, { decision: "go" }, 1);
    expect(listed()).toBe(true);
    // Taken off by hand: the next note doesn't put it back.
    run("DELETE FROM saved_rfps");
    await save(PRO, { decision: "go", notes: "x" }, 2);
    expect(listed()).toBe(false);
    expect((await open(PRO, PRO_ORG))?.stored?.rev).toBe(3);
  });

  it("keeps two companies on the same job apart", async () => {
    await save(PRO, { price: 100, notes: "Ours" });
    await save(RIVAL, { price: 90, notes: "Theirs" });
    expect((await open(PRO, PRO_ORG))?.stored?.room).toMatchObject({ price: 100, notes: "Ours" });
    expect((await open(RIVAL, RIVAL_ORG))?.stored?.room).toMatchObject({ price: 90, notes: "Theirs" });
    expect((await open(FREE, FREE_ORG))?.stored).toBeNull();
    expect([...(await listRooms(db, FREE)).keys()]).toEqual([]);
    // Another company's id in the address gives nothing of theirs away.
    expect((await open(PRO, RIVAL_ORG))?.company).toBeNull();
  });
});

describe("who may write", () => {
  it("not a free member: nothing at all is written", async () => {
    expect(await save(FREE, { notes: "x" })).toEqual({ status: "plan" });
    expect(count("SELECT count(*) AS n FROM notifications") + count("SELECT count(*) AS n FROM saved_rfps")).toBe(0);
  });

  it("a running trial, and after it ends the notes can still be read", async () => {
    trial(FREE_ORG, 3 * day);
    expect(await save(FREE, { notes: "During the trial" })).toEqual({ status: "saved", rev: 1 });
    trial(FREE_ORG, -1000);
    expect(await save(FREE, { notes: "After" }, 1)).toEqual({ status: "plan" });
    expect((await open(FREE, FREE_ORG))?.stored?.room.notes).toBe("During the trial");
    expect((await listRooms(db, FREE)).get("roof")).toMatchObject({ stage: "looking" });
  });

  // A card Stripe is still retrying keeps the plan on: test/d1-api/plan-on.test.ts.
  it.each([["pro", "unpaid"], ["pro", "canceled"], ["pro", "inactive"], ["seo", "active"], ["realtor", "active"]])("not a %s plan that is %s", async (tier, status) => {
    plan(FREE_ORG, tier, status);
    expect(await save(FREE, { notes: "x" })).toEqual({ status: "plan" });
  });

  it("a plan given by hand counts, and a trial only for a trade company", async () => {
    plan(FREE_ORG, "pro", "comped");
    expect((await save(FREE, { notes: "x" })).status).toBe("saved");
    trial(SUPPLIER_ORG, 3 * day);
    expect((await save(SUPPLIER, { notes: "x" })).status).toBe("plan");
  });

  it("nobody whose account or company is suspended, and nobody while the app isn't in charge of the data", async () => {
    run("UPDATE organizations SET status='suspended' WHERE id=?", PRO_ORG);
    expect((await save(PRO, { notes: "x" })).status).toBe("plan");
    run("UPDATE organizations SET status='active' WHERE id=?", PRO_ORG);
    run("UPDATE users_profile SET status='suspended' WHERE id=?", PRO);
    expect((await save(PRO, { notes: "x" })).status).toBe("missing");
    expect(await open(PRO, PRO_ORG)).toBeNull();
    run("UPDATE users_profile SET status='active' WHERE id=?", PRO);
    sqlite.exec("DELETE FROM _customer_app_authority");
    expect((await save(PRO, { notes: "x" })).status).toBe("missing");
  });
});

describe("which jobs", () => {
  it("never a draft or a sample, and an ended one only for someone who kept it", async () => {
    for (const slug of ["draft", "demo", "ended", "nothing-here"]) {
      expect((await save(PRO, { notes: "x" }, 0, slug)).status, slug).toBe("missing");
      expect(await open(PRO, PRO_ORG, slug), slug).toBeNull();
    }
    run("INSERT INTO saved_rfps(id,user_id,rfp_id) VALUES('k1',?,?)", PRO, ENDED);
    expect(await open(PRO, PRO_ORG, "ended")).toMatchObject({ saved: true, stored: null, tender: { open: false, sourceType: "property_manager_direct" } });
    expect((await save(PRO, { stage: "won" }, 0, "ended")).status).toBe("saved");
    // Even after the bookmark is gone, their own room still opens.
    run("DELETE FROM saved_rfps");
    expect((await open(PRO, PRO_ORG, "ended"))?.stored?.room.stage).toBe("won");
    expect(await open(RIVAL, RIVAL_ORG, "ended")).toBeNull();
  });

  it("a job that ends while its room is open can still be marked won", async () => {
    await save(PRO, { stage: "sent" });
    run("UPDATE rfp_posts SET status='awarded' WHERE id=?", ROOF);
    expect((await save(PRO, { stage: "won" }, 1)).status).toBe("saved");
    expect((await listRooms(db, PRO)).get("roof")?.stage).toBe("won");
  });

  it("comes with the job's own facts and the profile's", async () => {
    run("INSERT INTO organization_categories(id,organization_id,category_id) VALUES('oc',?,'roofing')", PRO_ORG);
    run("INSERT INTO organization_regions(id,organization_id,region_id) VALUES('or',?,'toronto')", PRO_ORG);
    const page = await open(PRO, PRO_ORG);
    expect(page?.tender).toEqual({ title: "Title of roof", summary: "A summary", deadline: "2027-01-05", open: true, sourceType: "public_source", city: "Toronto", province: "Ontario", regionName: "Toronto", categories: ["Roofing"] });
    expect(page?.company).toEqual({ categoryIds: ["roofing"], trades: ["Roofing"], regionIds: ["toronto"], projects: 0, references: 0 });
  });
});

describe("My bids", () => {
  it("lists the stage and the count, and leaves the notes and the price where they are", async () => {
    await save(PRO, { stage: "sent", decision: "go", price: 777_001, notes: "SECRET NOTE", done: 3, total: 9 });
    const rooms = await listRooms(db, PRO);
    expect([...rooms]).toEqual([["roof", {
      stage: "sent", decision: "go", done: 3, total: 9,
      job: { rfpId: ROOF, slug: "roof", title: "Title of roof", status: "published", deadline: "2027-01-05", sourceType: "public_source", savedAt: expect.stringMatching(/^\d{4}-/) },
    }]]);
    expect(JSON.stringify([...rooms])).not.toMatch(/SECRET|777/);
  });

  it("still has a job whose bookmark is gone, but never one that was taken back", async () => {
    await save(PRO, { notes: "Measured it" });
    run("DELETE FROM saved_rfps");
    run("UPDATE rfp_posts SET status='expired' WHERE id=?", ROOF);
    expect((await listRooms(db, PRO)).get("roof")?.job).toMatchObject({ slug: "roof", status: "expired" });
    run("UPDATE rfp_posts SET status='draft' WHERE id=?", ROOF);
    expect([...(await listRooms(db, PRO)).keys()]).toEqual([]);
  });

  it("survives a row it can't read", async () => {
    await save(PRO, { stage: "sent" });
    run("INSERT INTO notifications(id,user_id,type,title,message) VALUES(?,?,'bid_room','x','{broken')", `bidroom:${PRO}:${ENDED}`, PRO);
    run("INSERT INTO notifications(id,user_id,type,title,message) VALUES('n9',?,'lead_alert','x','{\"stage\":\"won\"}')", PRO);
    expect([...(await listRooms(db, PRO)).keys()]).toEqual(["roof"]);
    // A broken room opens empty, and the next save replaces it.
    run("INSERT INTO saved_rfps(id,user_id,rfp_id) VALUES('k1',?,?)", PRO, ENDED);
    expect((await open(PRO, PRO_ORG, "ended"))?.stored).toBeNull();
    expect((await save(PRO, { stage: "lost" }, 0, "ended")).status).toBe("saved");
  });
});

describe("the emails about saved jobs", () => {
  const now = () => new Date();
  const inDays = (n: number) => from(n * day).slice(0, 10);
  /** Which kinds of email each member would get now, read and then claimed (the claim checks again). */
  const mail = async (userId: string) => {
    const { digests } = await readD1SavedAlerts(db, now());
    const digest = digests.find((d) => d.userId === userId);
    if (!digest) return [];
    const claimed = await claimD1SavedAlerts(db, digest, now());
    await releaseAlertReceipts(db, userId, claimed.receiptIds);
    return claimed.items.map((i) => i.kind);
  };
  const set = (over: Partial<Room>) => {
    run("DELETE FROM notifications WHERE type='bid_room'");
    run("INSERT INTO notifications(id,user_id,type,title,message) VALUES(?,?,'bid_room','x',?)", `bidroom:${PRO}:${ROOF}`, PRO, writeRoom(room(over), { rev: 1, by: "p", seq: 1 }));
  };

  beforeEach(() => {
    run("INSERT INTO saved_rfps(id,user_id,rfp_id) VALUES('k1',?,?)", PRO, ROOF);
    run("UPDATE rfp_posts SET deadline=? WHERE id=?", inDays(2), ROOF);
  });

  it("closing soon: yes while they work on it, no once they passed on it or sent it", async () => {
    expect(await mail(PRO)).toEqual(["closing"]);
    for (const over of [{ stage: "looking" }, { stage: "pricing", decision: "go" }] as const) {
      set(over);
      expect(await mail(PRO), JSON.stringify(over)).toEqual(["closing"]);
    }
    for (const over of [{ decision: "pass" }, { stage: "sent" }, { stage: "won" }, { stage: "lost" }, { stage: "pricing", decision: "pass" }] as const) {
      set(over);
      expect(await mail(PRO), JSON.stringify(over)).toEqual([]);
    }
  });

  it("it ended: yes for a bid they sent, no for one they passed on, and another member's room changes nothing", async () => {
    run("UPDATE rfp_posts SET status='awarded',closed_at=? WHERE id=?", from(-1000), ROOF);
    set({ stage: "sent" });
    expect(await mail(PRO)).toEqual(["status"]);
    set({ decision: "pass" });
    expect(await mail(PRO)).toEqual([]);
    run("INSERT INTO saved_rfps(id,user_id,rfp_id) VALUES('k2',?,?)", RIVAL, ROOF);
    expect(await mail(RIVAL)).toEqual(["status"]);
  });

  it("an email they were about to get is held back when they pass on the job first, and a broken room stops nothing", async () => {
    const { digests } = await readD1SavedAlerts(db, now());
    set({ decision: "pass" });
    expect((await claimD1SavedAlerts(db, digests[0], now())).items).toEqual([]);
    run("UPDATE notifications SET message='{broken' WHERE type='bid_room'");
    expect(await mail(PRO)).toEqual(["closing"]);
  });
});

describe("the database's side of it", () => {
  it("finds everything by index: no statement reads a whole table", async () => {
    await save(PRO, { stage: "sent" });
    await open(PRO, PRO_ORG);
    await listRooms(db, PRO);
    expect(asked).toHaveLength(6);
    for (const { sql, params } of asked) {
      const steps = sqlite.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...params).map((r) => String(r.detail));
      expect(steps.length).toBeGreaterThan(0);
      for (const step of steps) expect(step, sql).not.toMatch(/^SCAN (?!CONSTANT ROW|json_each)/);
      expect(params.length).toBeLessThanOrEqual(100);
      expect(sql).not.toContain(";");
      expect(sql.trim()).toMatch(/^(SELECT|INSERT|UPDATE|DELETE|WITH)\b/);
    }
  });

  it("goes when the account goes", async () => {
    await save(PRO, { notes: "x" });
    run("DELETE FROM users_profile WHERE id=?", PRO);
    expect(count("SELECT count(*) AS n FROM notifications")).toBe(0);
  });

  it("every other reader of notifications asks for its own kind, so a room never shows up as a notice", () => {
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.tsx?$/.test(name)) files.push(p);
      }
    };
    walk("src");
    const readers = files.flatMap((f) => {
      const text = readFileSync(f, "utf8");
      const sql = [...text.matchAll(/(?<!DELETE )(?:FROM|JOIN) notifications\b[^`]{0,500}/g)];
      const old = [...text.matchAll(/from\("notifications"\)\s*\.select\([\s\S]{0,400}/g)];
      return [...sql, ...old].map((m) => ({ file: f.split("\\").join("/"), text: m[0] }));
    });
    expect(readers.length).toBeGreaterThan(8);
    for (const r of readers) expect(r.text, r.file).toMatch(/\btype\b/);
  });
});
