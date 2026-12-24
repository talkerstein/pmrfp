/**
 * The command center's sign-up funnel: counts per step, the share of the step
 * before, and the biggest drop. Pure.
 *
 * A step with no data source is "not recorded yet" (n = null), never 0, and
 * the next step is compared with the last step that has a number.
 */
import { THRESHOLDS } from "./thresholds";

/** The steps, in order, and the admin page that helps with each one. */
export const FUNNEL_STEPS = [
  { key: "visits", label: "Visits", href: "/admin/analytics" },
  { key: "signups", label: "Signed up", href: "/admin/analytics" },
  { key: "setup", label: "Finished company set-up", href: "/admin/signup-recovery" },
  { key: "saved", label: "Saved a tender", href: "/admin/lifecycle" },
  { key: "pricing", label: "Viewed pricing", href: "/admin/analytics" },
  { key: "checkout", label: "Started checkout", href: "/admin/analytics" },
  { key: "paid", label: "Paid", href: "/admin/subscriptions" },
] as const;

export type FunnelKey = (typeof FUNNEL_STEPS)[number]["key"];

export interface FunnelStepInput {
  key: string;
  label: string;
  /** null = not recorded yet. */
  n: number | null;
}

export interface FunnelRow extends FunnelStepInput {
  /** The step this one is compared with (the last step before it that has a number). */
  prevKey: string | null;
  prevLabel: string | null;
  prevN: number | null;
  /** n / prevN; null when either is missing or prevN is 0. */
  share: number | null;
  biggestDrop: boolean;
}

/**
 * Shares between steps, and the biggest drop: the lowest share among steps at
 * least `minEntering` people reached the step before (ties go to the earlier
 * step). No step qualifies = no biggest drop.
 */
export function buildFunnel(steps: readonly FunnelStepInput[], minEntering: number = THRESHOLDS.minPeopleToJudge): FunnelRow[] {
  let prev: FunnelStepInput | null = null;
  const rows: FunnelRow[] = steps.map((step) => {
    const n = step.n === null ? null : Math.max(0, Math.round(step.n));
    const prevN = prev?.n ?? null;
    const row: FunnelRow = {
      key: step.key, label: step.label, n,
      prevKey: prev?.key ?? null, prevLabel: prev?.label ?? null, prevN,
      share: n !== null && prevN !== null && prevN > 0 ? n / prevN : null,
      biggestDrop: false,
    };
    if (n !== null) prev = { ...step, n };
    return row;
  });
  const worst = weakestStep(rows, minEntering);
  return worst ? rows.map((r) => (r.key === worst.key ? { ...r, biggestDrop: true } : r)) : rows;
}

/** The step with the lowest share among those at least `minEntering` people reached. */
export function weakestStep<T extends Pick<FunnelRow, "share" | "prevN">>(rows: readonly T[], minEntering: number = THRESHOLDS.minPeopleToJudge): T | null {
  let worst: T | null = null;
  for (const row of rows) {
    if (row.share === null || row.prevN === null || row.prevN < minEntering) continue;
    if (!worst || row.share < (worst.share as number)) worst = row;
  }
  return worst;
}
