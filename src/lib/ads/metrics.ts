/**
 * Reporting arithmetic. Rules:
 * - A rate with no denominator is null ("—"), never 0% or 100%.
 * - Breakdown rows under the cohort minimum are suppressed, not shown as small numbers.
 * - Revenue is only ever supplier-reported; when nobody reported, it is null, not $0.
 * - Forecasts need history: under MIN_HISTORY_DAYS days of delivery the answer is "Insufficient history".
 */
export const COHORT_MIN = 10;
export const MIN_HISTORY_DAYS = 14;

export function rate(numerator: number | null | undefined, denominator: number | null | undefined): number | null {
  if (numerator == null || denominator == null || denominator <= 0) return null;
  return numerator / denominator;
}

export function formatRate(r: number | null): string {
  return r === null ? "—" : `${(r * 100).toFixed(r < 0.1 ? 1 : 0)}%`;
}

export interface CountRow {
  label: string;
  served: number;
  viewable: number;
  clicks: number;
  inquiries: number;
}

export type ReportedRow =
  | (CountRow & { suppressed: false; viewRate: number | null; clickRate: number | null })
  | { label: string; suppressed: true; note: string };

export function breakdownRow(r: CountRow, viewDenominator: number, cohortMin = COHORT_MIN): ReportedRow {
  if (r.served < cohortMin) return { label: r.label, suppressed: true, note: `Fewer than ${cohortMin} served` };
  return { ...r, suppressed: false, viewRate: rate(r.viewable, viewDenominator), clickRate: rate(r.clicks, r.served) };
}

export function forecast(daysWithDelivery: number, dailyServed: number[]): { available: false; note: string } | { available: true; low: number; high: number } {
  if (daysWithDelivery < MIN_HISTORY_DAYS || dailyServed.length < MIN_HISTORY_DAYS) return { available: false, note: "Insufficient history" };
  const sorted = [...dailyServed].sort((a, b) => a - b);
  const q = (p: number) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
  return { available: true, low: q(0.25) * 30, high: q(0.75) * 30 };
}

export function money(minor: number | null, currency: string): string {
  if (minor === null) return "Not reported";
  return `${currency} ${(minor / 100).toLocaleString("en-CA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
