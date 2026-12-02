import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { expect, it } from "vitest";
import { createD1HttpBinding } from "../../src/lib/d1/http-binding";
import { newTenderProgress, writeD1TenderSync, type NewTender } from "../../src/lib/tenders/d1-sync";

// D1 reports meta.changes from sqlite3_total_changes(), which also counts rows
// written by triggers. The live board-revision triggers bump a counter row on
// every published insert/update, so on Dec 1 Feed Health showed 1,984 SEAO
// inserts and 26 updates for 992 real inserts and 13 reopens.
it("counts each written tender once, even with the board-revision triggers", async () => {
  const sqlite = new DatabaseSync(":memory:");
  try {
    sqlite.exec(`
      CREATE TABLE _customer_app_authority(id INTEGER PRIMARY KEY, mode TEXT);
      INSERT INTO _customer_app_authority VALUES(1,'native-v1');
      CREATE TABLE rfp_posts(id TEXT PRIMARY KEY, title TEXT, slug TEXT UNIQUE, summary TEXT, scope TEXT,
        requirements TEXT, province TEXT, region_id TEXT, deadline TEXT, submission_instructions TEXT,
        contact_name TEXT, contact_email TEXT, contact_phone TEXT, contact_visibility TEXT, source_type TEXT,
        source_url TEXT, source_notes TEXT, status TEXT, published_at TEXT, keep_alive_token TEXT,
        is_demo INTEGER DEFAULT 0, updated_at TEXT, closed_at TEXT, property_type_id TEXT, city TEXT,
        gc_project_name TEXT, awarded_rfp_id TEXT, created_at TEXT);
      CREATE TABLE rfp_categories(id TEXT PRIMARY KEY, rfp_id TEXT, category_id TEXT, UNIQUE(rfp_id,category_id));
      CREATE TABLE rfp_changes(id TEXT PRIMARY KEY, rfp_id TEXT, slug TEXT, field TEXT, old_value TEXT,
        new_value TEXT, source_key TEXT, change_day TEXT, changed_at TEXT,
        UNIQUE(rfp_id,field,old_value,new_value,change_day));
      INSERT INTO rfp_posts(id,slug,title,status,updated_at,source_type,is_demo,source_url) VALUES
        ('closed','roof-qc-1','Roof','archived','t0','public_source',0,'https://seao/1'),
        ('gone','paint-qc-2','Paint','published','t0','public_source',0,'https://seao/2');
    `);
    sqlite.exec(readFileSync("deploy/vps/customer-board-revision.sql", "utf8"));
    type Statement = { sql: string; params: (string | number | null)[] };
    const total = () => Number((sqlite.prepare("SELECT total_changes() AS n").get() as { n: number }).n);
    const db = createD1HttpBinding("a".repeat(32), "ca28e5f7-2567-49e8-acdc-5e25ca9e3e83",
      "a".repeat(64), async (_url, init) => {
        const body = JSON.parse(String(init?.body)) as Statement | { batch: Statement[] };
        const results = ("batch" in body ? body.batch : [body]).map(({ sql, params }) => {
          const statement = sqlite.prepare(sql);
          if (sql.trimStart().startsWith("SELECT")) return { success: true, results: statement.all(...params), meta: { changes: 0 } };
          const before = total();
          statement.run(...params);
          // Like D1: the change count includes rows the triggers wrote.
          return { success: true, results: [], meta: { changes: total() - before } };
        });
        return Response.json({ success: true, result: results });
      });

    const reopen = {
      prior: { id: "closed", slug: "roof-qc-1", title: "Roof", summary: null, deadline: null, region_id: null,
        source_url: "https://seao/1", status: "archived", updated_at: "t0" },
      patch: { title: "Roof", deadline: "2026-12-31" },
      reopen: true,
      changes: [],
    };
    const insert = {
      title: "Window cleaning", slug: "windows-qc-3", summary: "s", scope: "s", requirements: null, province: "QC",
      region_id: null, deadline: "2026-12-20", submission_instructions: null, contact_name: null,
      contact_email: null, contact_phone: null, contact_visibility: "public_contact", source_url: "https://seao/3",
      source_notes: null, published_at: "2026-12-01T00:00:00Z",
    } as unknown as NewTender;
    const archive = { id: "gone", slug: "paint-qc-2", title: "Paint", summary: null, deadline: null, region_id: null,
      source_url: "https://seao/2", status: "published", updated_at: "t0" };
    const progress = newTenderProgress();
    const counts = await writeD1TenderSync(db, [reopen], [insert], [archive],
      new Map([["https://seao/3", ["cleaning"]]]), [], progress);

    expect(counts).toMatchObject({ inserted: 1, refreshed: 1, archived: 1 });
    expect(progress.bySource.seao).toEqual({ inserted: 1, refreshed: 1, archived: 1 });
    // The rows really changed, and the board saw it.
    expect(sqlite.prepare("SELECT slug,status FROM rfp_posts ORDER BY slug").all()).toEqual([
      { slug: "paint-qc-2", status: "archived" },
      { slug: "roof-qc-1", status: "published" },
      { slug: "windows-qc-3", status: "published" },
    ]);
    expect((sqlite.prepare("SELECT revision FROM _native_board_revision").get() as { revision: number }).revision)
      .toBeGreaterThan(0);
  } finally {
    sqlite.close();
  }
});
