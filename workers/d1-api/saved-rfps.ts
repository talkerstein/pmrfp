import { D1ApiError, type D1Binding, type D1Result, type SaveRfpInput, type SavedRfpItem } from "../../src/lib/d1/contracts";
import { planIsOnSql } from "../../src/lib/entitlement/plan-on";

// Matches the app's free-saving rule and the current paid/trial entitlement.
// Profile, organization and subscription decisions come from D1, never headers or JWT metadata.
const ELIGIBLE = `EXISTS (
  SELECT 1 FROM users_profile p WHERE p.id = ? AND p.status = 'active' AND (
    p.primary_role IN ('trade','supplier') OR EXISTS (
      SELECT 1 FROM organization_members m JOIN organizations o ON o.id=m.organization_id
      WHERE m.user_id=p.id AND o.status <> 'suspended' AND (
        (o.organization_type IN ('trade_company','supplier') AND EXISTS (
          SELECT 1 FROM subscriptions s WHERE s.organization_id=o.id
          AND ${planIsOnSql} AND s.tier IN ('pro','featured')
        )) OR (o.organization_type='trade_company' AND EXISTS (
          SELECT 1 FROM trade_trials t WHERE t.organization_id=o.id AND julianday(t.ends_at)>julianday(?)
        ))
      )
    )
  )
)`;

const accessReads = (db: D1Binding, userId: string, now: string) => [
  db.prepare("SELECT status FROM users_profile WHERE id=?").bind(userId),
  db.prepare(`SELECT ${ELIGIBLE} AS allowed`).bind(userId, now),
];

function assertSaveAccess([profiles, access]: D1Result[]): void {
  if (!profiles?.success || !access?.success) throw new D1ApiError(503, "authorization_unavailable");
  const profile = profiles.results[0];
  if (!profile) throw new D1ApiError(409, "profile_not_synced");
  if (profile.status !== "active") throw new D1ApiError(403, "account_inactive");
  if (!access.results[0]?.allowed) throw new D1ApiError(403, "trade_or_supplier_required");
}

export async function requireSaveAccess(db: D1Binding, userId: string, now: string): Promise<void> {
  assertSaveAccess(await db.batch(accessReads(db, userId, now)));
}

/**
 * Explicit public projection: no buyer email, scope, price or documents cross this boundary.
 * One trip: the access reads and the list go together, and the list checks access itself too.
 */
export async function listSavedRfps(db: D1Binding, userId: string, now: string, includeHistory = false): Promise<SavedRfpItem[]> {
  const reads = await db.batch([...accessReads(db, userId, now), db.prepare(`
    SELECT r.id AS rfpId,r.title,r.slug,s.created_at AS savedAt
      ${includeHistory ? ",r.status,r.deadline,r.source_type AS sourceType" : ""}
    FROM saved_rfps s JOIN rfp_posts r ON r.id=s.rfp_id
    WHERE s.user_id=? AND r.status IN (${includeHistory ? "'published','closed','awarded','expired','archived'" : "'published'"})
      AND ${ELIGIBLE}
    ORDER BY julianday(s.created_at) DESC,s.id DESC LIMIT 500
  `).bind(userId, userId, now)]);
  assertSaveAccess(reads);
  if (!reads[2]?.success) throw new D1ApiError(503, "saved_list_unavailable");
  return reads[2].results as unknown as SavedRfpItem[];
}

