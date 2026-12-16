/**
 * Homeowner quote check: the words the homeowner reads. Pure, so the
 * statement rules (the quoted gap and the "with your figures" gap stay
 * apart; no winner while the work differs) are unit-tested with the math.
 */

import { BASIS, money } from "@/lib/condo-board/report-text";
import { itemLabel, type HomeComparison, type ItemState, type NotComparable } from "./quote-math";

export const STATE_WORD: Record<ItemState, string> = {
  included: "Included",
  allowance: "Allowance",
  owner: "You supply",
  excluded: "Excluded",
  unclear: "Unclear",
};

export const REASON_TEXT: Record<NotComparable, string> = {
  fewer_than_two: "Enter a valid price for at least two quotes.",
  tax_unknown: "At least one quote doesn't say whether HST is included. Until the contractor confirms, the prices can't be compared.",
  tax_differs: "Some prices include HST and some don't. Compare them once they are on the same basis.",
};

function gapLine(diffs: { id: string; aboveLowest: number }[], names: Record<string, string>, lowName: string): string {
  if (diffs.length === 1) {
    const d = diffs[0];
    return d.aboveLowest === 0 ? `${names[d.id]} and ${lowName} come to the same amount` : `${names[d.id]} is ${money(d.aboveLowest)} more than ${lowName}`;
  }
  return `the quotes are up to ${money(Math.max(...diffs.map((d) => d.aboveLowest)))} apart`;
}

/** The name of the quote every difference is measured from. */
function lowName(ids: string[], diffs: { id: string }[], names: Record<string, string>): string {
  const low = ids.find((id) => !diffs.some((d) => d.id === id));
  return low ? names[low] : "";
}

/**
 * What the numbers mean, in up to two sentences. The quoted gap is always
 * stated as quoted; a "with your figures" gap is a separate, conditional line.
 */
export function homeStatement(c: HomeComparison, names: Record<string, string>): string {
  if (!c.comparable) return `No price difference shown yet. ${c.notComparableReasons.map((x) => REASON_TEXT[x]).join(" ")}`;
  const basis = c.basis ? BASIS[c.basis] : "";
  const stated = gapLine(c.statedDifferences, names, lowName(c.usableIds, c.statedDifferences, names));

  if (c.likeForLike) {
    if (!c.lowestId) return `The quotes say the same about every item, and as quoted ${stated} (${basis}).`;
    return `The quotes say the same about every item. As quoted, ${stated} (${basis}). The lowest price is not automatically the right choice: check the schedule, the warranty and the answers to your questions.`;
  }

  const items = c.itemDiffs.map((d) => itemLabel(c.job, d.key)).join(", ");
  if (!c.scenario) {
    const missing = c.open.reduce((n, o) => n + o.keys.length, 0);
    return `As quoted, ${stated} (${basis}). But the quotes don't cover the same work (${items}), so this is not a like-for-like price. ${missing} ${missing === 1 ? "answer is" : "answers are"} still missing; the questions below ask for them. No quote is ranked.`;
  }
  const scen = gapLine(c.scenario.differences, names, lowName(c.usableIds, c.scenario.differences, names));
  const totals = c.scenario.totals.map((t) => `${names[t.id]} ${money(t.total)}`).join(", ");
  return `As quoted, ${stated} (${basis}). With the figures you entered for what each quote leaves out (${items}), the totals are ${totals}: ${scen}. That gap depends on your figures. The original quotes are unchanged.`;
}
