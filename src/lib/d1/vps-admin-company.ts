import { randomUUID } from "node:crypto";
import { isUsState } from "@/lib/geo";
import { customerAppAuthority, UUID, type D1Binding } from "./contracts";
import { activeRequestAdmin } from "./customer-requests";
import { vpsAppDatabase } from "./http-binding";

/**
 * Staff: create the company for a trade or supplier account that has none
 * (set-up never finished, or finished without a company), from /admin/users/[id].
 * The same rows the member's own set-up writes (workers/d1-api/customer-onboarding):
 * the company, the member as its owner, one trade, one region, set-up finished.
 *
 * One batch, so all of it lands or none of it. The guards run inside the batch:
 * the actor is an active admin right now, the member is an active trade or
 * supplier, and still has no live company and no pending request to join one.
 * A second tap, or the member finishing set-up first, changes nothing.
 * The listing goes live as approved: an admin typed it, so the spam screen that
 * guards self-serve sign-ups is not run. Written to audit_logs.
 *
 * A membership in a company that was merged away or removed is not a company:
 * the session (customer-session, merged_into IS NULL) and the admin page
 * (registration/record, status<>'deleted') already ignore it. Such a leftover
 * row still blocks the member's own set-up (it sees "a membership" and skips
 * the company step), so this clears it in the same batch and says so in the
 * audit log. The removed company itself is left as it is.
 */

export interface AdminCompanyInput {
  userId: string;
  actorUserId: string;
  name: string;
  website?: string | null;
  phone?: string | null;
  email?: string | null;
  city?: string | null;
  province?: string | null;
  category: string;
  region: string;
}

export type AdminCompanyResult =
  | { state: "created"; organizationId: string; slug: string; detached: number }
  // has_company: a live company already; pending_join: asked to join one;
  // already: the account changed between the read and the save.
  | { state: "has_company" | "pending_join" | "already" | "invalid" | "error" };

/** What stands between a member and a company of their own, for the admin page. */
export interface CompanyBlockers {
  /** Companies the account is still attached to that were merged away or removed. */
  dead: { name: string; mergedInto: { name: string; slug: string; listed: boolean } | null }[];
  /** An open request to join a company, decided on /admin/duplicates. */
  pendingJoin: { name: string | null; slug: string | null; createdAt: string } | null;
}

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** A company the rest of the app no longer counts: merged into another, or removed. */
const deadCompany = "(o.status='deleted' OR o.merged_into IS NOT NULL)";

/** A failed guard aborts the whole batch: json() of a bare word is a SQL error. */
const guard = (condition: string, label: string) => `SELECT CASE WHEN ${condition} THEN 1 ELSE json('${label}') END`;

const memberWithoutCompany = `EXISTS (SELECT 1 FROM users_profile WHERE id=? AND status='active'
    AND primary_role IN ('trade','supplier'))
  AND NOT EXISTS (SELECT 1 FROM organization_members m JOIN organizations o ON o.id=m.organization_id
    WHERE m.user_id=? AND NOT ${deadCompany})
  AND NOT EXISTS (SELECT 1 FROM organization_join_requests WHERE user_id=? AND status='pending')`;

export async function readVpsCompanyBlockers(userId: string, actorUserId: string,
  db: D1Binding = vpsAppDatabase()): Promise<CompanyBlockers> {
  if (!UUID.test(userId) || !UUID.test(actorUserId)) return { dead: [], pendingJoin: null };
  const scope = `${customerAppAuthority} AND ${activeRequestAdmin}`;
  const [dead, joins] = await db.batch<Record<string, unknown>>([
    db.prepare(`SELECT o.name, k.name AS kept_name, k.slug AS kept_slug,
        (k.status='active' AND k.profile_status='approved' AND k.merged_into IS NULL AND k.is_demo=0) AS kept_listed
      FROM organization_members m JOIN organizations o ON o.id=m.organization_id
      LEFT JOIN organizations k ON k.id=o.merged_into
      WHERE m.user_id=? AND ${deadCompany} AND ${scope} ORDER BY m.created_at,o.id LIMIT 10`).bind(userId, actorUserId),
    db.prepare(`SELECT o.name, o.slug, j.created_at FROM organization_join_requests j
      LEFT JOIN organizations o ON o.id=j.organization_id
      WHERE j.user_id=? AND j.status='pending' AND ${scope} ORDER BY j.created_at DESC,j.id LIMIT 1`).bind(userId, actorUserId),
  ]);
  if (!dead?.success || !joins?.success) throw new Error("Company blockers unavailable");
  const join = joins.results[0];
  return {
    dead: dead.results.map((row) => ({
      name: String(row.name),
      mergedInto: typeof row.kept_slug === "string"
        ? { name: String(row.kept_name), slug: row.kept_slug, listed: row.kept_listed === 1 } : null,
    })),
    pendingJoin: join ? {
      name: typeof join.name === "string" ? join.name : null,
      slug: typeof join.slug === "string" ? join.slug : null,
      createdAt: String(join.created_at),
    } : null,
  };
}

