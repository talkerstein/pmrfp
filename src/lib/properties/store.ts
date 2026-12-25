/**
 * Property Management Command Centre: the D1 store (deploy/vps/pm-properties.sql,
 * applied by Dev). D1 only: the live site reads D1, and the Supabase recovery
 * copy has no such tables.
 *
 * Every read and write is scoped to one company and checks, in the same SQL
 * statement, that the user is an active member of it (property manager or
 * agent, company not suspended). Archiving, restoring and deleting a property
 * also need the member's role to be owner or admin. Writes run only while the
 * database is the native app authority. Existing PM-tool records are only
 * read here (and linked by id); this module never changes them.
 */
import { randomUUID } from "node:crypto";
import { customerAppAuthority, type D1Binding } from "@/lib/d1/contracts";
import { vpsAppDatabase } from "@/lib/d1/http-binding";
import { isVpsLiveCustomerAuth } from "@/lib/d1/staging-config";
import { activeMember } from "@/lib/d1/pm-tools";
import type {
  ActivityAction, ActivityRow, CertificateRecord, CompanyRecords, ComparisonRecord, ContractRecord, LinkRow, PropertyCountry,
  PropertyInput, PropertyRow, RecordType, RfpRecord, RosterRecord, TaskInput, TaskRow, VendorInput, VendorRow,
} from "./rules";
import { nextDue } from "./rules";

export const PROPERTY_TABLES = ["pm_properties", "pm_property_vendors", "pm_property_tasks", "pm_property_links", "pm_property_activity"] as const;

/** Who is acting: the signed-in user and their company. */
export interface Scope {
  userId: string;
  orgId: string;
}

const NOW = "strftime('%Y-%m-%dT%H:%M:%fZ','now')";
const admin = `EXISTS(SELECT 1 FROM organization_members a WHERE a.user_id=? AND a.organization_id=? AND a.role IN ('owner','admin'))`;

// ── Is it switched on? ─────────────────────────────────────────────────

let readyCache: { at: number; ready: boolean } | null = null;

/** True once Dev has applied deploy/vps/pm-properties.sql. Cached for a minute. */
export async function propertiesReady(db: D1Binding, now = Date.now()): Promise<boolean> {
  if (readyCache && now - readyCache.at < 60_000) return readyCache.ready;
  const row = await db
    .prepare(`SELECT count(*) AS n FROM sqlite_master WHERE type='table' AND name IN (${PROPERTY_TABLES.map(() => "?").join(",")})`)
    .bind(...PROPERTY_TABLES)
    .first<{ n: number }>();
  const ready = Number(row?.n ?? 0) === PROPERTY_TABLES.length;
  readyCache = { at: now, ready };
  return ready;
}

export function resetPropertiesReady() {
  readyCache = null;
}

/** The live server, with the tables in place. Never throws: a failed check reads as "not yet". */
export async function propertiesAvailable(): Promise<boolean> {
  if (!isVpsLiveCustomerAuth()) return false;
  try {
    return await propertiesReady(vpsAppDatabase());
  } catch {
    return false;
  }
}

// ── Reads ──────────────────────────────────────────────────────────────

const PROPERTY_COLS = "id,organization_id,name,address,city,province,postal_code,country,property_type,units,notes,archived_at,created_at,updated_at";
const VENDOR_COLS = "id,property_id,vendor_name,trade_slug,service,contact_name,contact_email,contact_phone,vendor_organization_id,notes,created_at";
const TASK_COLS = "id,property_id,title,details,kind,priority,status,due_on,repeat_months,vendor_id,completed_at,created_at";
const RFP_STATUSES = "'published','pending_review','closed','awarded','expired'";

type Row = Record<string, unknown>;

