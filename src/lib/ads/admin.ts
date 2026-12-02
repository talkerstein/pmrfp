/** PMRFP admin operations for supplier ads. Callers must have passed requireAdsAdmin(). */
import type { D1Binding } from "@/lib/d1/contracts";
import { checkCreative, type CreativeInput } from "./advertiser";
import { isPlacementId, PLACEMENTS } from "./placements";
import { AdsError, all, audit, commit, first, insert, invalidateDelivery, newId, nowIso, W } from "./store";

export const REVIEW_REASONS = [
  "misleading_claim",
  "looks_like_bid",
  "destination_problem",
  "wrong_trade_or_region",
  "missing_french",
  "not_a_supplier",
  "other",
] as const;

export async function reviewQueue(db: D1Binding) {
  return all(db, `SELECT c.id, c.name, c.inventory_key, c.config_status, c.updated_at, a.display_name, v.id AS creative_id, v.version, v.headline
    FROM ad_campaigns c JOIN ad_advertisers a ON a.id = c.advertiser_id
    JOIN ad_creative_versions v ON v.campaign_id = c.id AND v.review_status = 'pending_review'
    ORDER BY c.updated_at`);
}

export async function reviewCreative(db: D1Binding, adminId: string, campaignId: string, creativeId: string, decision: "approved" | "changes_requested", reasons: string[], note: string | null) {
  const row = await first<Record<string, string>>(db, `SELECT c.id, c.region_code, c.trade, c.inventory_key, c.targeting, a.display_name, a.approved_domain,
      v.headline, v.body, v.cta_type, v.cta_label, v.destination_url, v.language, v.branch_id, v.review_status
    FROM ad_campaigns c JOIN ad_advertisers a ON a.id = c.advertiser_id JOIN ad_creative_versions v ON v.id = ? AND v.campaign_id = c.id WHERE c.id = ?`, creativeId, campaignId);
  if (!row) throw new AdsError("not_found");
  if (row.review_status !== "pending_review") throw new AdsError("not_pending", "This version is not waiting for review.");
  const creative: CreativeInput = { headline: row.headline, body: row.body, ctaType: row.cta_type as CreativeInput["ctaType"], ctaLabel: row.cta_label, destinationUrl: row.destination_url, language: row.language as "en", branchId: row.branch_id };
  if (decision === "approved") {
    const problems = checkCreative(creative, row.display_name, row.approved_domain, row.region_code);
    if (problems.length) throw new AdsError("creative_invalid", `Cannot approve: ${problems.map((p) => p.message).join(" ")}`);
  } else if (!reasons.length) throw new AdsError("bad_input", "Pick at least one reason.");
  const at = nowIso();
  const statements = [
    insert(db, "ad_reviews", { id: newId(), campaign_id: campaignId, creative_version_id: creativeId, reviewer_id: adminId, decision, reasons: JSON.stringify(reasons.filter((r) => (REVIEW_REASONS as readonly string[]).includes(r))), note: note?.slice(0, 2000) ?? null, targeting_snapshot: row.targeting || "{}", created_at: at }),
    audit(db, { actorType: "admin", actorId: adminId, action: `review_${decision}`, subjectType: "campaign", subjectId: campaignId, reason: note, details: { creativeId, reasons } }),
  ];
  if (decision === "approved") {
    statements.push(
      db.prepare(`UPDATE ad_creative_versions SET review_status = 'superseded' WHERE campaign_id = ? AND review_status = 'approved' AND ${W}`).bind(campaignId),
      db.prepare(`UPDATE ad_creative_versions SET review_status = 'approved' WHERE id = ? AND ${W}`).bind(creativeId),
      db.prepare(`UPDATE ad_campaigns SET config_status = 'approved', approved_creative_version_id = ?, updated_at = ? WHERE id = ? AND ${W}`).bind(creativeId, at, campaignId),
    );
  } else {
    statements.push(
      db.prepare(`UPDATE ad_creative_versions SET review_status = 'changes_requested' WHERE id = ? AND ${W}`).bind(creativeId),
      db.prepare(`UPDATE ad_campaigns SET config_status = 'changes_requested', updated_at = ? WHERE id = ? AND ${W}`).bind(at, campaignId),
    );
  }
  await commit(db, statements);
  invalidateDelivery();
}

