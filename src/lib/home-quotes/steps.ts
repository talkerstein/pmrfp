/**
 * Homeowner quote check: usage counting. Pure and client-safe.
 *
 * The live site_events table refuses event names it doesn't know (and one
 * refused row drops a whole tracking batch), so the steps are counted as
 * page views under /quote-check/<step> instead: site_page_views takes any
 * path and needs no database change. The cost: these are taps per day, not
 * distinct people. Each step is sent at most once per page load, which
 * keeps the two close.
 *
 * Only the step name is sent. Never a price, a name or anything typed.
 */

export const QUOTE_CHECK_PATH = "/quote-check";

export const QUOTE_STEPS = [
  { key: "start-compare", label: "Tapped Compare my quotes" },
  { key: "start-check", label: "Tapped Check one quote" },
  { key: "start-brief", label: "Tapped Help me describe my project" },
  { key: "example", label: "Opened the example" },
  { key: "result-compare", label: "Got a comparison of their own quotes" },
  { key: "result-check", label: "Got a check of their own quote" },
  { key: "copied-note", label: "Copied a note to a contractor" },
  { key: "copied-brief", label: "Copied a project request" },
] as const;

export type QuoteStep = (typeof QUOTE_STEPS)[number]["key"];

export function stepPath(step: QuoteStep): string {
  return `${QUOTE_CHECK_PATH}/${step}`;
}

export interface UsageRow {
  key: "page" | QuoteStep;
  label: string;
  views: number;
}

/**
 * Stored page-view rows → one line per step, in funnel order, zeros
 * included. Paths that aren't the page or a known step are ignored.
 */
export function shapeUsage(rows: readonly { path: string; views: number }[]): UsageRow[] {
  const total = new Map<string, number>();
  for (const r of rows) {
    const n = Number(r.views);
    if (Number.isFinite(n) && n > 0) total.set(r.path, (total.get(r.path) ?? 0) + n);
  }
  return [
    { key: "page", label: "Opened the page", views: total.get(QUOTE_CHECK_PATH) ?? 0 },
    ...QUOTE_STEPS.map((s) => ({ key: s.key, label: s.label, views: total.get(stepPath(s.key)) ?? 0 })),
  ];
}
