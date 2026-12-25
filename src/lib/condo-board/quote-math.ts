/**
 * Condo board pilot: the quote math for recurring common-area cleaning.
 * Pure and client-safe, so the page, the printout and the tests use the
 * same numbers.
 *
 * Rules from the pilot brief (docs/condo-boards):
 *   - Recurring fees are annualized (a month × 12); one-time charges stay apart.
 *   - Tax is never guessed: a quote is "before tax", "includes tax" or
 *     "not stated", and only quotes on the same known basis are compared.
 *   - A cash difference is shown only between comparable quotes. When their
 *     scope differs it is an unresolved difference: no lowest, no winner,
 *     no percentage.
 *   - An item the board didn't answer stays "unclear".
 * Amounts are CAD (the pilot is GTA only).
 */

import { parseAmount } from "@/lib/vendor-certs/rules";
import { normalizeCompany } from "@/lib/bid-compare/rules";

export const MAX_QUOTES = 6;

export type Period = "month" | "year";
export type TaxBasis = "before_tax" | "includes_tax" | "unknown";
export type Coverage = "included" | "excluded" | "extra" | "unclear";

/** The common-area cleaning items every check starts with. */
export const BOARD_SCOPE = [
  { key: "lobby", label: "Lobby and entrance" },
  { key: "elevators", label: "Elevators" },
  { key: "corridors", label: "Corridors and stairwells" },
  { key: "garbage", label: "Garbage and recycling rooms" },
  { key: "consumables", label: "Supplies and consumables" },
  { key: "weekend", label: "Weekend coverage" },
  { key: "deep", label: "Deep cleaning (carpets, windows, floors)" },
  { key: "extraCalls", label: "Extra calls (spills, move-ins, emergencies)" },
] as const;

export type ScopeKey = (typeof BOARD_SCOPE)[number]["key"];
export const SCOPE_KEYS: readonly ScopeKey[] = BOARD_SCOPE.map((s) => s.key);
export const COVERAGE: readonly Coverage[] = ["included", "excluded", "extra", "unclear"];

export function scopeLabel(key: ScopeKey): string {
  return BOARD_SCOPE.find((s) => s.key === key)?.label ?? key;
}

/** What the board typed for one quote. Text fields stay raw until read. */
export interface QuoteInput {
  id: string;
  /** "Quote A" or a vendor name; optional, never sent anywhere. */
  label: string;
  price: string;
  period: Period | "";
  taxBasis: TaxBasis;
  termMonths: string;
  visitsPerWeek: string;
  /** One-time charges (start-up, a first deep clean), total. */
  oneTime: string;
  coverage: Partial<Record<ScopeKey, Coverage>>;
}

export type QuoteError =
  | "price_invalid"
  | "price_negative"
  | "price_zero"
  | "one_time_invalid"
  | "one_time_negative"
  | "term_invalid"
  | "visits_invalid";

