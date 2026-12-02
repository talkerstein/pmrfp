/**
 * Derived analysis over collected records. Every result carries its inputs:
 * sample size, period, geography and value basis, plus the record ids it was
 * computed from, so the page and the Ask answers can show their working.
 * Nothing here predicts who will win or what the City will pay.
 */
import type { D1Binding } from "@/lib/d1/contracts";
import { RULES } from "@/lib/tenders/shared";
import type { StoredRecord } from "./types";
import type { AwardWinner } from "./normalize/toronto";
import { daysBetween, isDay, median } from "./util";

export type ValueBasis = "award_amount" | "initial_contract_value";
export const BASIS_LABEL: Record<ValueBasis, string> = {
  award_amount: "awarded amount",
  initial_contract_value: "initial contract value (before options)",
};

export interface AwardSummaryRow {
  id: string;
  reference: string | null;
  title: string;
  awardedOn: string | null;
  issuerKey: string | null;
  division: string | null;
  category: string | null;
  winners: AwardWinner[];
  text: string;
}

export interface ValueStats {
  basis: ValueBasis;
  n: number;
  median: number;
  min: number;
  max: number;
  /** Interquartile range, only when n >= 8. */
  p25: number | null;
  p75: number | null;
}

/** One document's value on one basis, or null when its winners mix bases or give none. */
export function documentValue(winners: AwardWinner[]): { basis: ValueBasis; amount: number } | null {
  const live = winners.filter((w) => !w.cancelledOn);
  if (!live.length || live.some((w) => w.amount == null || w.basis == null)) return null;
  const bases = new Set(live.map((w) => w.basis));
  if (bases.size !== 1) return null;
  return { basis: live[0].basis as ValueBasis, amount: live.reduce((s, w) => s + (w.amount ?? 0), 0) };
}

