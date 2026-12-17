import { randomUUID } from "node:crypto";
import { customerAppAuthority, UUID, type D1Binding } from "./contracts";
import { activeRequestAdmin } from "./customer-requests";
import { vpsAppDatabase } from "./http-binding";

/**
 * Staff: publish a directory listing kept in the repository
 * (src/data/listing-seeds), from /admin/portfolio-imports. Replaces the
 * hand-run deploy/vps/listing-*.sql files: an admin taps once, the app writes
 * the rows through its own database connection.
 *
 * One batch: the actor must be an active admin at write time (guard inside the
 * batch), the company row is inserted only if no listing has that slug yet (an
 * existing listing, and anything its owner edited, is never overwritten), then
 * trades, regions and property types are added by slug, skipping any already
 * there or unknown. A second tap changes nothing. Written to audit_logs.
 */

export interface ListingSeed {
  slug: string;
  id: string;
  name: string;
  organizationType: "trade_company" | "supplier";
  website?: string | null;
  phone?: string | null;
  email?: string | null;
  logoUrl?: string | null;
  city?: string | null;
  province?: string | null;
  country: "Canada" | "United States";
  shortDescription?: string | null;
  fullDescription?: string | null;
  contactVisibility: "show_contact" | "request_intro";
  categories: string[];
  regions: string[];
  propertyTypes: string[];
  source: string;
}

export type ListingSeedResult =
  | { state: "created" | "already"; slug: string; categories: number; regions: number; propertyTypes: number }
  | { state: "invalid" | "not_admin" | "error" };

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const guard = (condition: string, label: string) => `SELECT CASE WHEN ${condition} THEN 1 ELSE json('${label}') END`;

export function validListingSeed(seed: ListingSeed): boolean {
  return SLUG.test(seed.slug) && UUID.test(seed.id) && seed.name.trim().length >= 2 &&
    ["trade_company", "supplier"].includes(seed.organizationType) &&
    ["Canada", "United States"].includes(seed.country) &&
    ["show_contact", "request_intro"].includes(seed.contactVisibility) &&
    seed.categories.length > 0 && seed.regions.length > 0 &&
    [...seed.categories, ...seed.regions, ...seed.propertyTypes].every((s) => SLUG.test(s));
}

/** Which of these slugs already have a listing row. */
export async function existingListingSlugs(slugs: string[], db: D1Binding = vpsAppDatabase()): Promise<Set<string>> {
  if (!slugs.length) return new Set();
  const rows = await db.prepare(`SELECT slug FROM organizations WHERE slug IN (${slugs.map(() => "?").join(",")})`)
    .bind(...slugs).all<{ slug: string }>();
  return new Set((rows.results ?? []).map((r) => r.slug));
}

/**
 * Publish a seed with no signed-in admin: the seed file itself, reviewed and
 * merged into the repository, is the approval. Called when a visitor opens a
 * seeded profile that has no row yet. Same insert-only rules: an existing
 * listing is never touched. Audit row has no actor.
 */
export async function publishListingSeedAsSystem(seed: ListingSeed, db: D1Binding = vpsAppDatabase()): Promise<ListingSeedResult> {
  return publishListingSeed(seed, null, db);
}

