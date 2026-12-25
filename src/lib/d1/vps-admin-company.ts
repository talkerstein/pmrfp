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
 * supplier, and still has no company and no pending request to join one. A
 * second tap, or the member finishing set-up first, changes nothing ("already").
 * The listing goes live as approved: an admin typed it, so the spam screen that
 * guards self-serve sign-ups is not run. Written to audit_logs.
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
  | { state: "created"; organizationId: string; slug: string }
  | { state: "already" | "invalid" | "error" };

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** A failed guard aborts the whole batch: json() of a bare word is a SQL error. */
const guard = (condition: string, label: string) => `SELECT CASE WHEN ${condition} THEN 1 ELSE json('${label}') END`;

const memberWithoutCompany = `EXISTS (SELECT 1 FROM users_profile WHERE id=? AND status='active'
    AND primary_role IN ('trade','supplier'))
  AND NOT EXISTS (SELECT 1 FROM organization_members WHERE user_id=?)
  AND NOT EXISTS (SELECT 1 FROM organization_join_requests WHERE user_id=? AND status='pending')`;

export async function createVpsCompanyForMember(input: AdminCompanyInput, db: D1Binding = vpsAppDatabase()): Promise<AdminCompanyResult> {
  const name = input.name.trim().slice(0, 160);
  const clean = (v: string | null | undefined, max: number) => v?.trim().slice(0, max) || null;
  if (!UUID.test(input.userId) || !UUID.test(input.actorUserId) || name.length < 2 ||
    !SLUG.test(input.category) || !SLUG.test(input.region)) return { state: "invalid" };

  // Read first so the common "nothing to do" cases answer plainly instead of as an aborted batch.
  const target = await db.prepare(`SELECT p.email, p.primary_role,
      (SELECT count(*) FROM organization_members m WHERE m.user_id=p.id) AS companies,
      (SELECT count(*) FROM organization_join_requests j WHERE j.user_id=p.id AND j.status='pending') AS joins,
      (SELECT count(*) FROM trade_categories WHERE active=1 AND slug=?) AS category_ok,
      (SELECT count(*) FROM regions WHERE active=1 AND status<>'hidden' AND slug=?) AS region_ok
    FROM users_profile p WHERE p.id=? AND p.status='active' AND ${customerAppAuthority} AND ${activeRequestAdmin}`)
    .bind(input.category, input.region, input.userId, input.actorUserId)
    .first<{ email: string; primary_role: string; companies: number; joins: number; category_ok: number; region_ok: number }>();
  if (!target) return { state: "error" };
  if (target.primary_role !== "trade" && target.primary_role !== "supplier") return { state: "invalid" };
  if (target.companies > 0 || target.joins > 0) return { state: "already" };
  if (!target.category_ok || !target.region_ok) return { state: "invalid" };

  const organizationId = randomUUID();
  const slug = `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "company"}-${organizationId.slice(0, 8)}`;
  const province = clean(input.province, 80);
  const now = "strftime('%Y-%m-%dT%H:%M:%fZ','now')";
  try {
    const writes = [
      db.prepare(guard(`${customerAppAuthority} AND ${activeRequestAdmin}`, "admin_company_not_admin")).bind(input.actorUserId),
      db.prepare(guard(memberWithoutCompany, "admin_company_member_changed")).bind(input.userId, input.userId, input.userId),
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
        JSON.stringify({ for_user: input.userId, name, category: input.category, region: input.region })),
    ];
    const results = await db.batch(writes);
    if (results.length !== writes.length || results.some(row => !row.success)) return { state: "error" };
  } catch (e) {
    // A guard that failed between the read and the batch: someone got there first.
    if (e instanceof Error && /malformed JSON|admin_company_/i.test(e.message)) return { state: "already" };
    throw e;
  }
  return { state: "created", organizationId, slug };
}