function companyRecordStatements(db: D1Binding, s: Scope) {
  return [
    db.prepare(`SELECT id,building_name,building_address,service_detail,vendor_name,vendor_email,trade_slug,start_date,end_date,
        auto_renews,notice_days,retender_rfp_id FROM service_contracts WHERE organization_id=? AND ${activeMember}
        ORDER BY end_date IS NULL,end_date,id LIMIT 1000`).bind(s.orgId, s.userId, s.orgId),
    db.prepare(`SELECT id,vendor_name,contact_email,vendor_organization_id,cert_type,expires_on FROM vendor_certificates
        WHERE organization_id=? AND ${activeMember} ORDER BY expires_on IS NULL,expires_on,id LIMIT 1000`).bind(s.orgId, s.userId, s.orgId),
    db.prepare(`SELECT r.id,r.title,r.status,r.deadline,r.exact_address,r.city,
        (SELECT count(*) FROM rfp_interests i WHERE i.rfp_id=r.id) AS interests
        FROM rfp_posts r WHERE (r.posted_by_organization_id=? OR r.posted_by_user_id IN
          (SELECT user_id FROM organization_members WHERE organization_id=?))
        AND r.status IN (${RFP_STATUSES}) AND ${activeMember} ORDER BY r.created_at DESC,r.id LIMIT 200`).bind(s.orgId, s.orgId, s.userId, s.orgId),
    db.prepare(`SELECT c.id,c.title,c.building_name,c.building_address,c.awarded_at,c.awarded_company,
        (SELECT count(*) FROM bid_comparison_bids b WHERE b.comparison_id=c.id AND b.organization_id=c.organization_id) AS bids
        FROM bid_comparisons c WHERE c.organization_id=? AND ${activeMember} ORDER BY c.updated_at DESC,c.id LIMIT 200`).bind(s.orgId, s.userId, s.orgId),
    db.prepare(`SELECT id,building_name,address FROM emergency_rosters WHERE organization_id=? AND ${activeMember}
        ORDER BY building_name,id LIMIT 500`).bind(s.orgId, s.userId, s.orgId),
  ];
}

function companyRecords(results: { results: Row[] }[]): CompanyRecords {
  const [contracts, certificates, rfps, comparisons, rosters] = results.map((r) => r.results);
  return {
    contracts: contracts.map((c) => ({ ...c, auto_renews: Boolean(c.auto_renews), notice_days: Number(c.notice_days ?? 60) }) as ContractRecord),
    certificates: certificates as unknown as CertificateRecord[],
    rfps: rfps.map((r) => ({ ...r, interests: Number(r.interests ?? 0) }) as RfpRecord),
    comparisons: comparisons.map((c) => ({ ...c, bids: Number(c.bids ?? 0) }) as ComparisonRecord),
    rosters: rosters as unknown as RosterRecord[],
  };
}

const asProperty = (r: Row) => ({ ...r, units: r.units === null || r.units === undefined ? null : Number(r.units) }) as PropertyRow;
const asTask = (r: Row) => ({ ...r, repeat_months: Number(r.repeat_months ?? 0) }) as TaskRow;

export interface CommandData extends CompanyRecords {
  properties: PropertyRow[];
  vendors: VendorRow[];
  tasks: TaskRow[];
  links: LinkRow[];
}

/**
 * Everything the Command Centre needs, in one round trip. Not a member: every
 * list is empty. Tasks are the open ones, plus (for the board report) those
 * completed since `doneSince`, an ISO timestamp.
 */