export async function listStagingSavedRfps(app: D1Binding, auth: D1Binding, userId: string, now: string) {
  await requireSaveAccess(app, userId, now);
  const overlay = await auth.prepare(
    "SELECT rfp_id,saved,changed_at FROM _staging_saved_rfps WHERE user_id=? LIMIT 1001",
  ).bind(userId).all();
  if (!overlay.success || overlay.results.length > 1000) throw new D1ApiError(503, "saved_list_unavailable");
  const { success, results } = await app.prepare(`
    WITH changes AS (
      SELECT json_extract(value,'$.rfp_id') AS rfp_id, json_extract(value,'$.saved') AS saved,
        json_extract(value,'$.changed_at') AS changed_at FROM json_each(?)
    ), bookmarks AS (
      SELECT s.rfp_id,s.created_at FROM saved_rfps s
      WHERE s.user_id=? AND NOT EXISTS (SELECT 1 FROM changes c WHERE c.rfp_id=s.rfp_id)
      UNION ALL SELECT rfp_id,changed_at FROM changes WHERE saved=1
    )
    SELECT r.id AS rfpId,r.title,r.slug,b.created_at AS savedAt
    FROM bookmarks b JOIN rfp_posts r ON r.id=b.rfp_id
    WHERE r.status='published' AND ${ELIGIBLE}
    ORDER BY julianday(b.created_at) DESC,r.id DESC LIMIT 500
  `).bind(JSON.stringify(overlay.results), userId, userId, now).all<SavedRfpItem>();
  if (!success) throw new D1ApiError(503, "saved_list_unavailable");
  return results;
}

export async function changeStagingSavedRfp(
  app: D1Binding, auth: D1Binding, userId: string, input: SaveRfpInput, now: string,
) {
  await requireSaveAccess(app, userId, now);
  const byId = input.rfpId !== undefined;
  const saved = input.action === "unsave" ? 0 : 1;
  const value = (byId ? input.rfpId : input.rfpSlug)!;
  const listing = await app.prepare(`SELECT id FROM rfp_posts WHERE ${byId ? "id=?" : "slug=?"} AND status='published'`)
    .bind(value).first<{ id: string }>();
  const id = listing?.id ?? (!saved && byId ? value : null);
  if (!id) throw new D1ApiError(404, "not_found");
  const result = await auth.prepare(`
    INSERT INTO _staging_saved_rfps(user_id,rfp_id,saved,changed_at)
    SELECT ?,?,?,? WHERE EXISTS (SELECT 1 FROM _staging_saved_rfps WHERE user_id=? AND rfp_id=?)
      OR (SELECT count(*) FROM _staging_saved_rfps WHERE user_id=?) < 1000
    ON CONFLICT(user_id,rfp_id) DO UPDATE SET saved=excluded.saved,changed_at=excluded.changed_at
  `).bind(userId, id, saved, now, userId, id, userId).run();
  if (!result.success || !result.meta.changes) throw new D1ApiError(409, "staging_saved_list_limit");
}

export async function changeSavedRfp(db: D1Binding, userId: string, input: SaveRfpInput, now: string): Promise<void> {
  await requireSaveAccess(db, userId, now);
  const byId = input.rfpId !== undefined;
  const selector = byId ? "r.id=?" : "r.slug=?";
  const value = (byId ? input.rfpId : input.rfpSlug)!;
  if (input.action === "unsave") {
    // An own bookmark can be removed even after its listing becomes private/archived.
    // Slug resolution remains public-only to avoid probing unpublished slugs.
    await db.prepare(`DELETE FROM saved_rfps WHERE user_id=? AND ${ELIGIBLE}
      AND rfp_id IN (SELECT r.id FROM rfp_posts r WHERE ${selector}${byId ? "" : " AND r.status='published'"})
    `).bind(userId, userId, now, value).run();
    return;
  }
  const rfp = await db.prepare(`SELECT r.id FROM rfp_posts r WHERE r.status='published' AND ${selector}`).bind(value).first<{ id: string }>();
  if (!rfp) throw new D1ApiError(404, "not_found");
  // Every candidate condition is checked again in the write statement; ON CONFLICT never overwrites another user's data.
  await db.prepare(`INSERT INTO saved_rfps(id,user_id,organization_id,rfp_id,created_at)
    SELECT ?,?,(SELECT CASE WHEN COUNT(*)=1 THEN MAX(organization_id) ELSE NULL END
      FROM organization_members WHERE user_id=?),r.id,?
    FROM rfp_posts r WHERE r.id=? AND r.status='published' AND ${ELIGIBLE}
    ON CONFLICT(user_id,rfp_id) DO NOTHING
  `).bind(crypto.randomUUID(), userId, userId, now, rfp.id, userId, now).run();
}