function quantile(sorted: number[], q: number): number {
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

export function valueStats(rows: AwardSummaryRow[]): ValueStats[] {
  const by = new Map<ValueBasis, number[]>();
  for (const r of rows) {
    const v = documentValue(r.winners);
    if (v) by.set(v.basis, [...(by.get(v.basis) ?? []), v.amount]);
  }
  return [...by.entries()]
    .map(([basis, values]) => {
      const sorted = values.sort((a, b) => a - b);
      return {
        basis, n: sorted.length, median: median(sorted)!, min: sorted[0], max: sorted[sorted.length - 1],
        p25: sorted.length >= 8 ? quantile(sorted, 0.25) : null, p75: sorted.length >= 8 ? quantile(sorted, 0.75) : null,
      };
    })
    .sort((a, b) => b.n - a.n);
}

function rowFrom(r: Record<string, unknown>): AwardSummaryRow {
  let winners: AwardWinner[] = [];
  try {
    winners = JSON.parse(String(r.winners ?? "[]")) as AwardWinner[];
  } catch {
    winners = [];
  }
  return {
    id: String(r.id), reference: (r.reference as string) ?? null, title: String(r.title ?? ""), awardedOn: (r.awarded_on as string) ?? null,
    issuerKey: (r.issuer_key as string) ?? null, division: (r.division as string) ?? null, category: (r.category as string) ?? null,
    winners, text: String(r.text ?? ""),
  };
}

const AWARD_COLUMNS = `id, reference, title, awarded_on, issuer_key, category,
  json_extract(fields,'$.divisions[0]') AS division, json_extract(fields,'$.winners') AS winners,
  substr(coalesce(json_extract(fields,'$.description'),''),1,700) AS text`;

export async function awardsForIssuer(db: D1Binding, issuerKey: string, since: string, limit = 400): Promise<AwardSummaryRow[]> {
  const { results } = await db
    .prepare(`SELECT ${AWARD_COLUMNS} FROM intel_records WHERE kind='award' AND issuer_key=? AND awarded_on >= ? AND stage<>'cancelled'
      ORDER BY awarded_on DESC LIMIT ?`)
    .bind(issuerKey, since, limit)
    .all<Record<string, unknown>>();
  return results.map(rowFrom);
}

export async function awardsForCategory(db: D1Binding, category: string, since: string, limit = 800): Promise<AwardSummaryRow[]> {
  const { results } = await db
    .prepare(`SELECT ${AWARD_COLUMNS} FROM intel_records WHERE kind='award' AND category=? AND awarded_on >= ? AND stage<>'cancelled'
      ORDER BY awarded_on DESC LIMIT ?`)
    .bind(category, since, limit)
    .all<Record<string, unknown>>();
  return results.map(rowFrom);
}

/* ------------------------------------------------------------ buyer history */

export interface BuyerHistory {
  issuerKey: string;
  division: string;
  period: { from: string; to: string };
  geography: string;
  documents: number;
  byYear: { year: string; n: number }[];
  values: ValueStats[];
  /** Business names only, with the award records that name them. */
  frequentWinners: { name: string; documents: number; recordIds: string[] }[];
  withheldNames: number;
  recordIds: string[];
}

export function summarizeBuyer(issuerKey: string, division: string, rows: AwardSummaryRow[], from: string, to: string): BuyerHistory {
  const years = new Map<string, number>();
  const winners = new Map<string, { name: string; ids: Set<string> }>();
  let withheld = 0;
  for (const r of rows) {
    if (r.awardedOn) years.set(r.awardedOn.slice(0, 4), (years.get(r.awardedOn.slice(0, 4)) ?? 0) + 1);
    for (const w of r.winners) {
      if (!w.name) {
        withheld++;
        continue;
      }
      const key = w.name.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
      const e = winners.get(key) ?? { name: w.name, ids: new Set<string>() };
      e.ids.add(r.id);
      winners.set(key, e);
    }
  }
  return {
    issuerKey, division, period: { from, to }, geography: "City of Toronto", documents: rows.length,
    byYear: [...years.entries()].sort().map(([year, n]) => ({ year, n })),
    values: valueStats(rows),
    frequentWinners: [...winners.values()]
      .map((w) => ({ name: w.name, documents: w.ids.size, recordIds: [...w.ids].slice(0, 10) }))
      .filter((w) => w.documents >= 2)
      .sort((a, b) => b.documents - a.documents || a.name.localeCompare(b.name))
      .slice(0, 6),
    withheldNames: withheld,
    recordIds: rows.map((r) => r.id),
  };
}

export async function loadBuyerHistory(db: D1Binding, primary: StoredRecord, today: string, years = 5): Promise<BuyerHistory | null> {
  if (!primary.issuerKey) return null;
  const since = `${Number(today.slice(0, 4)) - years}${today.slice(4)}`;
  const rows = await awardsForIssuer(db, primary.issuerKey, since);
  const division = (primary.fields.divisions as string[] | undefined)?.[0] ?? primary.issuer ?? "City of Toronto";
  return summarizeBuyer(primary.issuerKey, division, rows, since, today);
}

/* ------------------------------------------------------------ comparables */

export function tradesIn(text: string): string[] {
  const lower = text.toLowerCase();
  return [...new Set(RULES.filter(([, re]) => re.test(lower)).map(([slug]) => slug))];
}

export interface Comparables {
  method: string;
  trades: string[];
  n: number;
  period: { from: string; to: string };
  geography: string;
  values: ValueStats[];
  examples: { id: string; reference: string | null; title: string; awardedOn: string | null; value: { basis: ValueBasis; amount: number } | null }[];
  recordIds: string[];
}

/**
 * Past City awards for the same kind of work: same high-level category, and
 * sharing at least one trade the solicitation names. Same division first.
 */
export function pickComparables(primary: StoredRecord, trades: string[], rows: AwardSummaryRow[], from: string, to: string): Comparables {
  const want = new Set(trades);
  const matches = rows
    .filter((r) => r.reference !== primary.reference)
    .map((r) => ({ r, shared: tradesIn(`${r.title} ${r.text}`).filter((t) => want.has(t)) }))
    .filter((m) => m.shared.length > 0)
    .sort((a, b) => Number(b.r.issuerKey === primary.issuerKey) - Number(a.r.issuerKey === primary.issuerKey) || b.shared.length - a.shared.length || String(b.r.awardedOn).localeCompare(String(a.r.awardedOn)))
    .map((m) => m.r);
  return {
    method: `City of Toronto awards from ${from} to ${to} in the same category (${primary.category ?? "any"}) whose description names at least one of the same trades (${trades.join(", ") || "none"}). Same division listed first. Values are per document, never mixed across bases.`,
    trades,
    n: matches.length,
    period: { from, to },
    geography: "City of Toronto",
    values: valueStats(matches),
    examples: matches.slice(0, 8).map((r) => ({ id: r.id, reference: r.reference, title: r.title, awardedOn: r.awardedOn, value: documentValue(r.winners) })),
    recordIds: matches.map((r) => r.id),
  };
}

export async function loadComparables(db: D1Binding, primary: StoredRecord, trades: string[], today: string, years = 5): Promise<Comparables | null> {
  if (!primary.category || !trades.length) return null;
  const since = `${Number(today.slice(0, 4)) - years}${today.slice(4)}`;
  return pickComparables(primary, trades, await awardsForCategory(db, primary.category, since), since, today);
}

/* ------------------------------------------------------------ bidding window */

export interface WindowStats {
  days: number | null;
  peers: { n: number; median: number | null; min: number | null; max: number | null; division: string; rfx: string | null };
}

export async function loadWindowStats(db: D1Binding, primary: StoredRecord): Promise<WindowStats> {
  const days = isDay(primary.publishedOn) && isDay(primary.closesOn) ? daysBetween(primary.publishedOn, primary.closesOn) : null;
  const rfx = (primary.fields.rfx_type as string) ?? null;
  const { results } = await db
    .prepare(`SELECT published_on, closes_on FROM intel_records WHERE kind='opportunity' AND issuer_key=? AND json_extract(fields,'$.rfx_type') IS ?
      AND published_on IS NOT NULL AND closes_on IS NOT NULL AND id<>? ORDER BY closes_on DESC LIMIT 300`)
    .bind(primary.issuerKey ?? "", rfx, primary.id)
    .all<{ published_on: string; closes_on: string }>();
  const windows = results.map((r) => daysBetween(r.published_on, r.closes_on)).filter((d) => d >= 0 && d <= 365).sort((a, b) => a - b);
  return {
    days,
    peers: {
      n: windows.length, median: median(windows), min: windows[0] ?? null, max: windows[windows.length - 1] ?? null,
      division: (primary.fields.divisions as string[] | undefined)?.[0] ?? "this division", rfx,
    },
  };
}
