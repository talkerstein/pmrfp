import "server-only";
import type { PostAgainSource } from "@/lib/pm-jobs/post-again";
import { customerAppAuthority, UUID, type D1Binding } from "./contracts";
import { vpsAppDatabase } from "./http-binding";

/**
 * One of the manager's own RFPs, read for "Post again". Read-only. Null when
 * the id isn't theirs. Sub-trade packages are left out: they have their own form.
 */
export async function readVpsOwnRfpForCopy(userId: string, rfpId: string, db: D1Binding = vpsAppDatabase()): Promise<PostAgainSource | null> {
  if (!UUID.test(userId) || !UUID.test(rfpId)) return null;
  const row = await db.prepare(`SELECT r.title,r.summary,r.scope,r.requirements,r.submission_instructions,r.city,r.province,
      r.budget_min,r.budget_max,r.contact_name,r.contact_email,r.contact_phone,r.contact_visibility,
      (SELECT slug FROM regions WHERE id=r.region_id) AS region_slug,
      (SELECT slug FROM property_types WHERE id=r.property_type_id) AS property_type_slug,
      (SELECT json_group_array(c.slug) FROM rfp_categories rc JOIN trade_categories c ON c.id=rc.category_id WHERE rc.rfp_id=r.id) AS categories
    FROM rfp_posts r WHERE r.id=? AND r.posted_by_user_id=? AND r.source_type<>'gc_package' AND ${customerAppAuthority}`)
    .bind(rfpId, userId).first<Omit<PostAgainSource, "categories"> & { categories: string }>();
  if (!row) return null;
  return { ...row, categories: JSON.parse(row.categories) as string[] };
}
