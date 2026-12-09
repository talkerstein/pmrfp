/**
 * Council agendas: the council_agenda_items and council_agenda_meetings
 * tables (deploy/vps/council-agendas.sql, applied by Dev). D1 only: the live
 * site reads D1, and the Supabase recovery copy has no such tables. Every
 * function here tolerates the tables not existing yet: writers report
 * "tables_missing", readers return nothing (the page then 404s).
 */
import { unstable_cache } from "next/cache";
import type { D1Binding } from "@/lib/d1/contracts";
import { isVpsLiveCustomerAuth } from "@/lib/d1/staging-config";
import { vpsAppDatabase } from "@/lib/d1/http-binding";
import type { AgendaItem, AgendaMeeting } from "./item";

export const AGENDA_TAG = "council-agendas";
/** Items and the read log are kept this long after their meeting. */
export const KEEP_DAYS = 400;

export const isMissingTable = (e: unknown) => /no such table/i.test(e instanceof Error ? e.message : String(e));

export const daysFrom = (today: string, days: number) => new Date(Date.parse(`${today}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

const UPSERT_ITEM = `INSERT INTO council_agenda_items
  (id,portal,city,province,meeting_id,meeting_date,meeting_name,item_no,item_label,subject,topic,item_url,first_seen,as_of)
  VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)
  ON CONFLICT(portal,meeting_id,item_no) DO UPDATE SET
    meeting_date=excluded.meeting_date, meeting_name=excluded.meeting_name, item_label=excluded.item_label,
    subject=excluded.subject, topic=excluded.topic, item_url=excluded.item_url, as_of=excluded.as_of`;

const UPSERT_MEETING = `INSERT INTO council_agenda_meetings (portal,meeting_id,meeting_date,read_on,items_read,items_kept)
  VALUES(?,?,?,?,?,?)
  ON CONFLICT(portal,meeting_id) DO UPDATE SET
    meeting_date=excluded.meeting_date, read_on=excluded.read_on, items_read=excluded.items_read, items_kept=excluded.items_kept`;

/** Items on record (null when the tables are missing). */
export async function countAgendaItems(db: D1Binding): Promise<number | null> {
  try {
    const row = await db.prepare(`SELECT count(*) AS n FROM council_agenda_items`).first<{ n: number }>();
    return row ? Number(row.n) : 0;
  } catch (e) {
    if (isMissingTable(e)) return null;
    throw e;
  }
}

/** When each agenda of these portals was last read: "portal|meeting_id" to its read day. */
export async function readLog(db: D1Binding, since: string): Promise<Map<string, string>> {
  const rows = (await db.prepare(`SELECT portal,meeting_id,read_on FROM council_agenda_meetings WHERE meeting_date>=?`).bind(since).all<{ portal: string; meeting_id: string; read_on: string }>()).results;
  return new Map(rows.map((r) => [`${r.portal}|${r.meeting_id}`, r.read_on]));
}

/** One agenda's kept items and its read-log line, in one batch. Returns how many item rows were new. */
export async function writeAgenda(db: D1Binding, meeting: AgendaMeeting, items: readonly AgendaItem[], read: number, today: string): Promise<number> {
  const ids = items.map((i) => i.id);
  const existing = ids.length
    ? (await db.prepare(`SELECT id FROM council_agenda_items WHERE id IN (${ids.map(() => "?").join(",")})`).bind(...ids).all<{ id: string }>()).results.length
    : 0;
  const statements = [
    ...items.map((r) =>
      db.prepare(UPSERT_ITEM).bind(
        r.id, r.portal, r.city, r.province, r.meeting_id, r.meeting_date, r.meeting_name, r.item_no, r.item_label,
        r.subject, r.topic, r.item_url, today, r.as_of,
      ),
    ),
    db.prepare(UPSERT_MEETING).bind(meeting.portal, meeting.meeting_id, meeting.meeting_date, today, read, items.length),
  ];
  const results = await db.batch(statements);
  if (results.some((x) => !x.success)) throw new Error("council agenda write failed");
  return items.length - existing;
}

/** Drop items and log lines whose meeting is older than KEEP_DAYS. Returns item rows removed. */
export async function pruneAgendas(db: D1Binding, today: string): Promise<number> {
  const cutoff = daysFrom(today, -KEEP_DAYS);
  // RETURNING counts the rows themselves (meta.changes can include trigger writes).
  const gone = (await db.prepare(`DELETE FROM council_agenda_items WHERE meeting_date<? RETURNING id`).bind(cutoff).all()).results.length;
  await db.prepare(`DELETE FROM council_agenda_meetings WHERE meeting_date<?`).bind(cutoff).run();
  return gone;
}

/* ------------------------------------------------------------------ the public page */

/** The page shows meetings from this many days back, plus every upcoming one. */
export const AGENDA_PAGE_DAYS = 90;
export const AGENDA_ROWS_PER_PROVINCE = 60;
/** Below this many items the page is noindexed and stays out of the sitemap. */
export const AGENDA_PAGE_MIN_ROWS = 10;
export const isAgendaPageIndexable = (count: number) => count >= AGENDA_PAGE_MIN_ROWS;

export interface AgendaPageRow {
  meeting_date: string;
  city: string;
  province: string;
  meeting_name: string;
  subject: string;
  topic: string;
  item_url: string;
}

export interface AgendaProvince {
  province: string;
  count: number;
  rows: AgendaPageRow[];
}

export interface AgendaPageData {
  count: number;
  upcoming: number;
  cities: number;
  newest: string | null;
  provinces: AgendaProvince[];
  topics: { topic: string; count: number }[];
}

export const EMPTY_AGENDA_PAGE: AgendaPageData = { count: 0, upcoming: 0, cities: 0, newest: null, provinces: [], topics: [] };

/** The page's numbers and rows: meetings from AGENDA_PAGE_DAYS back, upcoming ones included. Province first, newest meeting first. */
export async function readAgendaPage(db: D1Binding, today: string): Promise<AgendaPageData> {
  const since = daysFrom(today, -AGENDA_PAGE_DAYS);
  try {
    const t = await db
      .prepare(
        `SELECT count(*) AS count,SUM(CASE WHEN meeting_date>=? THEN 1 ELSE 0 END) AS upcoming,count(DISTINCT portal) AS cities,MAX(CASE WHEN meeting_date<=? THEN meeting_date END) AS newest FROM council_agenda_items WHERE meeting_date>=?`,
      )
      .bind(today, today, since)
      .first<{ count: number; upcoming: number | null; cities: number; newest: string | null }>();
    const per = (
      await db.prepare(`SELECT province,count(*) AS count FROM council_agenda_items WHERE meeting_date>=? GROUP BY province ORDER BY province`).bind(since).all<{ province: string; count: number }>()
    ).results;
    const provinces: AgendaProvince[] = [];
    for (const p of per) {
      const rows = (
        await db
          .prepare(
            `SELECT meeting_date,city,province,meeting_name,subject,topic,item_url FROM council_agenda_items WHERE meeting_date>=? AND province=? ORDER BY meeting_date DESC,city,CAST(item_no AS INTEGER) LIMIT ?`,
          )
          .bind(since, p.province, AGENDA_ROWS_PER_PROVINCE)
          .all<AgendaPageRow>()
      ).results;
      provinces.push({ province: p.province, count: Number(p.count), rows });
    }
    const topics = (
      await db.prepare(`SELECT topic,count(*) AS count FROM council_agenda_items WHERE meeting_date>=? GROUP BY topic ORDER BY count DESC,topic`).bind(since).all<{ topic: string; count: number }>()
    ).results.map((r) => ({ topic: r.topic, count: Number(r.count) }));
    return {
      count: Number(t?.count ?? 0),
      upcoming: Number(t?.upcoming ?? 0),
      cities: Number(t?.cities ?? 0),
      newest: t?.newest ?? null,
      provinces,
      topics,
    };
  } catch (e) {
    if (isMissingTable(e)) return EMPTY_AGENDA_PAGE;
    throw e;
  }
}

/** Cached for a day; the import revalidates AGENDA_TAG after each write. Empty off the D1 stack. */
export const loadAgendaPage = (): Promise<AgendaPageData> => {
  if (!isVpsLiveCustomerAuth()) return Promise.resolve(EMPTY_AGENDA_PAGE);
  return unstable_cache(() => readAgendaPage(vpsAppDatabase(), new Date().toISOString().slice(0, 10)), ["council-agendas-page"], {
    revalidate: 86_400,
    tags: [AGENDA_TAG],
  })();
};