export async function publishListingSeed(seed: ListingSeed, actorUserId: string | null, db: D1Binding = vpsAppDatabase()): Promise<ListingSeedResult> {
  if (!validListingSeed(seed) || (actorUserId !== null && !UUID.test(actorUserId))) return { state: "invalid" };
  if (actorUserId !== null) {
    const admin = await db.prepare(`SELECT 1 AS ok FROM users_profile p WHERE p.id=? AND p.status='active'
        AND ${customerAppAuthority} AND ${activeRequestAdmin}`).bind(actorUserId, actorUserId).first<{ ok: number }>();
    if (!admin) return { state: "not_admin" };
  }
  const before = await existingListingSlugs([seed.slug], db);

  const clean = (v: string | null | undefined, max: number) => v?.trim().slice(0, max) || null;
  const marks = (list: string[]) => list.map(() => "?").join(",");
  const writes = [
    actorUserId === null ? db.prepare("SELECT 1") : db.prepare(guard(`EXISTS (SELECT 1 FROM users_profile p WHERE p.id=? AND p.status='active' AND ${customerAppAuthority} AND ${activeRequestAdmin})`, "listing_seed_not_admin"))
      .bind(actorUserId, actorUserId),
    db.prepare(`INSERT INTO organizations(id,name,slug,organization_type,website,phone,email,logo_url,city,province,country,
        short_description,full_description,emergency_service,verified,featured,is_demo,profile_status,public_contact_visibility,status)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,0,0,0,0,'approved',?,'active')
      ON CONFLICT(slug) DO NOTHING`).bind(seed.id, seed.name.trim().slice(0, 160), seed.slug, seed.organizationType,
      clean(seed.website, 300), clean(seed.phone, 40), clean(seed.email, 254), clean(seed.logoUrl, 300),
      clean(seed.city, 80), clean(seed.province, 80), seed.country,
      clean(seed.shortDescription, 400), clean(seed.fullDescription, 4000), seed.contactVisibility),
    db.prepare(`INSERT INTO organization_categories(id,organization_id,category_id)
      SELECT lower(hex(randomblob(16))),o.id,c.id FROM organizations o, trade_categories c
      WHERE o.slug=? AND c.slug IN (${marks(seed.categories)})
      ON CONFLICT(organization_id,category_id) DO NOTHING`).bind(seed.slug, ...seed.categories),
    db.prepare(`INSERT INTO organization_regions(id,organization_id,region_id)
      SELECT lower(hex(randomblob(16))),o.id,r.id FROM organizations o, regions r
      WHERE o.slug=? AND r.slug IN (${marks(seed.regions)})
      ON CONFLICT(organization_id,region_id) DO NOTHING`).bind(seed.slug, ...seed.regions),
  ];
  if (seed.propertyTypes.length) writes.push(db.prepare(`INSERT INTO organization_property_types(id,organization_id,property_type_id)
      SELECT lower(hex(randomblob(16))),o.id,p.id FROM organizations o, property_types p
      WHERE o.slug=? AND p.slug IN (${marks(seed.propertyTypes)})
      ON CONFLICT(organization_id,property_type_id) DO NOTHING`).bind(seed.slug, ...seed.propertyTypes));
  writes.push(db.prepare(`INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,metadata)
      SELECT ?,?,'organization.published_from_seed','organization',id,? FROM organizations WHERE slug=?`)
    .bind(randomUUID(), actorUserId, JSON.stringify({ slug: seed.slug, source: seed.source, existed: before.has(seed.slug) }), seed.slug));
  try {
    const results = await db.batch(writes);
    if (results.length !== writes.length || results.some((r) => !r.success)) return { state: "error" };
  } catch (e) {
    if (e instanceof Error && /malformed JSON|listing_seed_/i.test(e.message)) return { state: "not_admin" };
    throw e;
  }
  const counts = await db.prepare(`SELECT
      (SELECT count(*) FROM organization_categories x WHERE x.organization_id=o.id) AS categories,
      (SELECT count(*) FROM organization_regions x WHERE x.organization_id=o.id) AS regions,
      (SELECT count(*) FROM organization_property_types x WHERE x.organization_id=o.id) AS property_types
    FROM organizations o WHERE o.slug=?`).bind(seed.slug).first<{ categories: number; regions: number; property_types: number }>();
  return {
    state: before.has(seed.slug) ? "already" : "created", slug: seed.slug,
    categories: Number(counts?.categories ?? 0), regions: Number(counts?.regions ?? 0), propertyTypes: Number(counts?.property_types ?? 0),
  };
}
