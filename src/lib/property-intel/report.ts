/**
 * PROPERTY INTEL: the permit-history report for one address. Pure: it takes
 * the rows already fetched and returns the report, so every rule below is
 * unit tested on recorded City data (test/unit/property-intel/report.test.ts).
 *
 * Grounding rule: every finding names the evidence ids (permit or
 * application rows) it was built from. A finding with no evidence is never
 * produced, and wording never goes past the City's own fields:
 *   - "closed" is the City's status, not proof that final inspection passed;
 *   - a declared construction value is the applicant's estimate on the form,
 *     not a contract price;
 *   - no permits since 2017 is not proof that no work was done.
 * Findings are codes plus parameters; the page words them in en/fr/es.
 */
import type { AddressParseError, ParsedAddress } from "./address";
import { dedupePermits, toApplication, toPermit, type ApplicationRecord, type MatchMethod, type PermitRecord } from "./normalize";
import type { AddressPoint, Resolution } from "./resolve";
import type { TradeSignal } from "./trades";
import { TORONTO_ATTRIBUTION, TORONTO_LICENCE, TORONTO_LICENCE_URL, TORONTO_SOURCES, type TorontoSourceId } from "./toronto/sources";

type Row = Record<string, unknown>;

export interface SourceCheck {
  id: TorontoSourceId;
  ok: boolean;
  /** Rows this lookup received from the source (after the per-call cap). */
  rows: number;
  /** Rows the source said matched (CKAN `total`), summed over the calls. */
  total: number;
  truncated: boolean;
  ms: number;
  calls: number;
  error: string | null;
}

export interface Project {
  /** City application number shared by the job's permits ("26 234799"). */
  key: string;
  lead: PermitRecord;
  permits: PermitRecord[];
  open: boolean;
  firstDate: string | null;
  lastDate: string | null;
  /** Largest declared value among the job's permits (sub-permits often repeat it or hold a placeholder). */
  valueCad: number | null;
  unitsCreated: number | null;
  trades: TradeSignal[];
}

export type FindingCode =
  | "open_permits"
  | "new_build"
  | "demolition"
  | "units_created"
  | "added_unit"
  | "large_value"
  | "builder_named"
  | "planning_open"
  | "refused"
  | "q_dormant"
  | "q_pending_cancellation"
  | "q_long_open"
  | "q_long_open_more"
  | "q_open_at_sale"
  | "q_no_permits";

export interface Finding {
  code: FindingCode;
  kind: "fact" | "question";
  params: Record<string, string | number>;
  /** Evidence ids (`source:_id`), never empty. */
  evidence: string[];
}

export type GapCode = "cleared_before_2017" | "no_inspection_results" | "applications_by_street" | "street_match_only" | "source_failed" | "truncated";

export interface Gap {
  code: GapCode;
  source?: TorontoSourceId;
}

export interface Summary {
  permits: number;
  projects: number;
  openPermits: number;
  openProjects: number;
  firstApplied: string | null;
  lastActivity: string | null;
  declaredValueCad: number | null;
  unitsCreated: number;
  /** Trade slug -> projects it shows up in (explicit or inferred). */
  trades: { slug: string; projects: number; explicit: boolean }[];
  builders: string[];
  buildersWithheld: number;
  applications: number;
  openApplications: number;
}

export interface PropertyReport {
  version: 1;
  query: string;
  parsed: ParsedAddress | null;
  parseError: AddressParseError | null;
  resolution: Resolution | { status: "error"; message: string } | { status: "skipped" };
  sources: SourceCheck[];
  permits: PermitRecord[];
  projects: Project[];
  applications: ApplicationRecord[];
  summary: Summary;
  findings: Finding[];
  gaps: Gap[];
  generatedAt: string;
  attribution: { text: string; licence: string; licenceUrl: string; datasets: { label: string; url: string }[] };
}

export interface PermitBatch {
  source: "toronto-permits-active" | "toronto-permits-cleared";
  match: MatchMethod;
  rows: Row[];
}

const maxDate = (ds: (string | null)[]) => ds.filter((d): d is string => !!d).sort().at(-1) ?? null;
const minDate = (ds: (string | null)[]) => ds.filter((d): d is string => !!d).sort()[0] ?? null;
const permitLast = (p: PermitRecord) => maxDate([p.appliedOn, p.issuedOn, p.completedOn]);

const TRADE_PERMIT = /^(plumbing|mechanical|drain|fire\/security|demolition)/i;

