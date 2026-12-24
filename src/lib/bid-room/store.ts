/**
 * The Bid Room in the database. D1 only (the live site).
 *
 * No new table: a room is one row of `notifications`, type 'bid_room', id
 * 'bidroom:<user>:<tender>', with the room as JSON in `message`. That table
 * is the member's own, is removed with the account, and every reader of it
 * asks for its own types, so a room never shows up as a notice.
 *
 * Every statement checks the member again in SQL: an active account, a
 * tender the public can see (or one this member already kept), and, to
 * write, Trade Pro or a running trial. Reading your own room needs no plan:
 * when a trial ends the notes stay readable.
 */
import { randomUUID } from "node:crypto";
import { customerAppAuthority, type D1Binding } from "@/lib/d1/contracts";
import { vpsAppDatabase } from "@/lib/d1/http-binding";
import { isVpsLiveCustomerAuth } from "@/lib/d1/staging-config";
import { STAGES, DECISIONS, readRoom, sameRoom, writeRoom, type Decision, type Room, type Stage, type StoredRoom } from "./model";

/** The live database, or null where there is none (a local demo copy, the old Supabase copy). */
export function bidRoomDb(): D1Binding | null {
  return isVpsLiveCustomerAuth() ? vpsAppDatabase() : null;
}

const NOW = "strftime('%Y-%m-%dT%H:%M:%fZ','now')";
const activeMember = `u.status='active' AND ${customerAppAuthority}`;
/** The same rule as the tender page's full details (lib/d1/vps-rfp-detail): a paid plan, or a trial that is running. */
const entitled = `EXISTS (SELECT 1 FROM organization_members m JOIN organizations o ON o.id=m.organization_id
  WHERE m.user_id=u.id AND o.status='active' AND o.is_demo=0
    AND (EXISTS (SELECT 1 FROM subscriptions s WHERE s.organization_id=o.id AND s.status IN ('active','comped') AND s.tier IN ('pro','featured'))
      OR EXISTS (SELECT 1 FROM trade_trials t WHERE t.organization_id=o.id AND o.organization_type='trade_company'
        AND julianday(t.started_at)<=julianday('now') AND julianday(t.ends_at)>julianday('now'))))`;
const roomId = "'bidroom:'||u.id||':'||r.id";
const isSaved = "EXISTS (SELECT 1 FROM saved_rfps k WHERE k.user_id=u.id AND k.rfp_id=r.id)";
const hasRoom = `EXISTS (SELECT 1 FROM notifications w WHERE w.id=${roomId} AND w.user_id=u.id AND w.type='bid_room')`;
/** On the board, or already kept by this member and still public history (never a draft or a rejected post). */
const reachable = `r.is_demo=0 AND r.status IN ('published','closed','awarded','expired','archived')
  AND (r.status='published' OR ${isSaved} OR ${hasRoom})`;

export interface RoomCompany {
  categoryIds: string[];
  regionIds: string[];
  /** Finished projects published on the profile. */
  projects: number;
  /** Clients who agreed to be called as a reference. */
  references: number;
}

/** The tender as the database has it. The room falls back to it once a job has left the public board (a manager's job that ended). */
export interface RoomTender {
  title: string;
  summary: string | null;
  deadline: string | null;
  open: boolean;
  sourceType: string;
  city: string | null;
  province: string | null;
  regionName: string | null;
  categories: string[];
}

export interface RoomPage {
  rfpId: string;
  saved: boolean;
  stored: StoredRoom | null;
  company: RoomCompany | null;
  tender: RoomTender;
}

const ids = (json: unknown): string[] => {
  try {
    const list: unknown = JSON.parse(typeof json === "string" ? json : "[]");
    return Array.isArray(list) ? list.filter((v): v is string => typeof v === "string" && v !== "") : [];
  } catch {
    return [];
  }
};

/** The member's room for one tender, with what their profile says about them. One trip. Null: no such tender for this member. */
export async function loadRoom(db: D1Binding, a: { userId: string; orgId: string; slug: string }): Promise<RoomPage | null> {
  const [rooms, companies] = await db.batch([
    db.prepare(`SELECT r.id AS rfp_id, n.message AS message, ${isSaved} AS saved,
        r.title,r.summary,r.deadline,r.status='published' AS open,r.source_type,r.city,r.province,
        (SELECT g.name FROM regions g WHERE g.id=r.region_id) AS region,
        (SELECT json_group_array(c.name) FROM rfp_categories k JOIN trade_categories c ON c.id=k.category_id WHERE k.rfp_id=r.id) AS trades
      FROM users_profile u JOIN rfp_posts r ON r.slug=?
      LEFT JOIN notifications n ON n.id=${roomId} AND n.user_id=u.id AND n.type='bid_room'
      WHERE u.id=? AND ${activeMember} AND ${reachable}`).bind(a.slug, a.userId),
    db.prepare(`SELECT
        (SELECT json_group_array(category_id) FROM organization_categories WHERE organization_id=o.id) AS categories,
        (SELECT json_group_array(region_id) FROM organization_regions WHERE organization_id=o.id) AS regions,
        (SELECT count(*) FROM case_studies c WHERE c.organization_id=o.id AND c.status='published') AS projects,
        (SELECT count(*) FROM vendor_reviews v WHERE v.organization_id=o.id AND v.status='published' AND v.reference_ok=1 AND v.case_study_id IS NOT NULL) AS refs
      FROM users_profile u JOIN organization_members m ON m.user_id=u.id JOIN organizations o ON o.id=m.organization_id
      WHERE u.id=? AND o.id=? AND ${activeMember}`).bind(a.userId, a.orgId),
  ]);
  const row = rooms.results[0] as {
    rfp_id: string; message: string | null; saved: number; title: string; summary: string | null; deadline: string | null; open: number;
    source_type: string; city: string | null; province: string | null; region: string | null; trades: string;
  } | undefined;
  if (!row) return null;
  const c = companies.results[0] as { categories: string; regions: string; projects: number; refs: number } | undefined;
  return {
    rfpId: row.rfp_id,
    saved: Number(row.saved) === 1,
    stored: readRoom(row.message),
    company: c ? { categoryIds: ids(c.categories), regionIds: ids(c.regions), projects: Number(c.projects), references: Number(c.refs) } : null,
    tender: {
      title: row.title, summary: row.summary, deadline: row.deadline, open: Number(row.open) === 1, sourceType: row.source_type,
      city: row.city, province: row.province, regionName: row.region, categories: ids(row.trades),
    },
  };
}

