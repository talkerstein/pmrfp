import "server-only";
/**
 * One member's connection between PMRFP and their Claude or ChatGPT. D1 only
 * (the live site).
 *
 * No new table: a connection is one row of `notifications`, type
 * 'assistant_link', id 'assistant:<uuid>', with its details as JSON in
 * `message`. That table is the member's own, is removed with the account,
 * and every reader of it asks for its own types, so a connection never shows
 * up as a notice. To disconnect is to delete the row.
 *
 * No key is kept, not even a hash of one. A key is a line of text signed by
 * this server: what it is for, which connection, which turn, until when. A
 * made-up key is refused before the database is asked anything, and the row
 * then says whether the connection still exists and which turn it is at.
 * Each refresh moves the connection one turn on. Asking twice with the same
 * refresh key gives the same new one, so an answer that got lost never
 * disconnects anyone.
 */
import { createHash, createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { customerAppAuthority, D1ApiError, type D1Binding } from "@/lib/d1/contracts";
import { nativeAuthAuthority } from "../../../workers/d1-api/customer-password-reset";
import { BIDS, cutOff, type AppId } from "./apps";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const CODE_LIVES = MINUTE;
export const ACCESS_LIVES = 60 * MINUTE;
/** From the last refresh. A connection nobody uses for this long is over. */
const REFRESH_LIVES = 60 * DAY;
/** From the day they pressed Allow, however much it is used. */
const AT_MOST = 365 * DAY;
/** Once the newest keys are in use, the refresh key before them still counts this long: for one already on its way. */
const OVERLAP = MINUTE;
const PER_MEMBER = 5;

/** The details in a row's `message`. Times are milliseconds. */
interface Link {
  v: 1;
  app: AppId;
  /** What it may do. Version one knows one thing: the member's own bids. */
  may: string[];
  /** The app's ID document, where it takes the answer, and the proof it promised to bring (PKCE). */
  client: string;
  returnTo: string;
  challenge: string;
  /** Which password the account had. Another one ends the connection. */
  stamp: string;
  made: number;
  /** 0: allowed, and the app has not come for its keys yet. */
  turn: number;
  /** When the newest keys were first used; null when they weren't yet. */
  turnUsed: number | null;
  until: number;
  /** For Settings ("last used") and for counting how many members use it. Days and weeks only, never what for. */
  lastDay: string | null;
  weeks: Record<string, 1>;
}

export interface Connection {
  id: string;
  userId: string;
  app: AppId;
  may: readonly string[];
  stamp: string;
  turn: number;
  /** This call is the first with the newest keys. */
  firstUse: boolean;
  lastDay: string | null;
}

export interface Keys {
  access: string;
  refresh: string;
}

type Kind = "code" | "access" | "refresh";
const KEY = /^pmrfp_(code|access|refresh)\.([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\.(0|[1-9]\d{0,8})\.([1-9]\d{9,10})\.([A-Za-z0-9_-]{43})$/;

/** Signed with the secret live sign-in already runs on, under a label of its own, so there is nothing new to set on the server. */
function signature(line: string): Buffer {
  const secret = process.env.PMRFP_CUSTOMER_AUTH_SESSION_SECRET;
  if (!secret || secret.length < 32) throw new D1ApiError(503, "assistant_unavailable");
  const own = createHmac("sha256", secret).update("pmrfp/assistant/keys/v1").digest();
  return createHmac("sha256", own).update(line).digest();
}

function writeKey(kind: Kind, id: string, turn: number, until: number): string {
  const line = `pmrfp_${kind}.${id}.${turn}.${Math.floor(until / 1000)}`;
  return `${line}.${signature(line).toString("base64url")}`;
}

/** What a key says, when we signed it, it is of the right kind and its time isn't over. No database. */
function readKey(kind: Kind, text: string, now: number): { id: string; turn: number } | null {
  const parts = KEY.exec(text);
  if (!parts || parts[1] !== kind) return null;
  const given = Buffer.from(parts[5], "base64url");
  const right = signature(text.slice(0, text.lastIndexOf(".")));
  if (given.length !== right.length || !timingSafeEqual(given, right)) return null;
  return Number(parts[4]) * 1000 > now ? { id: parts[2], turn: Number(parts[3]) } : null;
}

/** Which connection a code or a refresh key is about, when we signed it. For the counter in front of the database. */
export const connectionIn = (kind: "code" | "refresh", key: string, now = Date.now()): string | null => readKey(kind, key, now)?.id ?? null;

const rowId = (id: string) => `assistant:${id}`;
/** One detail out of a row. A row that isn't JSON has none. */
const detail = (field: keyof Link) => `CASE WHEN json_valid(notifications.message) THEN json_extract(notifications.message,'$.${field}') END`;
/** Asked beside every read. When this copy of the database is not the live one, that is an outage, not a dead key. */
const isLive = `SELECT ${customerAppAuthority} AS live`;

function mustBeLive(row: unknown): void {
  if (Number((row as { live?: unknown } | null | undefined)?.live) !== 1) throw new D1ApiError(503, "customer_app_not_current");
}

function readLink(message: unknown): Link | null {
  if (typeof message !== "string") return null;
  try {
    const link = JSON.parse(message) as Link | null;
    return link?.v === 1 && Number.isInteger(link.turn) && Array.isArray(link.may) && link.made >= cutOff(link.app) ? link : null;
  } catch {
    return null;
  }
}

/** The refresh key before the newest still counts: nobody has used the newest keys yet, or only just. */
const stillOverlaps = (link: Link, now: number) => link.turnUsed === null || now < link.turnUsed + OVERLAP;

const dayFormat = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto" });
const dayOf = (now: number) => dayFormat.format(new Date(now));
/** A week by its Monday. */
export function weekOf(day: string): string {
  const at = new Date(`${day}T00:00:00Z`);
  return new Date(at.getTime() - ((at.getUTCDay() + 6) % 7) * DAY).toISOString().slice(0, 10);
}

/**
 * The account behind a connection, by the site's own rule for every signed-in
 * page (workers/d1-api/customer-auth): it exists, its mailbox is confirmed and
 * no ban is running. `stamp` changes with every new password. A member who
 * only signs in with Google has none, which is a value like any other.
 */
export async function accountState(auth: D1Binding, userId: string, now = Date.now()): Promise<{ stamp: string } | null> {
  const row = await auth.prepare(`SELECT (${nativeAuthAuthority}) AS live,u.emailVerified,u.banned,u.banExpires,
      (SELECT max(a.updatedAt) FROM account a WHERE a.userId=u.id AND a.providerId='credential') AS stamp
    FROM (SELECT 1) LEFT JOIN user u ON u.id=?`).bind(userId)
    .first<{ live: number; emailVerified: number | null; banned: number | null; banExpires: string | null; stamp: string | number | null }>();
  mustBeLive(row);
  const allowed = row!.emailVerified === 1 && (row!.banned === 0 || (row!.banned === 1 && Date.parse(row!.banExpires ?? "") <= now));
  return allowed ? { stamp: String(row!.stamp ?? "none") } : null;
}

/**
 * They pressed Allow. The answer is a code the app trades for its keys within
 * a minute. `stamp` has to be read before the member's session is checked: a
 * password that changes in between then counts as another one.
 */
export async function openConnection(
  db: D1Binding,
  a: { userId: string; app: AppId; client: string; returnTo: string; challenge: string; stamp: string },
  now = Date.now(),
): Promise<string | null> {
  const id = randomUUID();
  const link: Link = {
    v: 1, app: a.app, may: [BIDS], client: a.client, returnTo: a.returnTo, challenge: a.challenge, stamp: a.stamp,
    made: now, turn: 0, turnUsed: null, until: now + CODE_LIVES, lastDay: null, weeks: {},
  };
  const at = new Date(now).toISOString();
  const [, opened] = await db.batch([
    // The ones that are over go first, then the oldest of what would be too many.
    db.prepare(`DELETE FROM notifications WHERE user_id=? AND type='assistant_link' AND ${customerAppAuthority}
      AND id NOT IN (SELECT id FROM notifications WHERE user_id=? AND type='assistant_link' AND ${detail("until")}>?
        ORDER BY created_at DESC,id LIMIT ${PER_MEMBER - 1})`).bind(a.userId, a.userId, now),
    db.prepare(`INSERT INTO notifications(id,user_id,type,title,message,link_url,read_at,created_at)
      SELECT ?,u.id,'assistant_link','Connected assistant',?,'/dashboard/settings',?,? FROM users_profile u
      WHERE u.id=? AND u.status='active' AND ${customerAppAuthority} RETURNING id`)
      .bind(rowId(id), JSON.stringify(link), at, at, a.userId),
  ]);
  return opened.results.length ? writeKey("code", id, 0, link.until) : null;
}

const VERIFIER = /^[A-Za-z0-9._~-]{43,128}$/;

/** The code for the first keys. It works once, and only for the app that asked, at the address it named, with its proof. One trip. */
export async function redeemCode(
  db: D1Binding, a: { code: string; client: string; returnTo: string; verifier: string }, now = Date.now(),
): Promise<Keys | null> {
  const key = readKey("code", a.code, now);
  if (!key || !VERIFIER.test(a.verifier)) return null;
  const proven = `id=? AND type='assistant_link' AND ${customerAppAuthority}
    AND ${detail("client")}=? AND ${detail("returnTo")}=? AND ${detail("challenge")}=?`;
  const proof = [rowId(key.id), a.client, a.returnTo, createHash("sha256").update(a.verifier).digest("base64url")];
  const until = now + REFRESH_LIVES;
  const [live, , redeemed] = await db.batch([
    db.prepare(isLive),
    // Brought a second time, with everything right: then two of them hold it, and nobody keeps it.
    db.prepare(`DELETE FROM notifications WHERE ${proven} AND ${detail("turn")}>0`).bind(...proof),
    db.prepare(`UPDATE notifications SET message=json_set(message,'$.turn',1,'$.until',?)
      WHERE ${proven} AND ${detail("turn")}=0 RETURNING id`).bind(until, ...proof),
  ]);
  mustBeLive(live.results[0]);
  return redeemed.results.length ? { access: writeKey("access", key.id, 1, now + ACCESS_LIVES), refresh: writeKey("refresh", key.id, 1, until) } : null;
}

/** New keys for a refresh key. Null: it is dead, and the member has to connect again. One trip, two when it was stolen. */
export async function refreshKeys(db: D1Binding, a: { refresh: string; client: string }, now = Date.now()): Promise<Keys | null> {
  const key = readKey("refresh", a.refresh, now);
  if (!key) return null;
  const byItsApp = `${detail("client")}=?`;
  const [live, , kept] = await db.batch([
    db.prepare(isLive),
    db.prepare(`UPDATE notifications SET message=json_set(message,'$.turn',?,'$.turnUsed',NULL,'$.until',min(?,json_extract(message,'$.made')+?))
      WHERE id=? AND type='assistant_link' AND ${byItsApp} AND ${customerAppAuthority} AND ${detail("turn")}=?`)
      .bind(key.turn + 1, now + REFRESH_LIVES, AT_MOST, rowId(key.id), a.client, key.turn),
    db.prepare(`SELECT message FROM notifications WHERE id=? AND type='assistant_link' AND ${byItsApp}`).bind(rowId(key.id), a.client),
  ]);
  mustBeLive(live.results[0]);
  const link = readLink((kept.results[0] as { message?: unknown } | undefined)?.message);
  if (!link || link.until <= now) return null;
  // The turn just moved, or it had already: the answer to the first try never arrived, or two tries crossed.
  if (key.turn === link.turn - 1 && stillOverlaps(link, now)) {
    return { access: writeKey("access", key.id, link.turn, now + ACCESS_LIVES), refresh: writeKey("refresh", key.id, link.turn, link.until) };
  }
  // A key from an earlier turn, after its successor was put to use: two of them hold it, and nobody keeps it.
  await dropConnection(db, key.id);
  return null;
}

/**
 * The connection behind an access key, or null when the key is dead. One
 * trip, none for a key we didn't sign. An access key lives out its hour when
 * the app renews its keys meanwhile: a second conversation may still be
 * using it, and it can't renew anything by itself. Disconnect ends it at once.
 */
export async function connectionOf(db: D1Binding, access: string, now = Date.now()): Promise<Connection | null> {
  const key = readKey("access", access, now);
  if (!key) return null;
  const row = await db.prepare(`SELECT ${customerAppAuthority} AS live,n.user_id,n.message
    FROM (SELECT 1) LEFT JOIN notifications n ON n.id=? AND n.type='assistant_link'`).bind(rowId(key.id))
    .first<{ live: number; user_id: string | null; message: string | null }>();
  mustBeLive(row);
  const link = readLink(row!.message);
  if (!link || !row!.user_id || link.until <= now) return null;
  return {
    id: key.id, userId: row!.user_id, app: link.app, may: link.may, stamp: link.stamp, turn: link.turn,
    firstUse: key.turn === link.turn && link.turnUsed === null, lastDay: link.lastDay,
  };
}

/**
 * That the newest keys arrived, and which day the member used it. `asked`:
 * this call was a question or a change, not the app saying hello, which it
 * also does by itself. At most one small write a day, and one after each refresh.
 */
export async function noteUse(db: D1Binding, c: Connection, asked: boolean, now = Date.now()): Promise<void> {
  const day = dayOf(now);
  const newDay = asked && c.lastDay !== day;
  if (!newDay && !c.firstUse) return;
  const set = [...(newDay ? ["'$.lastDay',?,?,1"] : []), ...(c.firstUse ? ["'$.turnUsed',coalesce(json_extract(message,'$.turnUsed'),?)"] : [])];
  const values = [...(newDay ? [day, `$.weeks."${weekOf(day)}"`] : []), ...(c.firstUse ? [now] : [])];
  await db.prepare(`UPDATE notifications SET message=json_set(message,${set.join(",")})
    WHERE id=? AND user_id=? AND type='assistant_link' AND ${detail("turn")}=?`)
    .bind(...values, rowId(c.id), c.userId, c.turn).run();
}

/** End it, whoever's it is. For us: a new password, a ban, a key that was used twice. */
export async function dropConnection(db: D1Binding, id: string): Promise<void> {
  await db.prepare(`DELETE FROM notifications WHERE id=? AND type='assistant_link' AND ${customerAppAuthority}`).bind(rowId(id)).run();
}

/** Disconnect in Settings: only the member's own. True when it is really gone. */
export async function disconnect(db: D1Binding, userId: string, id: string): Promise<boolean> {
  const [, left] = await db.batch([
    db.prepare(`DELETE FROM notifications WHERE id=? AND user_id=? AND type='assistant_link' AND ${customerAppAuthority}`).bind(rowId(id), userId),
    db.prepare("SELECT id FROM notifications WHERE id=? AND user_id=? AND type='assistant_link'").bind(rowId(id), userId),
  ]);
  return left.results.length === 0;
}

export interface ListedConnection {
  id: string;
  app: AppId;
  /** Days, "2026-12-24". */
  since: string;
  lastUsed: string | null;
}

/** The member's working connections, newest first. */
export async function listConnections(db: D1Binding, auth: D1Binding, userId: string, now = Date.now()): Promise<ListedConnection[]> {
  const [rows, account] = await Promise.all([
    db.prepare(`SELECT id,message FROM notifications WHERE user_id=? AND type='assistant_link' ORDER BY created_at DESC,id LIMIT 20`)
      .bind(userId).all<{ id: string; message: string }>(),
    accountState(auth, userId, now),
  ]);
  return rows.results.flatMap((row) => {
    const link = readLink(row.message);
    if (!link || link.turn === 0 || link.until <= now || link.stamp !== account?.stamp) return [];
    return [{ id: row.id.slice(rowId("").length), app: link.app, since: dayOf(link.made), lastUsed: link.lastDay }];
  });
}

export interface AssistantUse {
  /** Members with a working connection now. */
  members: number;
  /** The last four weeks, oldest first: how many members used it in each. */
  weeks: { week: string; members: number }[];
  /** Members who used it in at least three of those four weeks. */
  regulars: number;
}

/**
 * For /admin/analytics: how many members, never who or what for. Reads only
 * this kind of row, by its id: ";" is the sign after ":". Both ends go along
 * as values, because the live database refuses a statement with a ";" in it.
 */
export async function assistantUse(db: D1Binding, now = Date.now()): Promise<AssistantUse> {
  const { results } = await db.prepare("SELECT user_id,message FROM notifications WHERE id>=? AND id<? AND type='assistant_link' LIMIT 5000")
    .bind("assistant:", "assistant;").all<{ user_id: string; message: string }>();
  const thisWeek = Date.parse(`${weekOf(dayOf(now))}T00:00:00Z`);
  const weeks = [3, 2, 1, 0].map((n) => new Date(thisWeek - n * 7 * DAY).toISOString().slice(0, 10));
  const used = new Map<string, Set<string>>();
  for (const row of results) {
    const link = readLink(row.message);
    if (!link || link.turn === 0 || link.until <= now) continue;
    const seen = used.get(row.user_id) ?? new Set<string>();
    for (const week of weeks) if (link.weeks[week]) seen.add(week);
    used.set(row.user_id, seen);
  }
  const members = [...used.values()];
  return {
    members: members.length,
    weeks: weeks.map((week) => ({ week, members: members.filter((m) => m.has(week)).length })),
    regulars: members.filter((m) => m.size >= 3).length,
  };
}
