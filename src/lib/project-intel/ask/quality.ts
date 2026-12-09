/**
 * Step 7 of Ask: the paid-insight quality gate. Decides the status the user
 * sees and whether the answer is charged. It never upgrades an answer the
 * verifier rejected.
 *
 *   answered      grounded, specific to this project, has a next action
 *   limited       the question asks for something the public record does not
 *                 hold (budget, bidders, decision makers, odds); what CAN be
 *                 said is given, not charged
 *   insufficient  the record could not support an answer; not charged
 *   failed        the verifier found a problem; answer withheld, not charged
 */
import type { AnswerBody } from "./compose";
import type { Verification } from "./verify";

export type AnswerStatus = "answered" | "limited" | "insufficient" | "failed";

export interface Quality {
  status: AnswerStatus;
  grounded: boolean;
  evidence: number;
  /** Cites something beyond the bare record: a sentence, a change, a linked record or a lookup. */
  projectSpecific: boolean;
  hasNext: boolean;
  hasUncertainty: boolean;
  /** Share of evidence not cited by this organization's previous answer to the same question type (null: first answer). */
  novelty: number | null;
  problems: string[];
}

export function qualityGate(body: AnswerBody, v: Verification, primaryKey: string, prior: AnswerBody | null): Quality {
  const keys = [...new Set(body.evidence.map((e) => e.key))];
  const projectSpecific = keys.some((k) => k !== primaryKey);
  const priorKeys = new Set(prior?.evidence.map((e) => e.key) ?? []);
  const novelty = prior ? (keys.length ? keys.filter((k) => !priorKeys.has(k)).length / keys.length : 0) : null;
  const problems = [...v.problems];
  if (!body.next) problems.push("no next action");
  let status: AnswerStatus;
  if (!v.ok) status = "failed";
  else if (body.insufficient) status = "insufficient";
  else if (body.limitations.length) status = "limited";
  else if (!body.next || body.direct.length < 20) status = "insufficient";
  else status = "answered";
  return { status, grounded: v.ok, evidence: keys.length, projectSpecific, hasNext: !!body.next, hasUncertainty: body.uncertainty.length > 0, novelty, problems };
}