export async function loadCommandCentre(s: Scope, db: D1Binding = vpsAppDatabase(), doneSince: string | null = null): Promise<CommandData> {
  const results = await db.batch<Row>([
    db.prepare(`SELECT ${PROPERTY_COLS} FROM pm_properties WHERE organization_id=? AND ${activeMember}
        ORDER BY archived_at IS NOT NULL,name COLLATE NOCASE,id LIMIT 500`).bind(s.orgId, s.userId, s.orgId),
    db.prepare(`SELECT ${VENDOR_COLS} FROM pm_property_vendors WHERE organization_id=? AND ${activeMember}
        ORDER BY vendor_name COLLATE NOCASE,id LIMIT 5000`).bind(s.orgId, s.userId, s.orgId),
    db.prepare(`SELECT ${TASK_COLS} FROM pm_property_tasks WHERE organization_id=?
        AND (status='open' OR (? IS NOT NULL AND status='done' AND completed_at>=?)) AND ${activeMember}
        ORDER BY status='done',due_on IS NULL,due_on,completed_at DESC,id LIMIT 5000`).bind(s.orgId, doneSince, doneSince, s.userId, s.orgId),
    db.prepare(`SELECT property_id,record_type,record_id FROM pm_property_links WHERE organization_id=? AND ${activeMember}
        LIMIT 10000`).bind(s.orgId, s.userId, s.orgId),
    ...companyRecordStatements(db, s),
  ]);
  return {
    properties: results[0].results.map(asProperty),
    vendors: results[1].results as unknown as VendorRow[],
    tasks: results[2].results.map(asTask),
    links: results[3].results as unknown as LinkRow[],
    ...companyRecords(results.slice(4)),
  };
}

/** Has the company added a property yet (archived ones count)? */
export async function hasAnyProperty(s: Scope, db: D1Binding = vpsAppDatabase()): Promise<boolean> {
  const row = await db.prepare(`SELECT 1 AS found FROM pm_properties WHERE organization_id=? AND ${activeMember} LIMIT 1`)
    .bind(s.orgId, s.userId, s.orgId).first<{ found: number }>();
  return row !== null;
}

export interface PropertyWorkspace extends CompanyRecords {
  property: PropertyRow;
  vendors: VendorRow[];
  tasks: TaskRow[];
  links: LinkRow[];
  activity: ActivityRow[];
  /** Owner or admin of the company: may archive, restore and delete. */
  canAdmin: boolean;
}

/** One property with its vendors, tasks, links, history and the company's records. Null: not this company's. */
export async function loadProperty(s: Scope, id: string, db: D1Binding = vpsAppDatabase()): Promise<PropertyWorkspace | null> {
  const results = await db.batch<Row>([
    db.prepare(`SELECT ${PROPERTY_COLS} FROM pm_properties WHERE id=? AND organization_id=? AND ${activeMember}`).bind(id, s.orgId, s.userId, s.orgId),
    // The vendor's PMRFP profile, only while it is a live, real listing.
    db.prepare(`SELECT ${VENDOR_COLS.split(",").map((c) => `v.${c}`).join(",")},o.slug AS vendor_slug FROM pm_property_vendors v
        LEFT JOIN organizations o ON o.id=v.vendor_organization_id AND ${LISTED_TRADE}
        WHERE v.property_id=? AND v.organization_id=? AND ${activeMember}
        ORDER BY v.vendor_name COLLATE NOCASE,v.id LIMIT 500`).bind(id, s.orgId, s.userId, s.orgId),
    db.prepare(`SELECT ${TASK_COLS} FROM pm_property_tasks WHERE property_id=? AND organization_id=? AND ${activeMember}
        ORDER BY status='done',due_on IS NULL,due_on,completed_at DESC,created_at,id LIMIT 500`).bind(id, s.orgId, s.userId, s.orgId),
    db.prepare(`SELECT property_id,record_type,record_id FROM pm_property_links WHERE property_id=? AND organization_id=? AND ${activeMember}
        LIMIT 2000`).bind(id, s.orgId, s.userId, s.orgId),
    db.prepare(`SELECT a.id,a.property_id,a.user_id,u.full_name AS user_name,a.action,a.subject,a.record_type,a.created_at
        FROM pm_property_activity a LEFT JOIN users_profile u ON u.id=a.user_id
        WHERE a.property_id=? AND a.organization_id=? AND ${activeMember} ORDER BY a.created_at DESC,a.rowid DESC LIMIT 100`).bind(id, s.orgId, s.userId, s.orgId),
    db.prepare(`SELECT CASE WHEN ${admin} THEN 1 ELSE 0 END AS can_admin`).bind(s.userId, s.orgId),
    ...companyRecordStatements(db, s),
  ]);
  const property = results[0].results[0];
  if (!property) return null;
  return {
    property: asProperty(property),
    vendors: results[1].results as unknown as VendorRow[],
    tasks: results[2].results.map(asTask),
    links: results[3].results as unknown as LinkRow[],
    activity: results[4].results as unknown as ActivityRow[],
    canAdmin: Number(results[5].results[0]?.can_admin ?? 0) === 1,
    ...companyRecords(results.slice(6)),
  };
}