export type SaveResult =
  | { status: "saved"; rev: number }
  /** Someone (another tab or phone) saved since this copy was opened. Their copy, so nothing is lost. */
  | { status: "changed"; stored: StoredRoom }
  | { status: "plan" }
  | { status: "missing" };

/**
 * Save a room, only on top of the version it was opened from. The first save
 * also puts the tender on the member's list. One trip, all or nothing.
 */
export async function saveRoom(db: D1Binding, a: { userId: string; slug: string; room: Room; rev: number }): Promise<SaveResult> {
  const next = a.rev + 1;
  const [write, , state] = await db.batch([
    db.prepare(`INSERT INTO notifications(id,user_id,type,title,message,link_url,read_at,created_at)
      SELECT ${roomId},u.id,'bid_room',r.title,?,'/dashboard/saved-rfps/'||r.slug,${NOW},${NOW}
      FROM users_profile u JOIN rfp_posts r ON r.slug=?
      WHERE u.id=? AND ${activeMember} AND ${reachable} AND ${entitled}
      ON CONFLICT(id) DO UPDATE SET title=excluded.title,message=excluded.message,link_url=excluded.link_url,read_at=excluded.read_at
        WHERE notifications.user_id=excluded.user_id AND notifications.type='bid_room'
          AND CASE WHEN json_valid(notifications.message) THEN coalesce(json_extract(notifications.message,'$.rev'),0) ELSE 0 END=?
      RETURNING id`).bind(writeRoom(a.room, next), a.slug, a.userId, a.rev),
    db.prepare(`INSERT INTO saved_rfps(id,user_id,organization_id,rfp_id)
      SELECT ?,u.id,(SELECT CASE WHEN count(*)=1 THEN max(organization_id) END FROM organization_members WHERE user_id=u.id),r.id
      FROM users_profile u JOIN rfp_posts r ON r.slug=?
      WHERE u.id=? AND ${activeMember} AND r.is_demo=0 AND r.status='published' AND ${entitled} AND ${hasRoom}
      ON CONFLICT(user_id,rfp_id) DO NOTHING`).bind(randomUUID(), a.slug, a.userId),
    db.prepare(`SELECT n.message AS message, ${entitled} AS pro FROM users_profile u JOIN rfp_posts r ON r.slug=?
      LEFT JOIN notifications n ON n.id=${roomId} AND n.user_id=u.id AND n.type='bid_room'
      WHERE u.id=? AND ${activeMember} AND ${reachable}`).bind(a.slug, a.userId),
  ]);
  if (write.results.length) return { status: "saved", rev: next };
  const now = state.results[0] as { message: string | null; pro: number } | undefined;
  if (!now) return { status: "missing" };
  if (Number(now.pro) !== 1) return { status: "plan" };
  const stored = readRoom(now.message);
  if (!stored) return { status: "missing" };
  // An earlier save can land although its answer never came back: the same content is already there.
  return sameRoom(stored.room, a.room) ? { status: "saved", rev: stored.rev } : { status: "changed", stored };
}

/** What My bids shows of a room. The notes and the price stay in the database until the room itself is opened. */
export interface RoomSummary {
  stage: Stage;
  decision: Decision | null;
  done: number;
  total: number;
}

/** The member's rooms by tender slug, for My bids. One read on the notifications (user_id) index. */
export async function listRooms(db: D1Binding, userId: string): Promise<Map<string, RoomSummary>> {
  const { results } = await db.prepare(`SELECT r.slug AS slug,
      json_extract(n.message,'$.stage') AS stage, json_extract(n.message,'$.decision') AS decision,
      json_extract(n.message,'$.done') AS done, json_extract(n.message,'$.total') AS total
    FROM users_profile u JOIN notifications n ON n.user_id=u.id AND n.type='bid_room' AND json_valid(n.message)
    JOIN rfp_posts r ON r.id=substr(n.id,length(n.user_id)+10)
    WHERE u.id=? AND ${activeMember} LIMIT 1000`).bind(userId)
    .all<{ slug: string; stage: unknown; decision: unknown; done: unknown; total: unknown }>();
  const out = new Map<string, RoomSummary>();
  for (const r of results) {
    if (!STAGES.includes(r.stage as Stage)) continue;
    const total = Number(r.total) || 0;
    out.set(r.slug, {
      stage: r.stage as Stage,
      decision: DECISIONS.includes(r.decision as Decision) ? (r.decision as Decision) : null,
      done: Math.min(Number(r.done) || 0, total),
      total,
    });
  }
  return out;
}
