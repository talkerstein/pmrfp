/**
 * Sign-up recovery queue (/admin/signup-recovery): pure rules, unit-tested.
 *
 * Takes the stalled sign-ups the lifecycle code already finds (accounts
 * that started onboarding and have no company yet) and turns them into a
 * work list: where each one stopped, how long ago, and what they have
 * already been sent. Read-only; nothing here sends or writes.
 */

import { STAGES, STAGE_LABEL, type Stage } from "./steps";

/** The fields of a stalled sign-up the queue needs (lib/lifecycle/server StalledRow has them all). */
export interface StalledInput {
  userId: string;
  email: string;
  name: string | null;
  role: string;
  company: string | null;
  /** Hours since the account was created. */
  ageHours: number;
  provider: string | null;
  stage: Stage;
  stageDetail: string | null;
  /** When they last did anything in onboarding (ISO). Null: nothing tracked after sign-up. */
  stoppedAt: string | null;
  rescueSent: string[];
  next: string;
}

export interface RecoveryRow {
  userId: string;
  email: string;
  name: string | null;
  company: string | null;
  role: string;
  provider: string | null;
  stage: Stage;
  /** "Opened the company form, never submitted", with the failing field when known. */
  stoppedAtStep: string;
  /** Hours since they last did anything (falls back to the account's age). */
  stoppedHours: number;
  /** True when stoppedHours comes from a tracked step, false when it is the account's age. */
  tracked: boolean;
  signedUpHours: number;
  rescueSent: string[];
  next: string;
  /** Their admin record. */
  adminHref: string;
}

/** "3h", "2d", "5w": how long ago, short enough for a table cell. */
export function agoLabel(hours: number): string {
  const h = Math.max(0, Math.round(hours));
  if (h < 1) return "under 1h";
  if (h < 48) return `${h}h`;
  const d = Math.round(h / 24);
  return d < 21 ? `${d}d` : `${Math.round(d / 7)}w`;
}

export function isStage(v: unknown): v is Stage {
  return typeof v === "string" && (STAGES as readonly string[]).includes(v);
}

/**
 * The queue: one row per stalled account, most recently stopped first (a
 * fresh stall is the easiest to win back). `stage` narrows it to one stage.
 */
export function recoveryQueue(rows: readonly StalledInput[], now: Date, stage?: Stage | null): RecoveryRow[] {
  const out = rows
    .filter((r) => !stage || r.stage === stage)
    .map((r): RecoveryRow => {
      const at = r.stoppedAt ? Date.parse(r.stoppedAt) : NaN;
      const tracked = Number.isFinite(at);
      // A step can't be later than now or earlier than the account itself.
      const sinceStep = tracked ? Math.round((now.getTime() - at) / 3_600_000) : r.ageHours;
      return {
        userId: r.userId,
        email: r.email,
        name: r.name,
        company: r.company,
        role: r.role,
        provider: r.provider,
        stage: r.stage,
        stoppedAtStep: `${STAGE_LABEL[r.stage]}${r.stageDetail ? ` (${r.stageDetail})` : ""}`,
        stoppedHours: Math.min(Math.max(0, sinceStep), Math.max(0, r.ageHours)),
        tracked,
        signedUpHours: r.ageHours,
        rescueSent: r.rescueSent,
        next: r.next,
        adminHref: `/admin/users/${r.userId}`,
      };
    });
  return out.sort((a, b) => a.stoppedHours - b.stoppedHours || a.signedUpHours - b.signedUpHours || a.email.localeCompare(b.email));
}