// ── Writes ─────────────────────────────────────────────────────────────

/** The property is this company's, still active, and the user may work on it. Binds: property id, org id, user id, org id. */
const ACTIVE_PROPERTY = `EXISTS(SELECT 1 FROM pm_properties p WHERE p.id=? AND p.organization_id=? AND p.archived_at IS NULL) AND ${activeMember} AND ${customerAppAuthority}`;

/** Write one line of a property's history. Only after the change itself succeeded. */
export async function logActivity(s: Scope, propertyId: string, action: ActivityAction, subject: string | null, recordType: RecordType | null = null, db: D1Binding = vpsAppDatabase()) {
  await db.prepare(`INSERT INTO pm_property_activity(id,property_id,organization_id,user_id,action,subject,record_type)
      SELECT ?,p.id,p.organization_id,?,?,?,? FROM pm_properties p
      WHERE p.id=? AND p.organization_id=? AND ${activeMember} AND ${customerAppAuthority}`)
    .bind(randomUUID(), s.userId, action, subject ? subject.slice(0, 200) : null, recordType, propertyId, s.orgId, s.userId, s.orgId)
    .run();
}

/** Log, but never let a history line undo a change that already happened. */
async function record(s: Scope, propertyId: string, action: ActivityAction, subject: string | null, recordType: RecordType | null, db: D1Binding) {
  try {
    await logActivity(s, propertyId, action, subject, recordType, db);
  } catch (error) {
    console.error("[properties] activity not written", action, error instanceof Error ? error.message : error);
  }
}

export async function createProperty(s: Scope, input: PropertyInput, country: PropertyCountry, db: D1Binding = vpsAppDatabase()): Promise<string | null> {
  const id = randomUUID();
  const result = await db.prepare(`INSERT INTO pm_properties(id,organization_id,created_by,name,address,city,province,postal_code,country,property_type,units,notes)
      SELECT ?,?,?,?,?,?,?,?,?,?,?,? WHERE ${activeMember} AND ${customerAppAuthority}`)
    .bind(id, s.orgId, s.userId, input.name, input.address, input.city, input.province, input.postal_code, country,
      input.property_type, input.units, input.notes, s.userId, s.orgId)
    .run();
  if (result.meta.changes !== 1) return null;
  await record(s, id, "property_added", input.name, null, db);
  return id;
}

export async function updateProperty(s: Scope, id: string, input: PropertyInput, db: D1Binding = vpsAppDatabase()): Promise<boolean> {
  const result = await db.prepare(`UPDATE pm_properties SET name=?,address=?,city=?,province=?,postal_code=?,property_type=?,units=?,notes=?,updated_at=${NOW}
      WHERE id=? AND organization_id=? AND archived_at IS NULL AND ${activeMember} AND ${customerAppAuthority}`)
    .bind(input.name, input.address, input.city, input.province, input.postal_code, input.property_type, input.units, input.notes,
      id, s.orgId, s.userId, s.orgId)
    .run();
  if (result.meta.changes !== 1) return false;
  await record(s, id, "property_updated", input.name, null, db);
  return true;
}

