import "server-only";
import { withoutLinkKey } from "@/lib/attribution/cookie";
import type { D1Binding } from "@/lib/d1/contracts";
import { activeRequestAdmin } from "@/lib/d1/customer-requests";
import { vpsAppDatabase } from "@/lib/d1/http-binding";
import { customerAppAuthority } from "../../../workers/d1-api/customer-signup";

/**
 * Brings older stored page addresses into today's form (sanitizePath): the
 * visit stays counted, under the shorter address. An admin sees the number
 * first and presses the button (/admin/analytics/addresses).
 */
const PLACES = [
  { table: "site_page_views", column: "path", name: "Page views" },
  { table: "landing_counts", column: "landing_path", name: "First pages of a visit" },
  { table: "signup_attribution", column: "landing_path", name: "First pages of sign-ups" },
  { table: "site_events", column: "path", name: "Events" },
] as const;

/** One press shortens at most this many different addresses per table, so the request stays under the database door's 512 KB. */
export const ADDRESSES_PER_PRESS = 150;

export interface OldAddresses { name: string; addresses: number; rows: number }

/** SQLite can't run the pattern itself: this keeps the few candidates, withoutLinkKey decides. */
const candidate = (column: string) => `(${["shared", "on-call", "bid-sheet/s", "review", "collaborations", "vendor-certificate", "ads/request", "ads/go", "witness"]
  .flatMap((kind) => [`${column} GLOB '/${kind}/?*'`, `${column} GLOB '/??/${kind}/?*'`]).join(" OR ")})`;

async function oldAddresses(db: D1Binding, admin: string) {
  const found = await db.batch<{ address: string; n: number }>(PLACES.map(({ table, column }) =>
    db.prepare(`SELECT ${column} AS address,count(*) AS n FROM ${table} WHERE ${candidate(column)}
      AND ${customerAppAuthority} AND ${activeRequestAdmin} GROUP BY ${column}`).bind(admin)));
  if (found.length !== PLACES.length || found.some((r) => !r.success)) throw new Error("Stored addresses could not be read");
  return found.map((r) => r.results.filter((row) => withoutLinkKey(row.address) !== row.address));
}

export async function countOldAddresses(admin: string, db: D1Binding = vpsAppDatabase()): Promise<OldAddresses[]> {
  return (await oldAddresses(db, admin)).map((rows, i) => ({
    name: PLACES[i].name, addresses: rows.length, rows: rows.reduce((sum, row) => sum + Number(row.n), 0),
  }));
}

/** Shortens them, all or nothing. Counts that end up under the same address are added up. Returns how many different addresses it changed. */
export async function shortenOldAddresses(admin: string, db: D1Binding = vpsAppDatabase()): Promise<number> {
  const found = (await oldAddresses(db, admin)).map((rows) => rows.slice(0, ADDRESSES_PER_PRESS));
  const allowed = `${customerAppAuthority} AND ${activeRequestAdmin}`;
  const to = "(SELECT json_extract(j.value,'$[1]') FROM json_each(?) j WHERE json_extract(j.value,'$[0]')=";
  const among = "IN (SELECT json_extract(value,'$[0]') FROM json_each(?))";
  const writes = PLACES.flatMap(({ table, column }, i) => {
    if (!found[i].length) return [];
    const pairs = JSON.stringify(found[i].map(({ address }) => [address, withoutLinkKey(address)]));
    if (table === "site_page_views") return [
      db.prepare(`INSERT INTO site_page_views(day,path,country,views)
        SELECT v.day,${to}v.path) AS shorter,v.country,sum(v.views) FROM site_page_views v WHERE v.path ${among} AND ${allowed}
        GROUP BY v.day,shorter,v.country
        ON CONFLICT(day,path,country) DO UPDATE SET views=site_page_views.views+excluded.views`).bind(pairs, pairs, admin),
      db.prepare(`DELETE FROM site_page_views WHERE path ${among} AND ${allowed}`).bind(pairs, admin),
    ];
    if (table === "landing_counts") return [
      db.prepare(`INSERT INTO landing_counts(day,channel,landing_path,visits)
        SELECT v.day,v.channel,${to}v.landing_path) AS shorter,sum(v.visits) FROM landing_counts v WHERE v.landing_path ${among} AND ${allowed}
        GROUP BY v.day,v.channel,shorter
        ON CONFLICT(day,channel,landing_path) DO UPDATE SET visits=landing_counts.visits+excluded.visits`).bind(pairs, pairs, admin),
      db.prepare(`DELETE FROM landing_counts WHERE landing_path ${among} AND ${allowed}`).bind(pairs, admin),
    ];
    return [db.prepare(`UPDATE ${table} SET ${column}=${to}${table}.${column}) WHERE ${column} ${among} AND ${allowed}`).bind(pairs, pairs, admin)];
  });
  if (!writes.length) return 0;
  const done = await db.batch(writes);
  if (done.length !== writes.length || done.some((r) => !r.success)) throw new Error("Stored addresses could not be shortened");
  return found.reduce((sum, rows) => sum + rows.length, 0);
}