export interface QuoteReading {
  id: string;
  label: string;
  input: QuoteInput;
  errors: QuoteError[];
  /** As stated, per period. */
  price: number | null;
  period: Period | null;
  /** The recurring fee for a year, on the quote's own tax basis. Null without a valid price and period. */
  annual: number | null;
  taxBasis: TaxBasis;
  oneTime: number | null;
  termMonths: number | null;
  /** The recurring fees over the whole term. */
  termValue: number | null;
  /** A term shorter than a year. */
  partialTerm: boolean;
  visitsPerWeek: number | null;
  coverage: Record<ScopeKey, Coverage>;
  /** Items that are excluded, billed extra or unclear, in scope order. */
  gaps: ScopeKey[];
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

type Parsed = { value: number | null; error: "invalid" | "negative" | null };

/** "2,400.50", "$2400", "2.4k" → a number; "-5" → negative; junk → invalid; "" → nothing. */
function amount(raw: string): Parsed {
  const s = raw.trim();
  if (!s) return { value: null, error: null };
  if (/^[-−(]/.test(s)) return { value: null, error: "negative" };
  const n = parseAmount(s);
  return n === null ? { value: null, error: "invalid" } : { value: n, error: null };
}

function wholeMonths(raw: string): { value: number | null; ok: boolean } {
  const s = raw.trim();
  if (!s) return { value: null, ok: true };
  if (!/^\d{1,3}$/.test(s)) return { value: null, ok: false };
  const n = Number(s);
  return n >= 1 && n <= 120 ? { value: n, ok: true } : { value: null, ok: false };
}

function visits(raw: string): { value: number | null; ok: boolean } {
  const s = raw.trim().replace(",", ".");
  if (!s) return { value: null, ok: true };
  if (!/^\d{1,2}(\.\d)?$/.test(s)) return { value: null, ok: false };
  const n = Number(s);
  return n > 0 && n <= 21 ? { value: n, ok: true } : { value: null, ok: false };
}

/** One quote, checked: errors, the annual cost, and what is not clearly included. */
export function readQuote(input: QuoteInput): QuoteReading {
  const errors: QuoteError[] = [];
  const p = amount(input.price);
  if (p.error === "negative") errors.push("price_negative");
  else if (p.error === "invalid") errors.push("price_invalid");
  else if (p.value === 0) errors.push("price_zero");
  const price = p.error || p.value === 0 ? null : p.value;

  const o = amount(input.oneTime);
  if (o.error === "negative") errors.push("one_time_negative");
  else if (o.error === "invalid") errors.push("one_time_invalid");

  const term = wholeMonths(input.termMonths);
  if (!term.ok) errors.push("term_invalid");
  const v = visits(input.visitsPerWeek);
  if (!v.ok) errors.push("visits_invalid");

  const period = input.period === "month" || input.period === "year" ? input.period : null;
  const annual = price != null && period ? round2(period === "month" ? price * 12 : price) : null;
  const termValue = price != null && period && term.value != null ? round2(period === "month" ? price * term.value : (price * term.value) / 12) : null;

  const coverage = Object.fromEntries(
    SCOPE_KEYS.map((k) => {
      const c = input.coverage[k];
      return [k, c && COVERAGE.includes(c) ? c : "unclear"];
    }),
  ) as Record<ScopeKey, Coverage>;

  return {
    id: input.id,
    label: input.label.trim().slice(0, 80),
    input,
    errors,
    price,
    period,
    annual,
    taxBasis: input.taxBasis === "before_tax" || input.taxBasis === "includes_tax" ? input.taxBasis : "unknown",
    oneTime: o.error ? null : o.value,
    termMonths: term.value,
    termValue,
    partialTerm: term.value != null && term.value < 12,
    visitsPerWeek: v.value,
    coverage,
    gaps: SCOPE_KEYS.filter((k) => coverage[k] !== "included"),
  };
}

export type NotComparable = "fewer_than_two" | "period_missing" | "tax_unknown" | "tax_differs";

export interface QuoteComparison {
  quotes: QuoteReading[];
  /** The quotes the comparison used: a price and no errors. */
  usableIds: string[];
  /** Two or more usable quotes, every one annualized, all on the same known tax basis. */
  comparable: boolean;
  notComparableReasons: NotComparable[];
  basis: Exclude<TaxBasis, "unknown"> | null;
  /** Each comparable quote's annual cost above the cheapest one (the cheapest itself left out). */
  differences: { id: string; aboveLowest: number }[];
  /** Items where the usable quotes don't say the same thing. */
  coverageDiffs: { key: ScopeKey; values: Record<string, Coverage> }[];
  coverageDiffers: boolean;
  /** Comparable and covering the same scope: a difference the board can act on. */
  resolved: boolean;
  /** Only when resolved and one quote is cheapest outright. Never a recommendation. */
  lowestId: string | null;
  /** Quotes whose vendor name repeats an earlier one. */
  duplicateIds: string[];
}

/** Two to six quotes side by side, under the pilot's comparison rules. */
export function compareQuotes(inputs: readonly QuoteInput[]): QuoteComparison {
  if (inputs.length > MAX_QUOTES) throw new Error(`At most ${MAX_QUOTES} quotes`);
  const quotes = inputs.map(readQuote);
  const usable = quotes.filter((r) => r.errors.length === 0 && r.price != null);

  const reasons: NotComparable[] = [];
  if (usable.length < 2) reasons.push("fewer_than_two");
  if (usable.some((r) => r.annual == null)) reasons.push("period_missing");
  if (usable.some((r) => r.taxBasis === "unknown")) reasons.push("tax_unknown");
  const bases = new Set(usable.map((r) => r.taxBasis).filter((b) => b !== "unknown"));
  if (bases.size > 1) reasons.push("tax_differs");
  const comparable = reasons.length === 0;

  const coverageDiffs: QuoteComparison["coverageDiffs"] = [];
  if (usable.length >= 2) {
    for (const key of SCOPE_KEYS) {
      if (new Set(usable.map((r) => r.coverage[key])).size > 1) {
        coverageDiffs.push({ key, values: Object.fromEntries(usable.map((r) => [r.id, r.coverage[key]])) });
      }
    }
  }
  const coverageDiffers = coverageDiffs.length > 0;

  let differences: QuoteComparison["differences"] = [];
  let lowestId: string | null = null;
  if (comparable) {
    const low = Math.min(...usable.map((r) => r.annual as number));
    const first = usable.find((r) => r.annual === low)!;
    differences = usable.filter((r) => r !== first).map((r) => ({ id: r.id, aboveLowest: round2((r.annual as number) - low) }));
    const tied = usable.filter((r) => r.annual === low).length > 1;
    if (!coverageDiffers && !tied) lowestId = first.id;
  }

  const seen = new Set<string>();
  const duplicateIds: string[] = [];
  for (const r of quotes) {
    const name = normalizeCompany(r.label);
    if (!name) continue;
    if (seen.has(name)) duplicateIds.push(r.id);
    seen.add(name);
  }

  return {
    quotes,
    usableIds: usable.map((r) => r.id),
    comparable,
    notComparableReasons: reasons,
    basis: comparable ? ([...bases][0] as Exclude<TaxBasis, "unknown">) : null,
    differences,
    coverageDiffs,
    coverageDiffers,
    resolved: comparable && !coverageDiffers,
    lowestId,
    duplicateIds,
  };
}

/** Questions to put to the vendor before the board decides, from one checked quote. */
export function boardQuestions(r: QuoteReading): string[] {
  const out: string[] = [];
  if (r.price != null && !r.period) out.push("Is the price per month or per year?");
  if (r.taxBasis === "unknown") out.push("Does the price include HST (sales tax), or is it added on top?");
  if (r.termMonths == null) out.push("How long is the term, and how much notice is needed to end or renew it?");
  if (r.visitsPerWeek == null) out.push("How many visits a week, on which days, and for how many hours?");
  for (const key of r.gaps) {
    const label = scopeLabel(key);
    const c = r.coverage[key];
    if (c === "unclear") out.push(`${label}: is it included in the price? If not, what does it cost?`);
    else if (c === "excluded") out.push(`${label}: it is excluded. What would it cost to add, and who covers it today?`);
    else if (c === "extra") out.push(`${label}: it is billed extra. What is the rate, and what would a normal year cost?`);
  }
  if (r.oneTime != null && r.oneTime > 0) out.push("What do the one-time charges cover, and are any of them repeated later?");
  out.push("Is the price fixed for the whole term? If not, how and when can it change?");
  return out;
}

/**
 * A plain scope for asking other vendors to quote: the board's items, visits
 * and term. Never the price, the vendor's name or the board's notes.
 */
export function draftScope(r: Pick<QuoteReading, "coverage" | "visitsPerWeek" | "termMonths">, opts: { city?: string } = {}): string {
  const include: string[] = [];
  const rate: string[] = [];
  const optional: string[] = [];
  for (const s of BOARD_SCOPE) {
    const c = r.coverage[s.key];
    if (c === "extra") rate.push(s.label);
    else if (c === "excluded") optional.push(s.label);
    else include.push(s.label);
  }
  const city = opts.city?.trim();
  return [
    `Common-area cleaning for a condominium building${city ? ` in ${city}` : ""}.`,
    r.visitsPerWeek != null ? `Visits: ${r.visitsPerWeek} visits a week. Say which days and how many hours.` : "Visits: propose a schedule (visits a week, days and hours).",
    r.termMonths != null ? `Term: ${r.termMonths} months, with the notice period to end or renew.` : "Term: propose a term and the notice period to end or renew.",
    "",
    "Include in your price:",
    ...include.map((x) => `- ${x}`),
    ...(rate.length ? ["", "Quote a separate rate for:", ...rate.map((x) => `- ${x}`)] : []),
    ...(optional.length ? ["", "Optional, priced separately:", ...optional.map((x) => `- ${x}`)] : []),
    "",
    "Pricing: a monthly price before HST, one-time charges listed on their own, and how the price can change during the term.",
    "Include proof of liability insurance and WSIB clearance.",
  ].join("\n");
}
