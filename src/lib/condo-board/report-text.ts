/**
 * Condo board pilot: the words the board sees and prints. Pure, so the
 * statement rules (no winner, no percentage when the scope differs) are
 * unit-tested with the quote math.
 */

import { BOARD_SCOPE, scopeLabel, type Coverage, type NotComparable, type QuoteComparison, type QuoteReading, type ScopeKey, type TaxBasis } from "./quote-math";

export function money(n: number): string {
  const cents = n % 1 !== 0;
  return n.toLocaleString("en-CA", { style: "currency", currency: "CAD", minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: cents ? 2 : 0 });
}

export const BASIS: Record<TaxBasis, string> = { before_tax: "before HST", includes_tax: "including HST", unknown: "tax not stated" };
export const COVERAGE_WORD: Record<Coverage, string> = { included: "Included", excluded: "Excluded", extra: "Extra charge", unclear: "Unclear" };

export const REASON_TEXT: Record<NotComparable, string> = {
  fewer_than_two: "Enter a valid price for at least two quotes.",
  period_missing: "Say whether each price is per month or per year.",
  tax_unknown: "At least one quote doesn't say whether HST is included. Until the vendor confirms, the prices can't be compared.",
  tax_differs: "Some prices include HST and some don't. Compare them once they are on the same basis.",
};

/**
 * One sentence on what the numbers mean. A cash difference only between
 * comparable quotes; when their scope differs it is "unresolved": no
 * lowest, no ranking, no percentage.
 */
export function comparisonStatement(c: QuoteComparison, names: Record<string, string>): string {
  if (!c.comparable) return `No cash difference shown yet. ${c.notComparableReasons.map((x) => REASON_TEXT[x]).join(" ")}`;
  const basis = c.basis ? BASIS[c.basis] : "";
  if (c.coverageDiffers) {
    const gaps = c.coverageDiffs.map((d) => scopeLabel(d.key)).join(", ");
    const diffs = c.differences.filter((d) => d.aboveLowest > 0);
    const amount =
      diffs.length === 1
        ? `an unresolved difference of ${money(diffs[0].aboveLowest)} a year (${basis})`
        : diffs.length
          ? `unresolved differences of up to ${money(Math.max(...diffs.map((d) => d.aboveLowest)))} a year (${basis})`
          : "the same annual price";
      return `The quotes show ${amount}, but they don't cover the same scope (${gaps}). This is not a like-for-like price. Ask the vendors to clarify before comparing. No quote is ranked.`;
  }
  const diffs = c.differences.map((d) => (d.aboveLowest === 0 ? `${names[d.id]} costs the same` : `${names[d.id]} costs ${money(d.aboveLowest)} more a year`)).join("; ");
  if (!c.lowestId) return `Same scope and tax basis (${basis}), and two or more quotes share the lowest annual cost. ${diffs}.`;
  return `Same scope and tax basis (${basis}). ${names[c.lowestId]} has the lowest annual cost; ${diffs}. The cheapest quote is not automatically the board's choice.`;
}

/**
 * The same note for every vendor: what to confirm in writing. Never another
 * vendor's name or price.
 */
export function clarifyText(c: QuoteComparison): string {
  const keys = new Set<ScopeKey>(c.coverageDiffs.map((d) => d.key));
  for (const r of c.quotes) for (const k of r.gaps) if (r.coverage[k] === "unclear") keys.add(k);
  const lines = BOARD_SCOPE.filter((s) => keys.has(s.key)).map((s) => `- ${s.label}: is it included in your price? If not, what does it cost?`);
  if (c.notComparableReasons.includes("tax_unknown") || c.notComparableReasons.includes("tax_differs")) lines.push("- Does your price include HST, or is HST added on top?");
  if (c.notComparableReasons.includes("period_missing")) lines.push("- Is your price per month or per year?");
  lines.push("- Is the price fixed for the whole term? If not, how can it change?");
  return ["Hello,", "", "Our board is comparing quotes for common-area cleaning. Before we decide, please confirm in writing:", "", ...lines, "", "Thank you."].join("\n");
}

/** One quote's check as plain text, for the board member to paste into an email to their manager. */
export function checkSummary(r: QuoteReading, questions: string[], scope: string): string {
  const cost =
    r.annual != null
      ? `Recurring cost: ${money(r.annual)} a year, ${BASIS[r.taxBasis]}`
      : r.price != null
        ? `Price: ${money(r.price)} (per month or per year not stated)`
        : "";
  const head = [
    "Cleaning quote check for our building",
    cost,
    r.oneTime ? `One-time charges, kept apart: ${money(r.oneTime)}` : "",
    r.gaps.length ? `Not clearly included: ${r.gaps.map(scopeLabel).join(", ")}` : "Every listed item is included.",
  ].filter(Boolean);
  return [
    ...head,
    "",
    "Questions for the vendor:",
    ...questions.map((x, i) => `${i + 1}. ${x}`),
    "",
    "Draft scope for other quotes (no price, no vendor name):",
    scope.trim(),
  ].join("\n");
}