/** Archive (hide from the Command Centre, keep everything) or restore. Owner or admin only. */
export async function setPropertyArchived(s: Scope, id: string, archived: boolean, db: D1Binding = vpsAppDatabase()): Promise<boolean> {
  const row = await db.prepare(`UPDATE pm_properties SET archived_at=${archived ? NOW : "NULL"},updated_at=${NOW}
      WHERE id=? AND organization_id=? AND archived_at IS ${archived ? "" : "NOT "}NULL
        AND ${activeMember} AND ${admin} AND ${customerAppAuthority} RETURNING name`)
    .bind(id, s.orgId, s.userId, s.orgId, s.userId, s.orgId)
    .first<{ name: string }>();
  if (!row) return false;
  await record(s, id, archived ? "property_archived" : "property_restored", row.name, null, db);
  return true;
}

/**
 * Delete an archived property and everything recorded on it (vendors,
 * tasks, links, history). Owner or admin only. The linked records in the
 * other tools stay where they are.
 */
export async function deleteProperty(s: Scope, id: string, db: D1Binding = vpsAppDatabase()): Promise<boolean> {
  const allowed = `EXISTS(SELECT 1 FROM pm_properties p WHERE p.id=? AND p.organization_id=? AND p.archived_at IS NOT NULL)
    AND ${activeMember} AND ${admin} AND ${customerAppAuthority}`;
  const binds = [id, s.orgId, s.userId, s.orgId, s.userId, s.orgId];
  const children = ["pm_property_activity", "pm_property_links", "pm_property_tasks", "pm_property_vendors"].map((table) =>
    db.prepare(`DELETE FROM ${table} WHERE property_id=? AND organization_id=? AND ${allowed}`).bind(id, s.orgId, ...binds));
  const results = await db.batch([
    ...children,
    db.prepare(`DELETE FROM pm_properties WHERE id=? AND organization_id=? AND archived_at IS NOT NULL
        AND ${activeMember} AND ${admin} AND ${customerAppAuthority}`).bind(id, s.orgId, s.userId, s.orgId, s.userId, s.orgId),
  ]);
  return results[results.length - 1]?.meta.changes === 1;
}

const LISTED_TRADE = "o.organization_type IN ('trade_company','supplier') AND o.status='active' AND o.is_demo=0";

/**
 * Assign a vendor to a property. Its PMRFP company is the one from the user's
 * own Trusted trades list when `trustedOrgId` is on that list; otherwise it is
 * matched by email when exactly one active trade company or supplier has it.
 */
export async function addVendor(s: Scope, propertyId: string, input: VendorInput, db: D1Binding = vpsAppDatabase(), trustedOrgId: string | null = null): Promise<string | null> {
  const id = randomUUID();
  const result = await db.prepare(`INSERT INTO pm_property_vendors(id,property_id,organization_id,created_by,vendor_name,trade_slug,service,
        contact_name,contact_email,contact_phone,notes,vendor_organization_id)
      SELECT ?,?,?,?,?,?,?,?,?,?,?,
        CASE
          WHEN EXISTS(SELECT 1 FROM trusted_list_items t JOIN organizations o ON o.id=t.organization_id
            WHERE t.owner_id=? AND t.organization_id=? AND ${LISTED_TRADE}) THEN ?
          WHEN ? IS NULL THEN NULL
          ELSE (SELECT CASE WHEN count(*)=1 THEN min(o.id) END FROM organizations o WHERE lower(trim(o.email))=? AND ${LISTED_TRADE}) END
      WHERE ${ACTIVE_PROPERTY}`)
    .bind(id, propertyId, s.orgId, s.userId, input.vendor_name, input.trade_slug, input.service, input.contact_name, input.contact_email,
      input.contact_phone, input.notes, s.userId, trustedOrgId, trustedOrgId, input.contact_email, input.contact_email,
      propertyId, s.orgId, s.userId, s.orgId)
    .run();
  if (result.meta.changes !== 1) return null;
  await record(s, propertyId, "vendor_assigned", input.vendor_name, null, db);
  return id;
}

