/**
 * PROPERTY INTEL: the City of Toronto's native permit status -> a small set
 * of stages we can sort and count by. Pure.
 *
 * The native string is ALWAYS kept and shown; the stage is only for
 * grouping. The mapping was built from 10,000 live rows sampled on
 * 2026-11-29 (docs/intelligence/SOURCE_PROOFS/2026-11-29-toronto.md):
 * CKAN's `distinct=true` under-reports values on these resources (3
 * statuses for cleared permits, against 9 in a sample), so a status we have
 * never seen maps to "unknown", never to a guess.
 *
 * What a stage does NOT mean:
 *   - "closed" is the City's word. It is not proof that final inspections
 *     passed; the dataset has no inspection results.
 *   - "dormant" is the City's "Closed - Dormant". We say what it says and
 *     prompt a question; we do not claim the work was unfinished.
 */

export const STAGES = [
  "application",
  "under_review",
  "on_hold",
  "approved",
  "issued",
  "inspection",
  "pending_cancellation",
  "closed",
  "dormant",
  "cancelled",
  "refused",
  "superseded",
  "unknown",
] as const;
export type Stage = (typeof STAGES)[number];

const MAP: Record<string, Stage> = {
  "application received": "application",
  "application acceptable": "application",
  "response received": "application",
  "not started": "application",
  "not started - express": "application",
  "under review": "under_review",
  "examiner's notice sent": "under_review",
  "deficiency notice issued": "under_review",
  "tenant notice period": "under_review",
  "application on hold": "on_hold",
  "ready for issuance": "approved",
  "issuance pending": "approved",
  "forwarded for issuance": "approved",
  approved: "approved",
  "permit issued": "issued",
  "revision issued": "issued",
  "work not started": "issued",
  inspection: "inspection",
  "pending cancellation": "pending_cancellation",
  "revocation pending": "pending_cancellation",
  closed: "closed",
  "closed - dormant": "dormant",
  cancelled: "cancelled",
  abandoned: "cancelled",
  "application withdrawn": "cancelled",
  refused: "refused",
  "refusal notice": "refused",
  superseded: "superseded",
};

export function stageOf(native: unknown): Stage {
  const k = String(native ?? "").replace(/\s+/g, " ").trim().toLowerCase();
  return MAP[k] ?? "unknown";
}

/** Still in play at the City: neither closed, dormant, cancelled, refused nor superseded. Unknown counts as open (shown, never hidden). */
export function isOpenStage(s: Stage): boolean {
  return !["closed", "dormant", "cancelled", "refused", "superseded"].includes(s);
}

/** Every native status this table knows (the source check flags any new one). */
export const KNOWN_NATIVE_STATUSES = Object.keys(MAP);
