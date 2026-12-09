/**
 * CSP: the csp_notices table (deploy/vps/csp-notices.sql, applied by Dev).
 * D1 only: the live site reads D1, and the Supabase recovery copy has no such
 * table. Every function here tolerates the table not existing yet: writers
 * report "tables_missing", readers return nothing (the page then 404s).
 */
import { unstable_cache } from "next/cache";
import type { D1Binding } from "@/lib/d1/contracts";
import { isVpsLiveCustomerAuth } from "@/lib/d1/staging-config";
import { vpsAppDatabase } from "@/lib/d1/http-binding";
import { cspWindowStart, type CspNotice } from "./notice";

export const CSP_TAG = "csp-notices";
export const CSP_TABLE = "csp_notices";
const WRITE_BATCH = 50;

export const isMissingTable = (e: unknown) => /no such table/i.test(e instanceof Error ? e.message : String(e));

const UPSERT = `INSERT INTO csp_notices
  (id,source,source_key,form,published_on,city,province,premises,owner,owner_key,contractor,contractor_key,notice_url,first_seen,as_of)
  VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
  ON CONFLICT(source,source_key) DO UPDATE SET
    published_on=excluded.published_on, city=excluded.city, premises=excluded.premises,
    owner=excluded.owner, owner_key=excluded.owner_key, contractor=excluded.contractor,
    contractor_key=excluded.contractor_key, notice_url=excluded.notice_url, as_of=excluded.as_of`;

export interface CspWrite {
  written: number;
  added: number;
  pruned: number;
}

/** Rows one source holds (null when the table is missing). */
export async function countCsp(db: D1Binding, source: string): Promise<number | null> {
  try {
    const row = await db.prepare(`SELECT count(*) AS n FROM csp_notices WHERE source=?`).bind(source).first<{ n: number }>();
    return row ? Number(row.n) : 0;
  } catch (e) {
    if (isMissingTable(e)) return null;
    throw e;
  }
}

/** Upsert one source's notices, then drop that source's notices older than the window. Throws when the table is missing. */
export async function writeCspNotices(db: D1Binding, source: string, rows: readonly CspNotice[], today: string): Promise<CspWrite> {
  const before = (await countCsp(db, source)) ?? 0;
  for (let i = 0; i < rows.length; i += WRITE_BATCH) {
    const chunk = rows.slice(i, i + WRITE_BATCH);
    const results = await db.batch(
      chunk.map((r) =>
        db.prepare(UPSERT).bind(
          r.id, r.source, r.source_key, r.form, r.published_on, r.city, r.province, r.premises,
          r.owner, r.owner_key, r.contractor, r.contractor_key, r.notice_url, today, r.as_of,
        ),
      ),
    );
    if (results.some((x) => !x.success)) throw new Error("csp_notices write failed");
  }
  // RETURNING counts the rows themselves (meta.changes can include trigger writes).
  const pruned = (await db.prepare(`DELETE FROM csp_notices WHERE source=? AND published_on<? RETURNING id`).bind(source, cspWindowStart(today)).all()).results.length;
  const after = (await countCsp(db, source)) ?? 0;
  return { written: rows.length, added: Math.max(0, Math.min(rows.length, after - before + pruned)), pruned };
}

/* ------------------------------------------------------------------ the public page */

export const CSP_PAGE_DAYS = 90;
export const CSP_RECENT_DAYS = 7;
export const CSP_LATEST_ROWS = 100;
/** Below this many notices the page is noindexed and stays out of the sitemap. */
export const CSP_PAGE_MIN_ROWS = 10;
export const isCspPageIndexable = (count: number) => count >= CSP_PAGE_MIN_ROWS;

export interface CspPageRow {
  published_on: string;
  city: string | null;
  premises: string | null;
  owner: string;
  contractor: string | null;
  notice_url: string;
  source: string;
}

export interface CspCityCount {
  city: string;
  count: number;
  newest: string;
}

export interface CspPageData {
  count: number;
  recent: number;
  newest: string | null;
  cities: CspCityCount[];
  latest: CspPageRow[];
  sources: string[];
}

export const EMPTY_CSP_PAGE: CspPageData = { count: 0, recent: 0, newest: null, cities: [], latest: [], sources: [] };

const daysBefore = (today: string, days: number) => new Date(Date.parse(`${today}T00:00:00Z`) - days * 86_400_000).toISOString().slice(0, 10);

/** The page's numbers and rows for the last CSP_PAGE_DAYS days, optionally one city. */
export async function readCspPage(db: D1Binding, today: string, city: string | null = null): Promise<CspPageData> {
  const since = daysBefore(today, CSP_PAGE_DAYS);
  const recentSince = daysBefore(today, CSP_RECENT_DAYS);
  const where = `published_on>=? AND published_on<=?${city ? " AND city=?" : ""}`;
  const args: (string | number)[] = city ? [since, today, city] : [since, today];
  try {
    const t = await db
      .prepare(`SELECT count(*) AS count,SUM(CASE WHEN published_on>=? THEN 1 ELSE 0 END) AS recent,MAX(published_on) AS newest FROM csp_notices WHERE ${where}`)
      .bind(recentSince, ...args)
      .first<{ count: number; recent: number | null; newest: string | null }>();
    const cities = (
      await db
        .prepare(`SELECT city,count(*) AS count,MAX(published_on) AS newest FROM csp_notices WHERE ${where} AND city IS NOT NULL GROUP BY city ORDER BY count DESC,city LIMIT 40`)
        .bind(...args)
        .all<CspCityCount>()
    ).results;
    const latest = (
      await db
        .prepare(`SELECT published_on,city,premises,owner,contractor,notice_url,source FROM csp_notices WHERE ${where} ORDER BY published_on DESC,id DESC LIMIT ?`)
        .bind(...args, CSP_LATEST_ROWS)
        .all<CspPageRow>()
    ).results;
    const sources = (await db.prepare(`SELECT DISTINCT source FROM csp_notices WHERE ${where}`).bind(...args).all<{ source: string }>()).results.map((r) => r.source);
    return {
      count: Number(t?.count ?? 0),
      recent: Number(t?.recent ?? 0),
      newest: t?.newest ?? null,
      cities: cities.map((c) => ({ ...c, count: Number(c.count) })),
      latest,
      sources,
    };
  } catch (e) {
    if (isMissingTable(e)) return EMPTY_CSP_PAGE;
    throw e;
  }
}

/** Cached for a day; the import revalidates CSP_TAG after each write. Empty off the D1 stack. */
export const loadCspPage = (city: string | null = null): Promise<CspPageData> => {
  if (!isVpsLiveCustomerAuth()) return Promise.resolve(EMPTY_CSP_PAGE);
  return unstable_cache(
    () => readCspPage(vpsAppDatabase(), new Date().toISOString().slice(0, 10), city),
    ["csp-page", city ?? "*"],
    { revalidate: 86_400, tags: [CSP_TAG] },
  )();
};
