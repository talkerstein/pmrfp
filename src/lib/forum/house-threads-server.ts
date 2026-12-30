import "server-only";
import { randomUUID } from "node:crypto";
import type { D1Binding } from "@/lib/d1/contracts";
import { customerAppAuthority } from "../../../workers/d1-api/customer-signup";
import { canonicalRoom } from "./categories";
import { HOUSE_BATCH, HOUSE_DESKS, HOUSE_KEY_PREFIX, HOUSE_THREADS, planHouseThreads, type HouseDesk } from "./house-threads";

/**
 * Staff desk threads (DB side). Creates the staff desk profiles once (no
 * login, email or password) and inserts forum_threads rows only: no replies,
 * votes or ratings. Safe to run twice (auto_source_key is unique).
 */
export interface HouseImportResult {
  dry: boolean;
  total: number;
  /** This batch (at most HOUSE_BATCH). */
  planned: number;
  /** Not posted yet, once this batch is up. */
  left: number;
  created: number;
  failed: number;
  items: { title: string; room: string; desk: string }[];
}

/** The desk's user id. A handle that belongs to a non-staff member is never taken over. */
async function ensureDesk(db: D1Binding, desk: HouseDesk): Promise<string | null> {
  const { handle, name, bio } = HOUSE_DESKS[desk];
  const find = () => db.prepare("SELECT user_id,is_staff FROM forum_profiles WHERE handle=?").bind(handle).first<{ user_id: string; is_staff: number }>();
  let row = await find();
  if (!row) {
    const id = randomUUID();
    await db.batch([
      db.prepare(`INSERT INTO _auth_users(id) SELECT ? WHERE ${customerAppAuthority}
        AND NOT EXISTS(SELECT 1 FROM forum_profiles WHERE handle=?)`).bind(id, handle),
      db.prepare(`INSERT INTO forum_profiles(user_id,handle,display_name,bio,is_staff)
        SELECT id,?,?,?,1 FROM _auth_users WHERE id=?`).bind(handle, name, bio, id),
    ]);
    row = await find();
  }
  return row?.is_staff ? row.user_id : null;
}

export async function runHouseThreads(db: D1Binding, opts: { dry: boolean }): Promise<HouseImportResult> {
  const [existing, categories] = await Promise.all([
    db.prepare("SELECT auto_source_key FROM forum_threads WHERE auto_source_key LIKE 'house:%' LIMIT 1000").all<{ auto_source_key: string }>(),
    db.prepare("SELECT id,slug FROM forum_categories WHERE is_public=1 ORDER BY sort").all<{ id: string; slug: string }>(),
  ]);
  const rooms = new Map<string, string>();
  for (const room of categories.results) {
    const key = canonicalRoom(room.slug);
    if (key && (!rooms.has(key) || room.slug === key)) rooms.set(key, room.id);
  }
  const due = planHouseThreads(new Set(existing.results.map((r) => r.auto_source_key))).filter((d) => rooms.has(d.room));
  const drafts = due.slice(0, HOUSE_BATCH);
  const result: HouseImportResult = {
    dry: opts.dry,
    total: HOUSE_THREADS.length,
    planned: drafts.length,
    left: due.length - drafts.length,
    created: 0,
    failed: 0,
    items: drafts.map((d) => ({ title: d.title, room: d.room, desk: HOUSE_DESKS[d.desk].name })),
  };
  if (opts.dry) return result;

  const authors = new Map<HouseDesk, string | null>();
  for (const d of drafts) {
    try {
      if (!authors.has(d.desk)) authors.set(d.desk, await ensureDesk(db, d.desk));
      const author = authors.get(d.desk);
      if (!author) {
        result.failed++;
        continue;
      }
      const id = randomUUID();
      const room = rooms.get(d.room)!;
      const [inserted] = await db.batch([
        db.prepare(`INSERT INTO forum_threads (id,short_id,category_id,author_id,type,title,slug,body,body_words,
          words_total,status,is_staff,country,auto_source_key,last_post_user_id)
          SELECT ?,?,?,?,'discussion',?,?,?,?,?,'approved',1,'CA',?,? WHERE ${customerAppAuthority}
          AND EXISTS(SELECT 1 FROM forum_profiles WHERE user_id=? AND is_staff=1)
          ON CONFLICT(auto_source_key) WHERE auto_source_key IS NOT NULL DO NOTHING`)
          .bind(id, d.shortId, room, author, d.title, d.slug, d.body, d.bodyWords, d.bodyWords, HOUSE_KEY_PREFIX + d.key, author, author),
        db.prepare(`UPDATE forum_categories SET thread_count=thread_count+1,post_count=post_count+1,
          last_thread_id=?,last_post_at=(SELECT created_at FROM forum_threads WHERE id=?) WHERE id=? AND changes()=1`).bind(id, id, room),
        db.prepare("UPDATE forum_profiles SET post_count=post_count+1 WHERE user_id=? AND changes()=1").bind(author),
      ]);
      if (inserted.meta.changes === 1) result.created++;
    } catch (error) {
      console.error("[forum-house]", error instanceof Error ? error.message : "insert failed");
      result.failed++;
    }
  }
  return result;
}
