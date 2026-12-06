/**
 * The revenue calculator's math: where monthly revenue goes from today's
 * numbers under a few assumptions, and how many customers a revenue level
 * takes at today's prices. Pure and client-safe.
 *
 * Model, one step per month:
 *   new payers = sign-ups per week x 52/12 x share who pay
 *   customers  = customers x (1 - cancellations) + new payers
 *   MRR        = MRR x (1 - cancellations) + new payers x blended price
 * blended price = the monthly price for monthly payers and the yearly price / 12
 * for yearly payers, mixed by the share who pick yearly. Cancellations hit
 * both plans the same way (a simplification: yearly plans can only leave at
 * renewal).
 */

export interface CalculatorInput {
  /** Paying customers today. */
  payingNow: number;
  /** Monthly recurring revenue today, CAD. */
  mrrNow: number;
  signupsPerWeek: number;
  /** % of new sign-ups who end up paying. */
  payRatePct: number;
  /** % of paying customers who cancel each month. */
  churnPct: number;
  /** % of new payers who pick the yearly plan. */
  yearlySharePct: number;
  monthlyPrice: number;
  yearlyPrice: number;
}

export interface ProjectionPoint {
  months: number;
  mrr: number;
  customers: number;
}

export interface CustomersNeeded {
  target: number;
  /** If everyone paid monthly. */
  allMonthly: number;
  /** If everyone paid yearly. */
  allYearly: number;
}

export interface CalculatorResult {
  points: ProjectionPoint[];
  newPayersPerMonth: number;
  blendedPrice: number;
  /** Months until MRR reaches the goal; 0 when already there; null when not within MAX_MONTHS. */
  monthsToGoal: number | null;
  needed: CustomersNeeded[];
}

export const PROJECTION_MONTHS = [1, 3, 6, 12] as const;
export const REVENUE_TARGETS = [200, 1000, 10000] as const;
export const MAX_MONTHS = 60;
const WEEKS_PER_MONTH = 52 / 12;

const num = (v: number, min = 0, max = Number.POSITIVE_INFINITY) => (Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : min);
const round2 = (n: number) => Math.round(n * 100) / 100;

/** Customers needed for `target` MRR at one price per month. */
export function customersFor(target: number, monthlyValue: number): number {
  if (!(monthlyValue > 0) || !(target > 0)) return 0;
  return Math.ceil(target / monthlyValue - 1e-9);
}

export function projectRevenue(raw: CalculatorInput, goal: number = REVENUE_TARGETS[0]): CalculatorResult {
  const monthlyPrice = num(raw.monthlyPrice);
  const yearlyPrice = num(raw.yearlyPrice);
  const churn = num(raw.churnPct, 0, 100) / 100;
  const yearly = num(raw.yearlySharePct, 0, 100) / 100;
  const blendedPrice = (1 - yearly) * monthlyPrice + yearly * (yearlyPrice / 12);
  const newPayers = num(raw.signupsPerWeek) * WEEKS_PER_MONTH * (num(raw.payRatePct, 0, 100) / 100);

  let customers = num(raw.payingNow);
  let mrr = num(raw.mrrNow);
  let monthsToGoal: number | null = mrr >= goal ? 0 : null;
  const points: ProjectionPoint[] = [];
  const horizon = Math.max(MAX_MONTHS, ...PROJECTION_MONTHS);
  for (let month = 1; month <= horizon; month++) {
    customers = customers * (1 - churn) + newPayers;
    mrr = mrr * (1 - churn) + newPayers * blendedPrice;
    if (monthsToGoal === null && mrr >= goal - 1e-9) monthsToGoal = month;
    if ((PROJECTION_MONTHS as readonly number[]).includes(month)) points.push({ months: month, mrr: round2(mrr), customers: round2(customers) });
  }
  return {
    points,
    newPayersPerMonth: round2(newPayers),
    blendedPrice: round2(blendedPrice),
    monthsToGoal,
    needed: REVENUE_TARGETS.map((target) => ({
      target,
      allMonthly: customersFor(target, monthlyPrice),
      allYearly: customersFor(target, yearlyPrice / 12),
    })),
  };
}
