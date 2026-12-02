/**
 * Step 6 of Ask: check the answer against the records before anyone sees it.
 *
 *   - every evidence key points at something PMRFP holds (or looked up live)
 *   - every date and dollar figure in the text exists in the structured data
 *   - every organization named is named by the evidence it cites
 *   - a "pursue" verdict never stands after the deadline
 *   - no win probabilities, no invented budgets
 *
 * A failed check withholds the answer; the user is not charged.
 */
import type { Dossier } from "../dossier";
import { recordKey } from "../dossier";
import type { AwardWinner } from "../normalize/toronto";
import { supplierKey } from "@/lib/data/toronto-awards";
import { longDate } from "../insights";
import type { ValueStats } from "../analysis";
import { cad, isDay } from "../util";
import type { AnswerBody } from "./compose";

export interface Verification {
  ok: boolean;
  problems: string[];
  checked: { evidence: number; dates: number; amounts: number; names: number };
}

const ISO = /\b\d{4}-\d{2}-\d{2}\b/g;
const LONG = /\b(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun), [A-Z][a-z]{2} \d{1,2}, \d{4}\b/g;
const MONEY = /\$\d{1,3}(?:,\d{3})*(?:\.\d+)?/g;
const PROBABILITY = /\b\d{1,3}(?:\.\d+)?\s?%\s*(?:chance|probab|likel|odds|to win)|\b(?:chance|probability|odds) (?:of|to) (?:win|winning)[^.]*\d/i;

function winnersOf(d: Dossier): AwardWinner[] {
  return d.links.flatMap((l) => (l.record.fields.winners as AwardWinner[] | undefined) ?? []);
}

export function knownDates(d: Dossier): Set<string> {
  const out = new Set<string>([d.today]);
  const add = (v: unknown) => {
    if (typeof v === "string" && v.length >= 10 && isDay(v.slice(0, 10))) out.add(v.slice(0, 10));
  };
  for (const r of [d.primary, ...d.links.map((l) => l.record)]) {
    add(r.publishedOn); add(r.closesOn); add(r.awardedOn); add(r.firstSeenAt); add(r.lastSeenAt); add(r.lastChangedAt);
  }
  for (const w of winnersOf(d)) { add(w.awardedOn); add(w.cancelledOn); }
  for (const c of d.changes) { add(c.oldValue); add(c.newValue); add(c.observedAt); }
  if (d.buyer) { add(d.buyer.period.from); add(d.buyer.period.to); }
  if (d.comparables) {
    add(d.comparables.period.from); add(d.comparables.period.to);
    for (const e of d.comparables.examples) add(e.awardedOn);
  }
  return out;
}

export function knownAmounts(d: Dossier): Set<string> {
  const out = new Set<string>();
  const stats = (v: ValueStats) => [v.median, v.min, v.max, v.p25, v.p75].forEach((n) => n != null && out.add(cad(n)));
  d.buyer?.values.forEach(stats);
  d.comparables?.values.forEach(stats);
  d.comparables?.examples.forEach((e) => e.value && out.add(cad(e.value.amount)));
  for (const w of winnersOf(d)) if (w.amount != null) out.add(cad(w.amount));
  return out;
}

/** Names the evidence supports, by the key that supports them. */
function namesByKey(d: Dossier): Map<string, Set<string>> {
  const m = new Map<string, Set<string>>();
  const put = (key: string, name: string | null) => {
    if (!name) return;
    const set = m.get(key) ?? new Set<string>();
    set.add(supplierKey(name));
    m.set(key, set);
  };
  if (d.facts.restrictedTo) {
    const k = `S:${d.primary.id}:${d.facts.restrictedTo.s}`;
    d.facts.restrictedTo.value.forEach((n) => put(k, n));
  }
  for (const l of d.links) for (const w of (l.record.fields.winners as AwardWinner[] | undefined) ?? []) put(recordKey(l.record.id), w.name);
  for (const w of d.buyer?.frequentWinners ?? []) for (const id of w.recordIds) put(recordKey(id), w.name);
  return m;
}

export function verifyAnswer(body: AnswerBody, d: Dossier): Verification {
  const problems: string[] = [];
  const lookupKeys = new Set(body.lookups.map((l) => l.key));
  const text = [body.direct, body.implication, body.next, ...body.uncertainty].join(" ");

  for (const e of body.evidence) {
    if (!d.evidence[e.key] && !lookupKeys.has(e.key)) problems.push(`evidence ${e.key} is not a record PMRFP holds`);
  }
  if (!body.evidence.length) problems.push("no evidence cited");

  const dates = knownDates(d);
  const longDates = new Set([...dates].map(longDate));
  const isoHits = text.match(ISO) ?? [];
  const longHits = text.match(LONG) ?? [];
  for (const day of isoHits) if (!dates.has(day)) problems.push(`date ${day} is not in the records`);
  for (const day of longHits) if (!longDates.has(day)) problems.push(`date "${day}" is not in the records`);

  const amounts = knownAmounts(d);
  const calcText = body.calculations.map((c) => c.result).join(" ");
  const moneyHits = [...(text.match(MONEY) ?? []), ...(calcText.match(MONEY) ?? [])];
  for (const m of moneyHits) if (!amounts.has(m)) problems.push(`amount ${m} is not derived from any record`);

  const supported = namesByKey(d);
  for (const n of body.mentions) {
    const set = supported.get(n.evidence);
    if (!set || !set.has(supplierKey(n.name))) problems.push(`"${n.name}" is not named by the evidence it cites`);
  }

  if ((body.verdict === "pursue" || body.verdict === "pursue_as_sub") && (d.stage.daysLeft == null || d.stage.daysLeft < 0)) {
    problems.push("a pursue verdict after the deadline");
  }
  if (PROBABILITY.test(text)) problems.push("states a win probability");

  return { ok: problems.length === 0, problems, checked: { evidence: body.evidence.length, dates: isoHits.length + longHits.length, amounts: moneyHits.length, names: body.mentions.length } };
}