/** The permit that names the job: the building permit (BLD) when there is one, its latest revision. */
function leadOf(ps: PermitRecord[]): PermitRecord {
  const rank = (p: PermitRecord) => (/\sBLD$/.test(p.permitNum) ? 0 : p.permitType && !TRADE_PERMIT.test(p.permitType) ? 1 : 2);
  return [...ps].sort((a, b) => rank(a) - rank(b) || (b.estCostCad ?? 0) - (a.estCostCad ?? 0) || b.revision.localeCompare(a.revision) || a.permitNum.localeCompare(b.permitNum))[0];
}

export function groupProjects(permits: PermitRecord[]): Project[] {
  const by = new Map<string, PermitRecord[]>();
  for (const p of permits) by.set(p.projectKey, [...(by.get(p.projectKey) ?? []), p]);
  const out: Project[] = [];
  for (const [key, ps] of by) {
    const sorted = [...ps].sort((a, b) => a.permitNum.localeCompare(b.permitNum) || a.revision.localeCompare(b.revision));
    const trades = new Map<string, TradeSignal>();
    for (const p of sorted)
      for (const t of p.trades) {
        const had = trades.get(t.slug);
        if (!had || (had.basis === "inferred" && t.basis === "explicit")) trades.set(t.slug, t);
      }
    const values = sorted.map((p) => p.estCostCad).filter((v): v is number => v != null);
    const units = sorted.map((p) => p.unitsCreated).filter((v): v is number => v != null);
    out.push({
      key,
      lead: leadOf(sorted),
      permits: sorted,
      open: sorted.some((p) => p.open),
      firstDate: minDate(sorted.map((p) => p.appliedOn ?? p.issuedOn)),
      lastDate: maxDate(sorted.map(permitLast)),
      valueCad: values.length ? Math.max(...values) : null,
      unitsCreated: units.length ? Math.max(...units) : null,
      trades: [...trades.values()].sort((a, b) => (a.basis === b.basis ? a.slug.localeCompare(b.slug) : a.basis === "explicit" ? -1 : 1)),
    });
  }
  return out.sort((a, b) => (b.lastDate ?? "").localeCompare(a.lastDate ?? "") || b.key.localeCompare(a.key));
}

/** Development applications filed at the same street address (street type and direction must agree when known). */
export function filterApplications(rows: Row[], f: { STREET_TYPE?: string; STREET_DIRECTION?: string }): ApplicationRecord[] {
  const norm = (v: unknown) => String(v ?? "").trim().toUpperCase();
  return rows
    .filter((r) => !f.STREET_TYPE || !norm(r.STREET_TYPE) || norm(r.STREET_TYPE) === f.STREET_TYPE)
    .filter((r) => !f.STREET_DIRECTION || !norm(r.STREET_DIRECTION) || norm(r.STREET_DIRECTION) === f.STREET_DIRECTION)
    .map(toApplication)
    .filter((a): a is ApplicationRecord => a != null)
    .sort((a, b) => (b.submittedOn ?? "").localeCompare(a.submittedOn ?? ""));
}

const LONG_OPEN_MAX = 5;
const yearsBetween = (from: string, now: Date) => (now.getTime() - Date.parse(`${from}T00:00:00Z`)) / (365.25 * 86_400_000);