export async function removeVendor(s: Scope, propertyId: string, vendorId: string, db: D1Binding = vpsAppDatabase()): Promise<boolean> {
  const [, removed] = await db.batch<{ vendor_name: string }>([
    // Tasks keep their history; they just lose the vendor.
    db.prepare(`UPDATE pm_property_tasks SET vendor_id=NULL WHERE vendor_id=? AND property_id=? AND organization_id=? AND ${ACTIVE_PROPERTY}`)
      .bind(vendorId, propertyId, s.orgId, propertyId, s.orgId, s.userId, s.orgId),
    db.prepare(`DELETE FROM pm_property_vendors WHERE id=? AND property_id=? AND organization_id=? AND ${ACTIVE_PROPERTY} RETURNING vendor_name`)
      .bind(vendorId, propertyId, s.orgId, propertyId, s.orgId, s.userId, s.orgId),
  ]);
  const name = removed?.results[0]?.vendor_name;
  if (!name) return false;
  await record(s, propertyId, "vendor_removed", name, null, db);
  return true;
}

export async function addTask(s: Scope, propertyId: string, input: TaskInput, db: D1Binding = vpsAppDatabase()): Promise<string | null> {
  const id = randomUUID();
  const result = await db.prepare(`INSERT INTO pm_property_tasks(id,property_id,organization_id,created_by,title,details,kind,priority,due_on,repeat_months,vendor_id)
      SELECT ?,?,?,?,?,?,?,?,?,?,? WHERE ${ACTIVE_PROPERTY}
        AND (? IS NULL OR EXISTS(SELECT 1 FROM pm_property_vendors v WHERE v.id=? AND v.property_id=? AND v.organization_id=?))`)
    .bind(id, propertyId, s.orgId, s.userId, input.title, input.details, input.kind, input.priority, input.due_on, input.repeat_months,
      input.vendor_id, propertyId, s.orgId, s.userId, s.orgId, input.vendor_id, input.vendor_id, propertyId, s.orgId)
    .run();
  if (result.meta.changes !== 1) return null;
  await record(s, propertyId, "task_added", input.title, null, db);
  return id;
}

/**
 * Mark a task done (and, when it repeats, add the next one) or open again.
 * Returns the next due date when one was added.
 */
export async function setTaskDone(s: Scope, propertyId: string, taskId: string, done: boolean, now = new Date(), db: D1Binding = vpsAppDatabase()): Promise<{ ok: boolean; next: string | null }> {
  const task = await db.prepare(`SELECT ${TASK_COLS},updated_at FROM pm_property_tasks
      WHERE id=? AND property_id=? AND organization_id=? AND ${activeMember}`)
    .bind(taskId, propertyId, s.orgId, s.userId, s.orgId)
    .first<Row>();
  if (!task || (task.status === "done") === done) return { ok: false, next: null };
  if (!done) {
    const result = await db.prepare(`UPDATE pm_property_tasks SET status='open',completed_at=NULL,completed_by=NULL,updated_at=${NOW}
        WHERE id=? AND property_id=? AND organization_id=? AND status='done' AND ${ACTIVE_PROPERTY}`)
      .bind(taskId, propertyId, s.orgId, propertyId, s.orgId, s.userId, s.orgId)
      .run();
    if (result.meta.changes !== 1) return { ok: false, next: null };
    await record(s, propertyId, "task_reopened", String(task.title), null, db);
    return { ok: true, next: null };
  }
  const stamp = now.toISOString();
  const next = nextDue(task.due_on as string | null, Number(task.repeat_months ?? 0));
  const statements = [
    db.prepare(`UPDATE pm_property_tasks SET status='done',completed_at=?,completed_by=?,updated_at=${NOW}
        WHERE id=? AND property_id=? AND organization_id=? AND status='open' AND updated_at=? AND ${ACTIVE_PROPERTY}`)
      .bind(stamp, s.userId, taskId, propertyId, s.orgId, String(task.updated_at), propertyId, s.orgId, s.userId, s.orgId),
  ];
  if (next) {
    // Only when the update above applied (its completed_at is this call's stamp).
    statements.push(db.prepare(`INSERT INTO pm_property_tasks(id,property_id,organization_id,created_by,title,details,kind,priority,due_on,repeat_months,vendor_id)
        SELECT ?,property_id,organization_id,?,title,details,kind,priority,?,repeat_months,vendor_id FROM pm_property_tasks
        WHERE id=? AND organization_id=? AND status='done' AND completed_at=? AND completed_by=?`)
      .bind(randomUUID(), s.userId, next, taskId, s.orgId, stamp, s.userId));
  }
  const results = await db.batch(statements);
  if (results[0]?.meta.changes !== 1) return { ok: false, next: null };
  await record(s, propertyId, "task_done", String(task.title), null, db);
  return { ok: true, next };
}

