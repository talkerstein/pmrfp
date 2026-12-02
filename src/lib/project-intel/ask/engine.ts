/**
 * "Ask about this project": the whole paid workflow in one call.
 *
 *   interpret -> context (own organization only) -> clarify if the answer
 *   depends on a trade we don't know -> reuse a fresh answer for the same
 *   organization, project version, intent and context -> check the allowance
 *   -> bounded research -> answer -> verify -> quality gate -> record
 *
 * Answers are stored in intel_answers and NEVER read back as source facts:
 * the dossier is built only from collected records. Cache reuse is scoped to
 * one organization, so one company's context, trades or questions never reach
 * another's answer. Everything an answer says is built from public City
 * records anyone can read; paying for the analysis does not make them
 * exclusive.
 */
import type { D1Binding } from "@/lib/d1/contracts";
import type { lookupProperty } from "@/lib/property-intel/lookup";
import type { EvidenceRef } from "../types";
import { loadDossier, projectBySlug, recordKey, type Dossier } from "../dossier";
import { writeBatches } from "../store";
import { newId, sha256, stableStringify, torontoToday } from "../util";
import { tradeName } from "../insights";
import { interpret, NEEDS_TRADE, type Interpretation } from "./interpret";
import { applyOverride, assumptionsOf, contextHash, loadOrgContext, type AskContext, type ContextOverride } from "./context";
import { compose, type AnswerBody } from "./compose";
import { siteRecords, type SiteRecordsResult } from "./tools";
import { verifyAnswer, type Verification } from "./verify";
import { qualityGate, type AnswerStatus, type Quality } from "./quality";
import { allowanceFor, UNIT_COST, type Allowance, type AskPlan } from "./usage";

export const CACHE_DAYS = 30;
export const PUBLIC_BASIS = "Built from public City of Toronto records that anyone can read. PMRFP's analysis is yours; the records are not exclusive.";

export interface AskRequest {
  slug: string;
  question: string;
  userId: string;
  organizationId: string;
  plan: AskPlan;
  override?: ContextOverride;
  depth?: "standard" | "deep";
  now?: () => Date;
  lookup?: typeof lookupProperty;
  siteTimeLimitMs?: number;
}

export interface EvidenceView extends EvidenceRef {
  note: string;
}

export interface StoredAnswer {
  body: AnswerBody;
  evidence: EvidenceView[];
  basis: string;
  site: SiteRecordsResult | null;
}

export interface Clarification {
  question: string;
  options: { value: string; label: string }[];
}

export type AskOutcome =
  | { kind: "invalid"; reason: "question_too_short" | "question_too_long" }
  | { kind: "not_found" }
  | { kind: "not_entitled" }
  | { kind: "limit_reached"; allowance: Allowance }
  | {
      kind: "result";
      answerId: string;
      status: AnswerStatus | "needs_clarification";
      answer: StoredAnswer | null;
      interpretation: Interpretation;
      assumptions: ReturnType<typeof assumptionsOf>;
      clarification: Clarification | null;
      units: number;
      cached: boolean;
      allowance: Allowance;
      verification: Verification | null;
      quality: Quality | null;
      projectVersion: number;
    };

interface Step {
  tool: string;
  ms: number;
  ok: boolean;
  note?: string;
}

export function cacheKeyFor(projectId: string, version: number, intent: string, ctx: AskContext, depth: string): string {
  return sha256(stableStringify({ p: projectId, v: version, i: intent, c: contextHash(ctx), o: ctx.organizationId, d: depth }));
}

function resolveEvidence(body: AnswerBody, d: Dossier): EvidenceView[] {
  const lookups = new Map(body.lookups.map((l) => [l.key, l]));
  const seen = new Set<string>();
  const out: EvidenceView[] = [];
  for (const e of body.evidence) {
    if (seen.has(e.key)) continue;
    seen.add(e.key);
    const ref = d.evidence[e.key];
    if (ref) out.push({ ...ref, note: e.note });
    else {
      const l = lookups.get(e.key);
      if (l) out.push({ key: l.key, kind: "lookup", label: l.label, quote: l.quote, url: l.url, note: e.note });
    }
  }
  return out;
}

function clarificationFor(d: Dossier): Clarification {
  const named = d.trades.length ? d.trades : ["general-contracting", "electrical", "plumbing", "hvac", "roofing"];
  return {
    question: "Which trade would you do on this project? The answer depends on it, and your company profile doesn't list one.",
    options: named.slice(0, 8).map((t) => ({ value: t, label: tradeName(t) })),
  };
}