export async function createVpsCompanyForMember(input: AdminCompanyInput, db: D1Binding = vpsAppDatabase()): Promise<AdminCompanyResult> {
  const name = input.name.trim().slice(0, 160);
  const clean = (v: string | null | undefined, max: number) => v?.trim().slice(0, max) || null;
  if (!UUID.test(input.userId) || !UUID.test(input.actorUserId) || name.length < 2 ||
    !SLUG.test(input.category) || !SLUG.test(input.region)) return { state: "invalid" };

  // Read first so the common "nothing to do" cases answer plainly instead of as an aborted batch.
  const target = await db.prepare(`SELECT p.email, p.primary_role,
      (SELECT count(*) FROM organization_members m JOIN organizations o ON o.id=m.organization_id
        WHERE m.user_id=p.id AND NOT ${deadCompany}) AS companies,
      (SELECT json_group_array(m.organization_id) FROM organization_members m JOIN organizations o ON o.id=m.organization_id
        WHERE m.user_id=p.id AND ${deadCompany}) AS dead_ids,
      (SELECT count(*) FROM organization_join_requests j WHERE j.user_id=p.id AND j.status='pending') AS joins,
      (SELECT count(*) FROM trade_categories WHERE active=1 AND slug=?) AS category_ok,
      (SELECT count(*) FROM regions WHERE active=1 AND status<>'hidden' AND slug=?) AS region_ok
    FROM users_profile p WHERE p.id=? AND p.status='active' AND ${customerAppAuthority} AND ${activeRequestAdmin}`)
    .bind(input.category, input.region, input.userId, input.actorUserId)
    .first<{ email: string; primary_role: string; companies: number; dead_ids: string; joins: number; category_ok: number; region_ok: number }>();
  if (!target) return { state: "error" };
  if (target.primary_role !== "trade" && target.primary_role !== "supplier") return { state: "invalid" };
  if (target.companies > 0) return { state: "has_company" };
  if (target.joins > 0) return { state: "pending_join" };
  if (!target.category_ok || !target.region_ok) return { state: "invalid" };
  const parsed: unknown = JSON.parse(target.dead_ids || "[]");
  const detached = Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : [];

  const organizationId = randomUUID();
  const slug = `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "company"}-${organizationId.slice(0, 8)}`;
  const province = clean(input.province, 80);
  const now = "strftime('%Y-%m-%dT%H:%M:%fZ','now')";
  try {
    const writes = [
      db.prepare(guard(`${customerAppAuthority} AND ${activeRequestAdmin}`, "admin_company_not_admin")).bind(input.actorUserId),
      db.prepare(guard(memberWithoutCompany, "admin_company_member_changed")).bind(input.userId, input.userId, input.userId),
      // Leftover rows in merged-away or removed companies: nothing else reads them as a company.
      db.prepare(`DELETE FROM organization_members WHERE user_id=? AND organization_id IN
        (SELECT o.id FROM organizations o WHERE ${deadCompany})`).bind(input.userId),
      db.prepare(`INSERT INTO organizations(id,name,slug,organization_type,website,phone,email,city,province,
        country,public_contact_visibility,profile_status,risk_flagged)
        VALUES(?,?,?,?,?,?,?,?,?,?,'request_intro','approved',0)`).bind(organizationId, name, slug,
        target.primary_role === "supplier" ? "supplier" : "trade_company", clean(input.website, 300), clean(input.phone, 40),
        clean(input.email, 254) ?? target.email, clean(input.city, 80), province,
        isUsState(province ?? "") ? "United States" : "Canada"),
      db.prepare("INSERT INTO organization_members(id,organization_id,user_id,role) VALUES(?,?,?,'owner')")
        .bind(randomUUID(), organizationId, input.userId),
      db.prepare(`INSERT INTO organization_categories(id,organization_id,category_id)
        SELECT lower(hex(randomblob(16))),?,id FROM trade_categories WHERE slug=?`).bind(organizationId, input.category),
      db.prepare(`INSERT INTO organization_regions(id,organization_id,region_id)
        SELECT lower(hex(randomblob(16))),?,id FROM regions WHERE slug=?`).bind(organizationId, input.region),
      db.prepare(`UPDATE users_profile SET onboarding_completed=1,updated_at=${now} WHERE id=?`).bind(input.userId),
      db.prepare(`INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,metadata)
        VALUES(?,?,'organization.created_by_staff','organization',?,?)`).bind(randomUUID(), input.actorUserId, organizationId,
        JSON.stringify({ for_user: input.userId, name, category: input.category, region: input.region,
          ...(detached.length ? { detached_from: detached } : {}) })),
    ];
    const results = await db.batch(writes);
    if (results.length !== writes.length || results.some(row => !row.success)) return { state: "error" };
  } catch (e) {
    // A guard that failed between the read and the batch: someone got there first.
    if (e instanceof Error && /malformed JSON|admin_company_/i.test(e.message)) return { state: "already" };
    throw e;
  }
  return { state: "created", organizationId, slug, detached: detached.length };
}
