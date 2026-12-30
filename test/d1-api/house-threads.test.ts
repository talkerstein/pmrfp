import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it, vi } from "vitest";
import type { D1Binding, D1Statement } from "@/lib/d1/contracts";

vi.mock("server-only", () => ({}));

import { isForumCategory } from "@/lib/forum/categories";
import { HOUSE_BATCH, HOUSE_DESKS, HOUSE_THREADS, planHouseThreads } from "@/lib/forum/house-threads";
import { runHouseThreads } from "@/lib/forum/house-threads-server";

const TOTAL = 207;

function liveCopy() {
  const sqlite = new DatabaseSync(":memory:");
  for (const path of ["d1/production-staging-copy-2026-11-05.sql", "deploy/vps/customer-app-authority.sql", "deploy/vps/forum-media.sql"]) {
    sqlite.exec(readFileSync(path, "utf8"));
  }
  sqlite.exec("INSERT INTO _customer_app_authority VALUES(1,'native-v1')");
  for (const slug of new Set(HOUSE_THREADS.map((t) => t.room))) {
    sqlite.prepare("INSERT INTO forum_categories(id,slug,name) VALUES(?,?,?)").run(`cat-${slug}`, slug, slug);
  }
  const prepare = (sql: string, params: (string | number | null)[] = []): D1Statement => {
    const execute = <T>() => {
      const statement = sqlite.prepare(sql);
      const count = () => Number(sqlite.prepare("SELECT total_changes() AS n").get()?.n);
      const before = count();
      const results = statement.all(...params) as T[];
      return { success: true, results, meta: { changes: count() - before } };
    };
    return {
      bind: (...values) => prepare(sql, values),
      first: async <T>() => execute<T>().results[0] ?? null,
      all: async <T>() => execute<T>(),
      run: async () => execute(),
    };
  };
  const db: D1Binding = {
    prepare,
    async batch<T>(statements: D1Statement[]) {
      sqlite.exec("BEGIN");
      try {
        const results = [];
        for (const s of statements) results.push(await s.all<T>());
        sqlite.exec("COMMIT");
        return results;
      } catch (error) {
        sqlite.exec("ROLLBACK");
        throw error;
      }
    },
  };
  const n = (sql: string) => Number(sqlite.prepare(sql).get()?.n);
  return { sqlite, db, n };
}

describe("staff desk conversations", () => {
  it("are valid, unique, and always openly from PMRFP staff", () => {
    for (const d of Object.values(HOUSE_DESKS)) {
      expect(d.name).toMatch(/PMRFP/);
      expect(d.bio).toMatch(/^(PMRFP staff account|Compte du personnel de PMRFP)\./);
    }
    const drafts = planHouseThreads(new Set());
    expect(drafts).toHaveLength(TOTAL);
    expect(drafts.filter((d) => d.desk === "trades")).toHaveLength(150);
    expect(drafts.filter((d) => d.desk === "quebec")).toHaveLength(20);
    for (const field of ["sourceKey", "shortId", "title", "body"] as const) expect(new Set(drafts.map((d) => d[field])).size).toBe(TOTAL);
    for (const d of drafts) {
      expect(isForumCategory(d.room)).toBe(true);
      expect(d.title.length).toBeGreaterThanOrEqual(8);
      expect(d.title).toBe(HOUSE_THREADS.find((t) => t.key === d.key)!.title); // nothing cut
      expect(`${d.title} ${d.body}`).toMatch(/\?/);
      // Staff never claim a personal story or quote an unnamed member.
      expect(`${d.title} ${d.body}`).not.toMatch(/\b(my (tenant|building|unit|crew|board|client)|I (own|manage|run)|one of our members|a (member|reader) (told|asked) us)\b/i);
    }
    // The first press reaches many rooms, not one.
    expect(new Set(drafts.slice(0, HOUSE_BATCH).map((d) => d.room)).size).toBe(HOUSE_BATCH);
  });

  it("previews without writing, posts 20 per press with the staff flag, and never repeats one", async () => {
    const { sqlite, db, n } = liveCopy();
    try {
      expect(await runHouseThreads(db, { dry: true })).toMatchObject({ planned: 20, left: TOTAL - 20, created: 0 });
      expect(n("SELECT count(*) AS n FROM forum_threads")).toBe(0);
      expect(n("SELECT count(*) AS n FROM forum_profiles")).toBe(0);

      expect(await runHouseThreads(db, { dry: false })).toMatchObject({ created: 20, failed: 0 });
      expect(n("SELECT count(*) AS n FROM forum_threads")).toBe(20);
      for (let i = 0; i < 10; i++) expect((await runHouseThreads(db, { dry: false })).failed).toBe(0);

      expect(n("SELECT count(*) AS n FROM forum_threads t JOIN forum_profiles p ON p.user_id=t.author_id WHERE t.is_staff=1 AND p.is_staff=1 AND t.country='CA'")).toBe(TOTAL);
      expect(n("SELECT count(*) AS n FROM forum_profiles")).toBe(Object.keys(HOUSE_DESKS).length);
      expect(n("SELECT sum(thread_count) AS n FROM forum_categories")).toBe(TOTAL);
      expect(n("SELECT sum(post_count) AS n FROM forum_profiles")).toBe(TOTAL);
      expect(n("SELECT count(*) AS n FROM forum_posts")).toBe(0);

      expect(await runHouseThreads(db, { dry: false })).toMatchObject({ planned: 0, left: 0, created: 0, failed: 0 });
      expect(n("SELECT count(*) AS n FROM forum_threads")).toBe(TOTAL);
    } finally {
      sqlite.close();
    }
  });

  it("never takes over a member's handle", async () => {
    const { sqlite, db, n } = liveCopy();
    try {
      sqlite.exec("INSERT INTO _auth_users(id) VALUES('m'); INSERT INTO forum_profiles(user_id,handle,display_name) VALUES('m','pmrfp_quebec','Member')");
      const r = await runHouseThreads(db, { dry: false });
      expect(r.failed).toBeGreaterThan(0);
      expect(n("SELECT count(*) AS n FROM forum_threads WHERE author_id='m'")).toBe(0);
    } finally {
      sqlite.close();
    }
  });
});
