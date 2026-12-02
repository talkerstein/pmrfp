import { DatabaseSync } from "node:sqlite";
import { expect, it } from "vitest";
import { createD1HttpBinding } from "../../src/lib/d1/http-binding";
import { writeD1TenderSync } from "../../src/lib/tenders/d1-sync";

it("reopens only the unchanged archived tender and records its status change", async () => {
  const sqlite = new DatabaseSync(":memory:");
  try {
    sqlite.exec(`
      CREATE TABLE _customer_app_authority(id INTEGER PRIMARY KEY, mode TEXT);
      INSERT INTO _customer_app_authority VALUES(1,'native-v1');
      CREATE TABLE rfp_posts(id TEXT PRIMARY KEY, status TEXT, updated_at TEXT, closed_at TEXT,
        source_type TEXT, is_demo INTEGER, title TEXT, deadline TEXT, summary TEXT, scope TEXT, region_id TEXT);
      CREATE TABLE rfp_changes(id TEXT PRIMARY KEY, rfp_id TEXT, slug TEXT, field TEXT, old_value TEXT,
        new_value TEXT, source_key TEXT, change_day TEXT, changed_at TEXT,
        UNIQUE(rfp_id,field,old_value,new_value,change_day));
      INSERT INTO rfp_posts(id,status,updated_at,closed_at,source_type,is_demo,title)
      VALUES ('open','archived','original','old-close','public_source',0,'Roof'),
             ('stale','archived','newer','old-close','public_source',0,'Roof');
    `);
    type Statement = { sql: string; params: (string | number | null)[] };
    const db = createD1HttpBinding("a".repeat(32), "ca28e5f7-2567-49e8-acdc-5e25ca9e3e83",
      "a".repeat(64), async (_url, init) => {
        const body = JSON.parse(String(init?.body)) as Statement | { batch: Statement[] };
        const results = ("batch" in body ? body.batch : [body]).map(({ sql, params }) => {
          const statement = sqlite.prepare(sql);
          const read = sql.trimStart().startsWith("SELECT");
          return { success: true, results: read ? statement.all(...params) : [],
            meta: { changes: read ? 0 : Number(statement.run(...params).changes) } };
        });
        return Response.json({ success: true, result: results });
      });
    const updates = ["open", "stale"].map(id => ({
      prior: { id, slug: `roof-qc-${id}`, title: "Roof", summary: "Roof", deadline: "2026-12-31",
        region_id: null, source_url: `https://example.org/${id}`, status: "archived", updated_at: "original" },
      patch: { title: "Roof", deadline: "2026-12-31" },
      reopen: true,
      changes: [],
    }));
    const changes = updates.map(({ prior }) => ({
      rfpId: prior.id, slug: prior.slug, sourceKey: "seao", field: "status" as const,
      oldValue: "archived", newValue: "published",
    }));
    expect(await writeD1TenderSync(db, updates, [], [], new Map(), changes))
      .toMatchObject({ refreshed: 1, logged: 1 });
    expect(sqlite.prepare("SELECT id,status,closed_at FROM rfp_posts ORDER BY id").all()).toEqual([
      { id: "open", status: "published", closed_at: null },
      { id: "stale", status: "archived", closed_at: "old-close" },
    ]);
    expect(sqlite.prepare("SELECT rfp_id,old_value,new_value FROM rfp_changes").all()).toEqual([
      { rfp_id: "open", old_value: "archived", new_value: "published" },
    ]);
  } finally {
    sqlite.close();
  }
});