export function findingsFor(projects: Project[], applications: ApplicationRecord[], now: Date, resolvedSomething: boolean): Finding[] {
  const out: Finding[] = [];
  const permits = projects.flatMap((p) => p.permits);
  const ev = (ps: PermitRecord[]) => ps.map((p) => p.evidenceId);

  const open = projects.filter((p) => p.open);
  if (open.length) {
    const ps = open.flatMap((p) => p.permits.filter((x) => x.open));
    out.push({ code: "open_permits", kind: "fact", params: { n: ps.length, projects: open.length }, evidence: ev(ps) });
    out.push({ code: "q_open_at_sale", kind: "question", params: { n: ps.length }, evidence: ev(ps) });
  }

  for (const pr of projects) {
    const lead = pr.lead;
    const work = `${lead.permitType ?? ""} ${lead.work ?? ""}`;
    if (/new (?:houses|building)/i.test(work) && pr.firstDate && yearsBetween(pr.firstDate, now) <= 5) {
      out.push({ code: "new_build", kind: "fact", params: { permit: lead.permitNum, date: pr.firstDate }, evidence: [lead.evidenceId] });
    }
  }
  // One line for every job declared at $1M or more (a tower can have dozens): the count and the largest.
  const large = projects
    .filter((pr) => pr.valueCad != null && pr.valueCad >= 1_000_000)
    .map((pr) => ({ pr, p: pr.permits.find((x) => x.estCostCad === pr.valueCad) ?? pr.lead }))
    .sort((a, b) => (b.pr.valueCad ?? 0) - (a.pr.valueCad ?? 0));
  if (large.length) {
    out.push({ code: "large_value", kind: "fact", params: { n: large.length, permit: large[0].p.permitNum, value: large[0].pr.valueCad as number }, evidence: large.map((x) => x.p.evidenceId) });
  }

  const dem = permits.filter((p) => /^demolition/i.test(p.permitType ?? "") || /^demolition$/i.test(p.work ?? ""));
  for (const p of dem) out.push({ code: "demolition", kind: "fact", params: { permit: p.permitNum, date: p.issuedOn ?? p.appliedOn ?? "" }, evidence: [p.evidenceId] });

  const unitProjects = projects.filter((p) => (p.unitsCreated ?? 0) > 0);
  if (unitProjects.length) {
    const n = unitProjects.reduce((s, p) => s + (p.unitsCreated ?? 0), 0);
    const leads = unitProjects.map((p) => p.permits.find((x) => (x.unitsCreated ?? 0) > 0) ?? p.lead);
    out.push({ code: "units_created", kind: "fact", params: { n }, evidence: ev(leads) });
  }

  const added = permits.filter((p) => /\b(?:second(?:ary)? (?:suite|unit)|laneway suite|garden suite|additional (?:residential|dwelling) unit)/i.test(p.description ?? ""));
  if (added.length) out.push({ code: "added_unit", kind: "fact", params: { permit: added[0].permitNum, n: added.length }, evidence: ev(added) });

  const byBuilder = new Map<string, PermitRecord[]>();
  for (const p of permits) if (p.builder) byBuilder.set(p.builder, [...(byBuilder.get(p.builder) ?? []), p]);
  for (const [builder, ps] of byBuilder) out.push({ code: "builder_named", kind: "fact", params: { builder, n: ps.length }, evidence: ev(ps) });

  for (const p of permits.filter((x) => x.stage === "refused")) out.push({ code: "refused", kind: "fact", params: { permit: p.permitNum }, evidence: [p.evidenceId] });
  for (const p of permits.filter((x) => x.stage === "dormant")) out.push({ code: "q_dormant", kind: "question", params: { permit: p.permitNum }, evidence: [p.evidenceId] });
  for (const p of permits.filter((x) => x.stage === "pending_cancellation"))
    out.push({ code: "q_pending_cancellation", kind: "question", params: { permit: p.permitNum }, evidence: [p.evidenceId] });
  // Issued 3+ years ago and still open: one question per job (its oldest such permit, every revision as
  // evidence), oldest first, at most LONG_OPEN_MAX; the rest are counted in one more question.
  const longOpen = projects
    .map((pr) => {
      const ps = pr.permits.filter((x) => (x.stage === "issued" || x.stage === "inspection") && x.issuedOn && yearsBetween(x.issuedOn, now) >= 3);
      if (!ps.length) return null;
      const oldest = [...ps].sort((a, b) => (a.issuedOn as string).localeCompare(b.issuedOn as string))[0];
      return { oldest, evidence: ps.map((x) => x.evidenceId) };
    })
    .filter((x): x is { oldest: PermitRecord; evidence: string[] } => x != null)
    .sort((a, b) => (a.oldest.issuedOn as string).localeCompare(b.oldest.issuedOn as string));
  for (const x of longOpen.slice(0, LONG_OPEN_MAX)) {
    out.push({ code: "q_long_open", kind: "question", params: { permit: x.oldest.permitNum, years: Math.floor(yearsBetween(x.oldest.issuedOn as string, now)) }, evidence: x.evidence });
  }
  if (longOpen.length > LONG_OPEN_MAX) {
    const rest = longOpen.slice(LONG_OPEN_MAX);
    out.push({ code: "q_long_open_more", kind: "question", params: { n: rest.length }, evidence: rest.flatMap((x) => x.evidence) });
  }

  const openApps = applications.filter((a) => a.open);
  if (openApps.length) out.push({ code: "planning_open", kind: "fact", params: { n: openApps.length }, evidence: openApps.map((a) => a.evidenceId) });

  if (resolvedSomething && !permits.length) {
    // Evidence for an absence is the address point we checked (the report adds it).
    out.push({ code: "q_no_permits", kind: "question", params: {}, evidence: [] });
  }
  return out;
}

