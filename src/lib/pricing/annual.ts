import { PRICING } from "@/lib/site";

/**
 * The honest annual-vs-monthly comparison for Trade Pro, from the real price
 * constants and nowhere else ($249 a year vs $29 x 12 = $348: save $99).
 * Returns null unless paying yearly really is cheaper, so a price change can
 * never leave a "save" line that is not true. No end dates, no urgency.
 */
export interface AnnualSaving {
  annual: number;
  monthly: number;
  /** What twelve monthly payments add up to. */
  yearly: number;
  save: number;
}

/**
 * The same comparison in the amounts the visitor is shown. A U.S. visitor sees
 * CAD prices converted and rounded one by one, so the saving has to come from
 * those rounded amounts (12 x $20 = $240, minus $174 = $66), never from
 * converting the CAD saving on its own ($99 -> $69, which no longer adds up).
 * `shown` turns a CAD list price into the displayed whole-dollar amount.
 */
export interface ShownSaving {
  /** Twelve displayed monthly payments. */
  yearly: number;
  /** yearly minus the displayed annual price; 0 when yearly is not cheaper. */
  save: number;
  /** The displayed annual price spread over twelve months, rounded. */
  perMonth: number;
}

export function shownSaving(shown: (cad: number) => number, prices: { proAnnual: number; proMonthly: number } = PRICING): ShownSaving {
  const annual = shown(prices.proAnnual);
  const yearly = shown(prices.proMonthly) * 12;
  return { yearly, save: Math.max(0, yearly - annual), perMonth: Math.round(annual / 12) };
}

export function annualSaving(prices: { proAnnual: number; proMonthly: number } = PRICING): AnnualSaving | null {
  const yearly = prices.proMonthly * 12;
  const save = yearly - prices.proAnnual;
  if (!Number.isFinite(save) || prices.proAnnual <= 0 || prices.proMonthly <= 0 || save <= 0) return null;
  return { annual: prices.proAnnual, monthly: prices.proMonthly, yearly, save };
}
