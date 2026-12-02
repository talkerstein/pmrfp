/**
 * Step 1-2 of Ask: what is being asked, and can the public record answer it?
 * Deterministic: keyword intents and entity extraction. No model call, so the
 * same question always routes the same way and costs nothing to classify.
 */
import { RULES } from "@/lib/tenders/shared";

export const INTENTS = [
  "worth_pursuing", "scope_fit", "what_changed", "disqualifiers", "questions_before_quoting", "additional_trades",
  "buyer_history", "related_projects", "site_records", "missing_info", "deadline", "comparable_value",
  // Questions the public record cannot answer; answered honestly with what can be done instead.
  "budget", "competitors", "decision_maker", "win_chance",
] as const;
export type Intent = (typeof INTENTS)[number];

export const UNANSWERABLE: Partial<Record<Intent, string>> = {
  budget: "The City does not publish a budget or estimate for this solicitation in open data, and PMRFP does not make one up.",
  competitors: "The City does not publish who is bidding before the award, and PMRFP does not guess.",
  decision_maker: "The City does not publish who evaluates or decides; staff contacts are deliberately not stored.",
  win_chance: "PMRFP does not give win probabilities: there is no published data that could support a number.",
};

// Word starts are anchored; word ends are left open on stems ("amend" matches
// "amended", "chance" matches "chances") and closed only where a short word
// would otherwise match inside a longer one.
const PATTERNS: [Intent, RegExp][] = [
  ["win_chance", /\b(chances?\b|odds\b|probabilit|likel(y|ihood) (to |of )?win|will (we|i) win|win rate)/],
  ["budget", /\b(budget|estimates?\b|estimated (cost|value)|engineer'?s estimate|how much (is|will) (it|the city|they) (pay|spend|budget)|allocated|funding)/],
  ["competitors", /\b(who (else )?(is|are) bidding|competitor|competition\b|other bidders|who will bid|plan ?takers?)/],
  ["decision_maker", /\b(who (decides|evaluates|makes the decision|is the decision)|decision[- ]maker|evaluation committee|who should (i|we) (call|contact|email))/],
  ["what_changed", /\b(what('?s| has)? changed|changed\b|amend|addend|updated?\b|revis|different (from|than) before|since (last|i))/],
  ["disqualifiers", /\b(disqualif|eligib|can (we|i) (even )?bid|allowed to bid|qualif(y|ied|ication)|requirements?\b|mandatory|rule[sd]? out|insurance|bond(s|ing)?\b|wsib\b|cor\b)/],
  ["questions_before_quoting", /\b(questions? (to ask|before|should)|what should (i|we) ask|clarif|before (quoting|pricing|bidding))/],
  ["additional_trades", /\b(other trades|which trades|what trades|subcontract|sub-?trades?\b|partners?\b|who else (could|can|would) (i|we) work)/],
  ["buyer_history", /\b(history\b|past (awards|contracts|work)|who (won|usually wins|has won|wins)|incumbent|previous(ly)? (won|awarded)|track record|repeat)/],
  ["comparable_value", /\b(how much|worth in dollars|value\b|price|cost\b|costs\b|comparable|similar (contracts|awards|jobs)|typical(ly)? (cost|go for))/],
  ["related_projects", /\b(related|connected|linked|roster|rfsq\b|earlier (tender|solicitation)|prequalif\w* list)/],
  ["site_records", /\b(permits?\b|planning application|site history|at this (site|address)|development application)/],
  ["deadline", /\b(deadline|due\b|closing|close[sd]?\b|when (is|are) (it|bids) due|how (much|many days) time|time left)/],
  ["missing_info", /\b(missing|unknown|what (don'?t|do not) (we|you) know|not (published|stated)|gaps?\b)/],
  ["scope_fit", /\b(fit\b|match|suit|right for (us|me|my)|our (trade|work|company)|my (trade|company|business)|do (we|i) do)/],
  ["worth_pursuing", /\b(worth|should (we|i) (bid|go|pursue|chase)|pursu|go after|bother|go\/no-go|go or no)/],
];

export interface Interpretation {
  intent: Intent;
  /** 0-1: share of the routing that came from an explicit pattern match. */
  confidence: number;
  alternates: Intent[];
  trades: string[];
  role: "prime" | "sub" | null;
  wantsDeep: boolean;
  normalized: string;
}

export function normalizeQuestion(q: string): string {
  return q.toLowerCase().replace(/[’']/g, "'").replace(/[^a-z0-9'?/ -]+/g, " ").replace(/\s+/g, " ").trim();
}

export function interpret(question: string): Interpretation {
  const normalized = normalizeQuestion(question);
  const hits = PATTERNS.filter(([, re]) => re.test(normalized)).map(([intent]) => intent);
  const trades = [...new Set(RULES.filter(([, re]) => re.test(normalized)).map(([slug]) => slug))];
  const role = /\b(as a )?sub(contractor)?\b|\bsubcontract/.test(normalized) ? "sub" : /\b(prime|general contractor|gc|bid directly)\b/.test(normalized) ? "prime" : null;
  return {
    intent: hits[0] ?? "worth_pursuing",
    confidence: hits.length ? (hits.length === 1 ? 1 : 0.7) : 0.3,
    alternates: hits.slice(1, 3),
    trades,
    role,
    wantsDeep: /\b(deep|thorough|full|everything|detail(ed)?)\b/.test(normalized),
    normalized,
  };
}

/** Which intents need to know the asker's trade to give a useful answer. */
export const NEEDS_TRADE = new Set<Intent>(["scope_fit", "worth_pursuing", "additional_trades"]);
