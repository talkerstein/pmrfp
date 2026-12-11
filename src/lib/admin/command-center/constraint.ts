/**
 * "Biggest constraint": one sentence, picked by a fixed rule (no AI):
 *  1. Any red check, in the order the checks are shown.
 *  2. Else the funnel step with the lowest share of the step before, among
 *     steps at least THRESHOLDS.minPeopleToJudge people reached (Canada wins a tie).
 *  3. Else "Not enough traffic to tell yet: N visits in 28 days."
 * Pure.
 */
import { pct } from "@/lib/tracking/report";
import type { Check } from "./checks";
import { FUNNEL_STEPS, weakestStep, type FunnelRow } from "./funnel";
import { THRESHOLDS } from "./thresholds";

export interface MarketFunnel {
  market: "CA" | "US";
  rows: readonly FunnelRow[];
}

export interface Constraint {
  kind: "check" | "funnel" | "traffic";
  sentence: string;
  href: string | null;
}

const MARKET = { CA: "Canada", US: "the U.S." } as const;

const lowerFirst = (s: string) => (s ? s[0].toLowerCase() + s.slice(1) : s);

export function biggestConstraint(input: {
  checks: readonly Check[];
  funnels: readonly MarketFunnel[];
  /** Visits in the last 28 days by market; null when they could not be read. */
  visits: { CA: number; US: number } | null;
  minEntering?: number;
}): Constraint {
  const red = input.checks.find((c) => c.status === "red");
  if (red) return { kind: "check", sentence: `${red.title}: ${lowerFirst(red.why)}`, href: red.href ?? null };

  const min = input.minEntering ?? THRESHOLDS.minPeopleToJudge;
  const steps = input.funnels.flatMap((f) => f.rows.map((row) => ({ ...row, market: f.market })));
  const worst = weakestStep(steps, min);
  if (worst && worst.share !== null && worst.prevN !== null && worst.n !== null) {
    const href = FUNNEL_STEPS.find((s) => s.key === worst.key)?.href ?? null;
    return {
      kind: "funnel",
      sentence: `The weakest step in ${MARKET[worst.market]} is "${worst.prevLabel}" to "${worst.label}": ${worst.n} of ${worst.prevN} (${pct(worst.share)}) in the last 28 days.`,
      href,
    };
  }

  if (!input.visits) return { kind: "traffic", sentence: "Not enough data to tell yet: visits could not be read.", href: "/admin/analytics" };
  const { CA, US } = input.visits;
  return {
    kind: "traffic",
    sentence: `Not enough traffic to tell yet: ${CA} ${CA === 1 ? "visit" : "visits"} from Canada and ${US} from the U.S. in 28 days.`,
    href: "/admin/analytics",
  };
}