export async function setPlacementFlag(db: D1Binding, adminId: string, placementId: string, enabled: boolean, reason: string | null) {
  if (!isPlacementId(placementId)) throw new AdsError("bad_input");
  if (enabled && !PLACEMENTS[placementId].launchable) throw new AdsError("not_launchable", "This placement is disabled until validated.");
  const at = nowIso();
  await commit(db, [
    db.prepare(`INSERT INTO ad_placement_flags (placement_id, enabled, reason, updated_by, updated_at) SELECT ?, ?, ?, ?, ? WHERE ${W}
      ON CONFLICT(placement_id) DO UPDATE SET enabled = excluded.enabled, reason = excluded.reason, updated_by = excluded.updated_by, updated_at = excluded.updated_at`).bind(placementId, enabled ? 1 : 0, reason?.slice(0, 500) ?? null, adminId, at),
    audit(db, { actorType: "admin", actorId: adminId, action: enabled ? "placement_enabled" : "placement_disabled", subjectType: "placement", subjectId: placementId, reason }),
  ]);
  invalidateDelivery();
}

/** Stops one campaign at once (keeps its slot and billing; the reason is required and audited). */
export async function setEmergencyDisabled(db: D1Binding, adminId: string, campaignId: string, disabled: boolean, reason: string) {
  if (!reason.trim()) throw new AdsError("bad_input", "A reason is required.");
  await commit(db, [
    db.prepare(`UPDATE ad_campaigns SET emergency_disabled = ?, updated_at = ? WHERE id = ? AND ${W}`).bind(disabled ? 1 : 0, nowIso(), campaignId),
    audit(db, { actorType: "admin", actorId: adminId, action: disabled ? "emergency_disabled" : "emergency_cleared", subjectType: "campaign", subjectId: campaignId, reason }),
  ]);
  invalidateDelivery();
}

export async function reservationsOverview(db: D1Binding) {
  return all(db, `SELECT r.inventory_key, r.status, r.hold_expires_at, r.paid_through, r.release_at, r.release_reason, a.display_name, c.name AS campaign_name, c.id AS campaign_id, c.delivery_paused, c.emergency_disabled
    FROM ad_reservations r JOIN ad_advertisers a ON a.id = r.advertiser_id JOIN ad_campaigns c ON c.id = r.campaign_id
    WHERE r.status IN ('held','reserved','release_scheduled') ORDER BY r.inventory_key`);
}

export async function campaignsOverview(db: D1Binding) {
  return all(db, `SELECT c.id, c.name, c.inventory_key, c.config_status, c.delivery_paused, c.emergency_disabled, c.approved_creative_version_id, a.display_name FROM ad_campaigns c JOIN ad_advertisers a ON a.id = c.advertiser_id ORDER BY c.created_at DESC LIMIT 200`);
}

export async function deliveryHealth(db: D1Binding, sinceDay: string) {
  return all<{ placement: string; outcome: string; reason: string; n: number }>(db, "SELECT placement, outcome, reason, SUM(n) AS n FROM ad_delivery_health WHERE day >= ? GROUP BY placement, outcome, reason ORDER BY placement, outcome, n DESC", sinceDay);
}

export async function billingExceptions(db: D1Binding) {
  return all(db, `SELECT b.id, b.campaign_id, b.status, b.exception, b.amount_minor, b.currency, b.environment, b.checkout_ref, b.updated_at, a.display_name
    FROM ad_billing_periods b JOIN ad_advertisers a ON a.id = b.advertiser_id WHERE b.exception IS NOT NULL OR b.status IN ('past_due','disputed') ORDER BY b.updated_at DESC LIMIT 100`);
}

export async function openCheckouts(db: D1Binding) {
  return all(db, "SELECT id, campaign_id, checkout_ref, provider, environment, created_at FROM ad_billing_periods WHERE status = 'awaiting_payment' AND checkout_ref IS NOT NULL ORDER BY created_at DESC LIMIT 50");
}

export async function auditTail(db: D1Binding, limit = 50) {
  return all(db, "SELECT created_at, actor_type, actor_id, action, subject_type, subject_id, reason FROM ad_audit_log ORDER BY created_at DESC LIMIT ?", limit);
}

export async function outboxProblems(db: D1Binding) {
  return all(db, "SELECT id, ref_id, status, attempts, last_error, next_attempt_at FROM ad_outbox WHERE status IN ('failed','dead') ORDER BY next_attempt_at LIMIT 50");
}