export async function deleteTask(s: Scope, propertyId: string, taskId: string, db: D1Binding = vpsAppDatabase()): Promise<boolean> {
  const row = await db.prepare(`DELETE FROM pm_property_tasks WHERE id=? AND property_id=? AND organization_id=? AND ${ACTIVE_PROPERTY} RETURNING title`)
    .bind(taskId, propertyId, s.orgId, propertyId, s.orgId, s.userId, s.orgId)
    .first<{ title: string }>();
  if (!row) return false;
  await record(s, propertyId, "task_deleted", row.title, null, db);
  return true;
}

/** The record is the company's own: its title, or null. RFPs count when the company or one of its members posted them. */
const OWN_RECORD: Record<RecordType, string> = {
  contract: `SELECT coalesce(service_detail,vendor_name,building_name,'') AS title FROM service_contracts WHERE id=? AND organization_id=?`,
  certificate: `SELECT vendor_name AS title FROM vendor_certificates WHERE id=? AND organization_id=?`,
  comparison: `SELECT title FROM bid_comparisons WHERE id=? AND organization_id=?`,
  roster: `SELECT building_name AS title FROM emergency_rosters WHERE id=? AND organization_id=?`,
  rfp: `SELECT title FROM rfp_posts WHERE id=? AND (posted_by_organization_id=? OR posted_by_user_id IN
    (SELECT user_id FROM organization_members WHERE organization_id=?)) AND status IN (${RFP_STATUSES})`,
};

/** Link one of the company's existing records to a property. False: not found, not theirs, or already linked. */
export async function linkRecord(s: Scope, propertyId: string, type: RecordType, recordId: string, db: D1Binding = vpsAppDatabase()): Promise<boolean> {
  const sql = OWN_RECORD[type];
  const binds = type === "rfp" ? [recordId, s.orgId, s.orgId] : [recordId, s.orgId];
  const own = await db.prepare(sql).bind(...binds).first<{ title: string }>();
  if (!own) return false;
  const result = await db.prepare(`INSERT INTO pm_property_links(property_id,organization_id,record_type,record_id,created_by)
      SELECT ?,?,?,?,? WHERE ${ACTIVE_PROPERTY} AND EXISTS(${sql})
      ON CONFLICT(property_id,record_type,record_id) DO NOTHING`)
    .bind(propertyId, s.orgId, type, recordId, s.userId, propertyId, s.orgId, s.userId, s.orgId, ...binds)
    .run();
  if (result.meta.changes !== 1) return false;
  await record(s, propertyId, "record_linked", own.title || null, type, db);
  return true;
}

export async function unlinkRecord(s: Scope, propertyId: string, type: RecordType, recordId: string, title: string | null, db: D1Binding = vpsAppDatabase()): Promise<boolean> {
  const result = await db.prepare(`DELETE FROM pm_property_links WHERE property_id=? AND organization_id=? AND record_type=? AND record_id=? AND ${ACTIVE_PROPERTY}`)
    .bind(propertyId, s.orgId, type, recordId, propertyId, s.orgId, s.userId, s.orgId)
    .run();
  if (result.meta.changes !== 1) return false;
  await record(s, propertyId, "record_unlinked", title, type, db);
  return true;
}
