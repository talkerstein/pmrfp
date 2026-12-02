/**
 * The asker's context: what PMRFP already knows about their company, plus any
 * correction they typed for this question. Always shown back to them as
 * "assumptions used", and always scoped to their own organization.
 */
import type { D1Binding } from "@/lib/d1/contracts";
import { sha256, stableStringify } from "../util";

export interface AskContext {
  organizationId: string;
  companyName: string | null;
  organizationType: string | null;
  trades: string[];
  city: string | null;
  province: string | null;
  insured: string | null;
  wsib: string | null;
  employees: string | null;
  yearsInBusiness: number | null;
  /** Prime contractor or subcontractor for this project (asked, never assumed from size). */
  role: "prime" | "sub" | null;
  /** Which fields came from the profile vs the user's override. */
  provenance: Record<string, "profile" | "override" | "question">;
}

export interface ContextOverride {
  trades?: string[];
  role?: "prime" | "sub" | null;
}

export async function loadOrgContext(db: D1Binding, organizationId: string): Promise<AskContext> {
  const org = await db
    .prepare(`SELECT name, organization_type, city, province, insurance_status, wsib_status, employee_count_range, years_in_business
      FROM organizations WHERE id=?`)
    .bind(organizationId)
    .first<Record<string, string | number | null>>();
  const { results } = await db
    .prepare(`SELECT t.slug FROM organization_categories oc JOIN trade_categories t ON t.id=oc.category_id WHERE oc.organization_id=? ORDER BY t.slug`)
    .bind(organizationId)
    .all<{ slug: string }>();
  const provenance: AskContext["provenance"] = {};
  const trades = results.map((r) => r.slug);
  if (trades.length) provenance.trades = "profile";
  for (const k of ["city", "insured", "wsib", "employees", "yearsInBusiness"]) provenance[k] = "profile";
  return {
    organizationId,
    companyName: (org?.name as string) ?? null,
    organizationType: (org?.organization_type as string) ?? null,
    trades,
    city: (org?.city as string) ?? null,
    province: (org?.province as string) ?? null,
    insured: (org?.insurance_status as string) ?? null,
    wsib: (org?.wsib_status as string) ?? null,
    employees: (org?.employee_count_range as string) ?? null,
    yearsInBusiness: org?.years_in_business == null ? null : Number(org.years_in_business),
    role: null,
    provenance,
  };
}

export function applyOverride(ctx: AskContext, override: ContextOverride | undefined, fromQuestion: { trades: string[]; role: "prime" | "sub" | null }): AskContext {
  const out = { ...ctx, provenance: { ...ctx.provenance } };
  if (fromQuestion.trades.length) {
    out.trades = fromQuestion.trades;
    out.provenance.trades = "question";
  }
  if (fromQuestion.role) {
    out.role = fromQuestion.role;
    out.provenance.role = "question";
  }
  if (override?.trades?.length) {
    out.trades = override.trades;
    out.provenance.trades = "override";
  }
  if (override?.role) {
    out.role = override.role;
    out.provenance.role = "override";
  }
  return out;
}

/** The parts of the context that can change an answer; part of the cache key. */
export function contextHash(ctx: AskContext): string {
  return sha256(stableStringify({ o: ctx.organizationId, t: [...ctx.trades].sort(), r: ctx.role, i: ctx.insured, w: ctx.wsib, e: ctx.employees, c: ctx.city }));
}

/** Plain-language list of assumptions shown under every answer. */
export function assumptionsOf(ctx: AskContext): { label: string; value: string; source: string }[] {
  const src = (k: string) => ({ profile: "from your company profile", override: "you set this", question: "from your question" })[ctx.provenance[k] ?? "profile"] ?? "from your company profile";
  return [
    { label: "Your trades", value: ctx.trades.length ? ctx.trades.join(", ") : "not set", source: src("trades") },
    { label: "Your role on this project", value: ctx.role === "prime" ? "bidding directly" : ctx.role === "sub" ? "as a subcontractor or supplier" : "not set", source: src("role") },
    { label: "Insurance on file", value: ctx.insured ?? "not set", source: src("insured") },
    { label: "WSIB on file", value: ctx.wsib ?? "not set", source: src("wsib") },
  ];
}
