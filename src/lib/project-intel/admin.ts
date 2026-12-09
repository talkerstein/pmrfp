/**
 * Admin read-outs for project intelligence: collection health, matching
 * conflicts to review, and Ask usage with the numbers that decide whether
 * paid research is worth it (cost per useful answer, failure and reuse rates).
 * Read-only.
 */
import type { D1Binding } from "@/lib/d1/contracts";

export interface AskUsageRow {
  organizationId: string;
  questions: number;
  answered: number;
  limited: number;
  insufficient: number;
  failed: number;
  clarifications: number;
  cached: number;
  units: number;
  externalCalls: number;
  useful: number;
  negative: number;
}

export interface IntelAdminSummary {
  records: { kind: string; n: number }[];
  projects: number;
  links: { role: string; relation: string; n: number }[];
  conflicts: { slug: string; title: string; reference: string | null; method: string }[];
  usage: AskUsageRow[];
  feedback: { label: string; n: number }[];
  totals: { questions: number; units: number; useful: number; failed: number; cached: number; costPerUseful: number | null };
}

export async function intelAdminSummary(db: D1Binding, sinceIso: string): Promise<IntelAdminSummary> {
  const [records, projects, links, conflicts, usage, feedback] = await Promise.all([
    db.prepare("SELECT kind, count(*) AS n FROM intel_records GROUP BY kind ORDER BY kind").all<{ kind: string; n: number }>(),
    db.prepare("SELECT count(*) AS n FROM intel_projects").first<{ n: number }>(),
    db.prepare("SELECT role, relation, count(*) AS n FROM intel_project_links WHERE role<>'primary' GROUP BY role, relation ORDER BY role, relation").all<{ role: string; relation: string; n: number }>(),
    db.prepare(`SELECT p.slug, p.title, r.reference, l.method FROM intel_project_links l JOIN intel_projects p ON p.id=l.project_id
        JOIN intel_records r ON r.id=l.record_id WHERE l.relation IN ('conflict','suggested') AND l.reviewed_at IS NULL ORDER BY p.updated_at DESC LIMIT 50`)
      .all<{ slug: string; title: string; reference: string | null; method: string }>(),
    db.prepare(`SELECT a.organization_id AS organizationId, count(*) AS questions,
          sum(a.status='answered') AS answered, sum(a.status='limited') AS limited, sum(a.status='insufficient') AS insufficient,
          sum(a.status='failed') AS failed, sum(a.status='needs_clarification') AS clarifications, sum(a.research_depth='cached') AS cached,
          sum(a.charged_units) AS units, sum(a.external_calls) AS externalCalls,
          (SELECT count(*) FROM intel_feedback f WHERE f.organization_id=a.organization_id AND f.created_at>=? AND f.label IN ('useful','helped_decide','qualified_opportunity')) AS useful,
          (SELECT count(*) FROM intel_feedback f WHERE f.organization_id=a.organization_id AND f.created_at>=? AND f.label IN ('incorrect','too_generic','outdated','missing_evidence','wrong_service_fit')) AS negative
        FROM intel_answers a WHERE a.created_at>=? GROUP BY a.organization_id ORDER BY units DESC, questions DESC LIMIT 200`)
      .bind(sinceIso, sinceIso, sinceIso)
      .all<AskUsageRow>(),
    db.prepare("SELECT label, count(*) AS n FROM intel_feedback WHERE created_at>=? GROUP BY label ORDER BY n DESC").bind(sinceIso).all<{ label: string; n: number }>(),
  ]);
  const rows = usage.results.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, k === "organizationId" ? v : Number(v ?? 0)])) as unknown as AskUsageRow);
  const sum = (k: keyof AskUsageRow) => rows.reduce((n, r) => n + Number(r[k]), 0);
  const useful = sum("useful");
  const units = sum("units");
  return {
    records: records.results.map((r) => ({ kind: r.kind, n: Number(r.n) })),
    projects: Number(projects?.n ?? 0),
    links: links.results.map((l) => ({ ...l, n: Number(l.n) })),
    conflicts: conflicts.results,
    usage: rows,
    feedback: feedback.results.map((f) => ({ label: f.label, n: Number(f.n) })),
    totals: { questions: sum("questions"), units, useful, failed: sum("failed"), cached: sum("cached"), costPerUseful: useful ? units / useful : null },
  };
}
