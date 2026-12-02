/**
 * Feedback on an answer, and follows on a project. Both are scoped to the
 * user and their own organization: you can only rate your organization's
 * answers, and a follow only notifies the person who followed.
 */
import type { D1Binding } from "@/lib/d1/contracts";
import { writeBatches } from "../store";
import { newId } from "../util";

export const FEEDBACK_LABELS = [
  "useful", "too_generic", "incorrect", "outdated", "missing_evidence", "wrong_service_fit", "helped_decide", "qualified_opportunity",
] as const;
export type FeedbackLabel = (typeof FEEDBACK_LABELS)[number];

export type FeedbackResult = { ok: true } | { ok: false; reason: "invalid_label" | "not_found" };

export async function recordFeedback(
  db: D1Binding,
  input: { answerId: string; userId: string; organizationId: string; label: string; note?: string | null; now?: Date },
): Promise<FeedbackResult> {
  if (!FEEDBACK_LABELS.includes(input.label as FeedbackLabel)) return { ok: false, reason: "invalid_label" };
  const own = await db
    .prepare("SELECT id FROM intel_answers WHERE id=? AND organization_id=?")
    .bind(input.answerId, input.organizationId)
    .first<{ id: string }>();
  if (!own) return { ok: false, reason: "not_found" };
  const note = input.note?.replace(/\s+/g, " ").trim().slice(0, 1000) || null;
  await writeBatches(db, [
    db.prepare(`INSERT INTO intel_feedback (id, answer_id, organization_id, user_id, label, note, created_at) VALUES (?,?,?,?,?,?,?)
        ON CONFLICT(answer_id, user_id, label) DO UPDATE SET note=COALESCE(excluded.note, intel_feedback.note)`)
      .bind(newId(), input.answerId, input.organizationId, input.userId, input.label, note, (input.now ?? new Date()).toISOString()),
  ]);
  return { ok: true };
}

/* ------------------------------------------------------------ follows */

export async function followProject(db: D1Binding, input: { userId: string; organizationId: string | null; projectId: string; version: number; now?: Date }): Promise<void> {
  const at = (input.now ?? new Date()).toISOString();
  await writeBatches(db, [
    db.prepare(`INSERT INTO intel_follows (user_id, organization_id, project_id, created_at, last_seen_version, last_seen_at) VALUES (?,?,?,?,?,?)
        ON CONFLICT(user_id, project_id) DO NOTHING`)
      .bind(input.userId, input.organizationId, input.projectId, at, input.version, at),
  ]);
}

export async function unfollowProject(db: D1Binding, userId: string, projectId: string): Promise<void> {
  await writeBatches(db, [db.prepare("DELETE FROM intel_follows WHERE user_id=? AND project_id=?").bind(userId, projectId)]);
}

export async function followState(db: D1Binding, userId: string, projectId: string): Promise<{ following: boolean; lastSeenVersion: number | null }> {
  const row = await db.prepare("SELECT last_seen_version FROM intel_follows WHERE user_id=? AND project_id=?").bind(userId, projectId).first<{ last_seen_version: number }>();
  return { following: !!row, lastSeenVersion: row ? Number(row.last_seen_version) : null };
}

/** Called when a follower opens the project page: they have now seen this version. */
export async function markSeen(db: D1Binding, userId: string, projectId: string, version: number, now = new Date()): Promise<void> {
  await writeBatches(db, [
    db.prepare("UPDATE intel_follows SET last_seen_version=MAX(last_seen_version, ?), last_seen_at=? WHERE user_id=? AND project_id=? AND last_seen_version < ?")
      .bind(version, now.toISOString(), userId, projectId, version),
  ]);
}

export async function followedProjects(db: D1Binding, userId: string, limit = 50) {
  const { results } = await db
    .prepare(`SELECT p.slug, p.title, p.version, f.last_seen_version, p.last_material_change_at
      FROM intel_follows f JOIN intel_projects p ON p.id=f.project_id WHERE f.user_id=? ORDER BY p.last_material_change_at DESC LIMIT ?`)
    .bind(userId, Math.min(limit, 200))
    .all<{ slug: string; title: string; version: number; last_seen_version: number; last_material_change_at: string | null }>();
  return results.map((r) => ({ slug: r.slug, title: r.title, version: Number(r.version), unseen: Number(r.version) > Number(r.last_seen_version), changedAt: r.last_material_change_at }));
}