export interface BuildInput {
  query: string;
  parsed: ParsedAddress | null;
  parseError?: AddressParseError | null;
  resolution: PropertyReport["resolution"];
  sources: SourceCheck[];
  permitBatches: PermitBatch[];
  applicationRows: Row[];
  applicationFilter: { STREET_TYPE?: string; STREET_DIRECTION?: string };
  now: Date;
}

export function buildReport(i: BuildInput): PropertyReport {
  const permits = dedupePermits(i.permitBatches.flatMap((b) => b.rows.map((r) => toPermit(r, b.source, b.match)).filter((p): p is PermitRecord => p != null)));
  const projects = groupProjects(permits);
  const applications = filterApplications(i.applicationRows, i.applicationFilter);
  const resolvedPoints: AddressPoint[] = i.resolution.status === "resolved" ? i.resolution.points : [];
  const resolvedSomething = i.resolution.status === "resolved" || i.resolution.status === "not_found";
  const findings = findingsFor(projects, applications, i.now, resolvedSomething).map((f) =>
    f.code === "q_no_permits" ? { ...f, evidence: resolvedPoints.length ? resolvedPoints.map((p) => p.evidenceId) : i.sources.filter((s) => s.ok).map((s) => `${s.id}:query`) } : f,
  );
  // An absence with no source that actually answered is not a finding.
  const grounded = findings.filter((f) => f.evidence.length > 0);

  const gaps: Gap[] = [{ code: "cleared_before_2017" }, { code: "no_inspection_results" }];
  if (applications.length || i.applicationRows.length) gaps.push({ code: "applications_by_street" });
  if (i.resolution.status === "not_found" && permits.length) gaps.push({ code: "street_match_only" });
  for (const s of i.sources) {
    if (!s.ok) gaps.push({ code: "source_failed", source: s.id });
    else if (s.truncated) gaps.push({ code: "truncated", source: s.id });
  }

  const tradeCount = new Map<string, { projects: number; explicit: boolean }>();
  for (const p of projects)
    for (const t of p.trades) {
      const had = tradeCount.get(t.slug) ?? { projects: 0, explicit: false };
      tradeCount.set(t.slug, { projects: had.projects + 1, explicit: had.explicit || t.basis === "explicit" });
    }
  const values = projects.map((p) => p.valueCad).filter((v): v is number => v != null);

  return {
    version: 1,
    query: i.query,
    parsed: i.parsed,
    parseError: i.parseError ?? null,
    resolution: i.resolution,
    sources: i.sources,
    permits,
    projects,
    applications,
    summary: {
      permits: permits.length,
      projects: projects.length,
      openPermits: permits.filter((p) => p.open).length,
      openProjects: projects.filter((p) => p.open).length,
      firstApplied: minDate(permits.map((p) => p.appliedOn)),
      lastActivity: maxDate(permits.map(permitLast)),
      declaredValueCad: values.length ? values.reduce((s, v) => s + v, 0) : null,
      unitsCreated: projects.reduce((s, p) => s + (p.unitsCreated ?? 0), 0),
      trades: [...tradeCount.entries()].map(([slug, v]) => ({ slug, ...v })).sort((a, b) => b.projects - a.projects || a.slug.localeCompare(b.slug)),
      builders: [...new Set(permits.map((p) => p.builder).filter((b): b is string => !!b))].sort(),
      buildersWithheld: new Set(permits.filter((p) => p.builderWithheld).map((p) => p.projectKey)).size,
      applications: applications.length,
      openApplications: applications.filter((a) => a.open).length,
    },
    findings: grounded,
    gaps,
    generatedAt: i.now.toISOString(),
    attribution: {
      text: TORONTO_ATTRIBUTION,
      licence: TORONTO_LICENCE,
      licenceUrl: TORONTO_LICENCE_URL,
      datasets: (["toronto-permits-active", "toronto-permits-cleared", "toronto-address-points", "toronto-dev-applications"] as const).map((id) => ({
        label: TORONTO_SOURCES[id].label,
        url: TORONTO_SOURCES[id].datasetUrl,
      })),
    },
  };
}