async function priorAnswer(db: D1Binding, organizationId: string, projectId: string, intent: string): Promise<AnswerBody | null> {
  const row = await db
    .prepare("SELECT answer FROM intel_answers WHERE organization_id=? AND project_id=? AND intent=? AND status='answered' ORDER BY created_at DESC LIMIT 1")
    .bind(organizationId, projectId, intent)
    .first<{ answer: string }>();
  if (!row) return null;
  try {
    return (JSON.parse(row.answer) as StoredAnswer).body ?? null;
  } catch {
    return null;
  }
}

async function cachedAnswer(db: D1Binding, organizationId: string, cacheKey: string, since: string) {
  return db
    .prepare(`SELECT id, answer, status, quality FROM intel_answers WHERE organization_id=? AND cache_key=? AND stale_at IS NULL
      AND status IN ('answered','limited') AND reused_answer_id IS NULL AND created_at>=? ORDER BY created_at DESC LIMIT 1`)
    .bind(organizationId, cacheKey, since)
    .first<{ id: string; answer: string; status: AnswerStatus; quality: string }>();
}

export async function ask(db: D1Binding, req: AskRequest): Promise<AskOutcome> {
  const started = Date.now();
  const nowDate = req.now?.() ?? new Date();
  const nowIso = nowDate.toISOString();
  const question = req.question.replace(/\s+/g, " ").trim();
  if (question.length < 3) return { kind: "invalid", reason: "question_too_short" };
  if (question.length > 500) return { kind: "invalid", reason: "question_too_long" };
  if (req.plan === "none") return { kind: "not_entitled" };

  const steps: Step[] = [];
  const step = async <T>(tool: string, fn: () => Promise<T> | T, note?: (v: T) => string): Promise<T> => {
    const t0 = Date.now();
    try {
      const v = await fn();
      steps.push({ tool, ms: Date.now() - t0, ok: true, note: note?.(v) });
      return v;
    } catch (e) {
      steps.push({ tool, ms: Date.now() - t0, ok: false, note: e instanceof Error ? e.message.slice(0, 200) : "error" });
      throw e;
    }
  };

  const interp = await step("interpret", () => interpret(question), (i) => `${i.intent} (${i.confidence})`);
  const project = await step("project", () => projectBySlug(db, req.slug));
  if (!project) return { kind: "not_found" };
  const today = torontoToday(nowDate);
  const d = await step("dossier", () => loadDossier(db, project, today), (x) => (x ? `${Object.keys(x.evidence).length} evidence items` : "missing"));
  if (!d) return { kind: "not_found" };
  const base = await step("company_context", () => loadOrgContext(db, req.organizationId));
  const ctx = applyOverride(base, req.override, { trades: interp.trades, role: interp.role });
  const assumptions = assumptionsOf(ctx);
  const depth: "standard" | "deep" = req.depth === "deep" || interp.wantsDeep || interp.intent === "site_records" ? "deep" : "standard";
  const cacheKey = cacheKeyFor(project.id, project.version, interp.intent, ctx, depth);
  let allowance = await allowanceFor(db, req.organizationId, req.plan, nowDate);

  const record = async (row: {
    status: AnswerStatus | "needs_clarification";
    answer: StoredAnswer | { clarification: Clarification };
    quality: Quality | Record<string, never>;
    depth: "cached" | "standard" | "deep";
    units: number;
    externalCalls: number;
    reusedId: string | null;
    verified: boolean;
  }) => {
    const id = newId();
    const answerJson = JSON.stringify(row.answer);
    await writeBatches(db, [
      db.prepare(`INSERT INTO intel_answers (id, organization_id, user_id, project_id, project_version, question, intent, interpretation, context,
          context_hash, cache_key, steps, answer, quality, status, research_depth, charged_units, provider_cost_micros, external_calls,
          reused_answer_id, duration_ms, created_at, verified_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,0,?,?,?,?,?)`)
        .bind(
          id, req.organizationId, req.userId, project.id, project.version, question, interp.intent, JSON.stringify(interp), JSON.stringify(ctx),
          contextHash(ctx), cacheKey, JSON.stringify(steps), answerJson.length > 60000 ? JSON.stringify({ truncated: true }) : answerJson,
          JSON.stringify(row.quality), row.status, row.depth, row.units, row.externalCalls, row.reusedId, Date.now() - started, nowIso,
          row.verified ? nowIso : null,
        ),
    ]);
    return id;
  };

  // Clarify before spending anything.
  if (NEEDS_TRADE.has(interp.intent) && !ctx.trades.length) {
    const clarification = clarificationFor(d);
    const answerId = await record({ status: "needs_clarification", answer: { clarification }, quality: {}, depth: "standard", units: 0, externalCalls: 0, reusedId: null, verified: false });
    return { kind: "result", answerId, status: "needs_clarification", answer: null, interpretation: interp, assumptions, clarification, units: 0, cached: false, allowance, verification: null, quality: null, projectVersion: project.version };
  }

  // Same organization, same project version, same question type and context: reuse, free.
  const since = new Date(nowDate.getTime() - CACHE_DAYS * 86_400_000).toISOString();
  const hit = await step("cache", () => cachedAnswer(db, req.organizationId, cacheKey, since), (h) => (h ? "hit" : "miss"));
  if (hit) {
    const stored = JSON.parse(hit.answer) as StoredAnswer;
    const quality = JSON.parse(hit.quality) as Quality;
    const answerId = await record({ status: hit.status, answer: stored, quality, depth: "cached", units: 0, externalCalls: 0, reusedId: hit.id, verified: true });
    return { kind: "result", answerId, status: hit.status, answer: stored, interpretation: interp, assumptions, clarification: null, units: 0, cached: true, allowance, verification: null, quality, projectVersion: project.version };
  }

  const cost = UNIT_COST[depth];
  if (allowance.remaining < cost) return { kind: "limit_reached", allowance };

  const wantsSite = d.facts.sites.length > 0 && (interp.intent === "site_records" || (depth === "deep" && (interp.intent === "worth_pursuing" || interp.intent === "win_chance")));
  const site = wantsSite
    ? await step("site_permits", () => siteRecords(d, { lookup: req.lookup, timeLimitMs: req.siteTimeLimitMs }), (s) => `${s.sites.length} sites, ${s.lookups.length} records`)
    : null;

  const body = await step("answer", () => compose(interp.intent, d, ctx, site));
  const verification = await step("verify", () => verifyAnswer(body, d), (v) => (v.ok ? "ok" : v.problems.join("; ").slice(0, 200)));
  const prior = await priorAnswer(db, req.organizationId, project.id, interp.intent);
  const quality = qualityGate(body, verification, recordKey(d.primary.id), prior);
  const units = quality.status === "answered" ? cost : 0;
  const stored: StoredAnswer = { body, evidence: resolveEvidence(body, d), basis: PUBLIC_BASIS, site };
  const answerId = await record({
    status: quality.status, answer: stored, quality, depth, units, externalCalls: site?.externalCalls ?? 0, reusedId: null, verified: verification.ok,
  });
  allowance = { ...allowance, used: allowance.used + units, remaining: Math.max(0, allowance.remaining - units) };
  return {
    kind: "result", answerId, status: quality.status,
    // A failed verification is never shown.
    answer: quality.status === "failed" ? null : stored,
    interpretation: interp, assumptions, clarification: null, units, cached: false, allowance, verification, quality, projectVersion: project.version,
  };
}

/** The organization's recent answers on one project (never another organization's). */
export async function answersForProject(db: D1Binding, organizationId: string, projectId: string, limit = 10) {
  const { results } = await db
    .prepare(`SELECT id, question, intent, status, project_version, research_depth, charged_units, created_at, stale_at, stale_reason, answer
      FROM intel_answers WHERE organization_id=? AND project_id=? AND status<>'needs_clarification' ORDER BY created_at DESC LIMIT ?`)
    .bind(organizationId, projectId, Math.min(limit, 50))
    .all<Record<string, string | number | null>>();
  return results.map((r) => {
    let answer: StoredAnswer | null = null;
    try {
      answer = r.status === "failed" ? null : (JSON.parse(String(r.answer)) as StoredAnswer);
    } catch {
      answer = null;
    }
    return {
      id: String(r.id), question: String(r.question), intent: String(r.intent), status: String(r.status) as AnswerStatus,
      projectVersion: Number(r.project_version), depth: String(r.research_depth), units: Number(r.charged_units), createdAt: String(r.created_at),
      stale: r.stale_at ? { at: String(r.stale_at), reason: (r.stale_reason as string) ?? null } : null,
      answer,
    };
  });
}
