/**
 * Everything one project page and one answer needs, read in one place:
 * the project, its records and links, the facts in the text, the change
 * history, the derived analysis, and an evidence registry every statement
 * points into. Read-only.
 */
import type { D1Binding } from "@/lib/d1/contracts";
import type { EvidenceRef, LinkRelation, LinkRole, ProjectEvent, ProjectRow, Stage, StoredRecord } from "./types";
import { extractFacts, type TextFacts } from "./normalize/text";
import type { AwardWinner } from "./normalize/toronto";
import { projectFromRow } from "./resolve";
import { readRecords, recordChanges, recordFromRow } from "./store";
import { loadBuyerHistory, loadComparables, loadWindowStats, type BuyerHistory, type Comparables, type WindowStats } from "./analysis";
import { sourceById } from "./sources/registry";
import { daysBetween, isDay } from "./util";

export interface DossierLink {
  role: LinkRole;
  relation: LinkRelation;
  method: string;
  evidence: Record<string, unknown>;
  record: StoredRecord;
}

export interface DossierChange {
  id: string;
  recordId: string;
  field: string;
  oldValue: string | null;
  newValue: string | null;
  material: boolean;
  observedAt: string;
}

export interface StageView {
  stage: Stage;
  /** Why this stage, in plain words, with the evidence keys. */
  reason: string;
  evidence: string[];
  daysLeft: number | null;
  anticipated: boolean;
}

export interface Dossier {
  project: ProjectRow;
  primary: StoredRecord;
  facts: TextFacts;
  stage: StageView;
  links: DossierLink[];
  awards: DossierLink[];
  prequalification: DossierLink[];
  related: DossierLink[];
  changes: DossierChange[];
  events: ProjectEvent[];
  buyer: BuyerHistory | null;
  comparables: Comparables | null;
  window: WindowStats;
  trades: string[];
  evidence: Record<string, EvidenceRef>;
  today: string;
}

export const recordKey = (id: string) => `R:${id}`;
export const sentenceKey = (id: string, i: number) => `S:${id}:${i}`;
export const changeKey = (id: string) => `C:${id}`;

export function stageOf(primary: StoredRecord, awards: DossierLink[], today: string): StageView {
  const key = recordKey(primary.id);
  const confirmed = awards.filter((a) => a.relation === "confirmed");
  const daysLeft = isDay(primary.closesOn) ? daysBetween(today, primary.closesOn) : null;
  if (confirmed.length) {
    const winners = confirmed.flatMap((a) => (a.record.fields.winners as AwardWinner[] | undefined) ?? []);
    const cancelled = winners.length > 0 && winners.every((w) => w.cancelledOn);
    return {
      stage: cancelled ? "cancelled" : "awarded",
      reason: cancelled ? "The City's award record shows every award line cancelled." : "The City has published an award under the same document number.",
      evidence: [key, ...confirmed.map((a) => recordKey(a.record.id))],
      daysLeft, anticipated: false,
    };
  }
  const own = primary.stage;
  if (own === "presolicitation") {
    return {
      stage: "presolicitation",
      reason: daysLeft != null && daysLeft < 0
        ? "Advance notice; the City's anticipated date has passed and no posting has replaced it in open data."
        : "Advance notice of an upcoming solicitation; dates are the City's estimate.",
      evidence: [key], daysLeft, anticipated: true,
    };
  }
  if (daysLeft != null && daysLeft < 0) {
    return {
      stage: "closed_pending_award",
      reason: "The submission deadline has passed and no award has been published in open data yet.",
      evidence: [key], daysLeft, anticipated: false,
    };
  }
  return {
    stage: own,
    reason: own === "prequalification" ? "Open call for suppliers to qualify for a roster or later bids." : "Open for bids until the submission deadline.",
    evidence: [key], daysLeft, anticipated: false,
  };
}

type Row = Record<string, string | number | null>;

export async function projectBySlug(db: D1Binding, slug: string): Promise<ProjectRow | null> {
  const row = await db.prepare("SELECT * FROM intel_projects WHERE slug=?").bind(slug).first<Row>();
  return row ? projectFromRow(row) : null;
}

export async function projectById(db: D1Binding, id: string): Promise<ProjectRow | null> {
  const row = await db.prepare("SELECT * FROM intel_projects WHERE id=?").bind(id).first<Row>();
  return row ? projectFromRow(row) : null;
}

export async function loadDossier(db: D1Binding, project: ProjectRow, today: string): Promise<Dossier | null> {
  const { results: linkRows } = await db
    .prepare("SELECT record_id, role, relation, method, evidence FROM intel_project_links WHERE project_id=? AND relation<>'rejected'")
    .bind(project.id)
    .all<{ record_id: string; role: LinkRole; relation: LinkRelation; method: string; evidence: string }>();
  const records = new Map((await readRecords(db, [project.primaryRecordId, ...linkRows.map((l) => l.record_id)])).map((r) => [r.id, r]));
  const primary = records.get(project.primaryRecordId);
  if (!primary) return null;
  const links: DossierLink[] = linkRows
    .filter((l) => l.role !== "primary" && records.has(l.record_id))
    .map((l) => ({ role: l.role, relation: l.relation, method: l.method, evidence: JSON.parse(l.evidence || "{}"), record: records.get(l.record_id)! }));
  const facts = extractFacts(String(primary.fields.description ?? ""));
  const trades = [...new Set(facts.trades.map((t) => t.value))];
  const awards = links.filter((l) => l.role === "award");
  const changeRows = await recordChanges(db, [primary.id, ...links.map((l) => l.record.id)]);
  const { results: eventRows } = await db
    .prepare("SELECT * FROM intel_project_events WHERE project_id=? ORDER BY version DESC, created_at DESC LIMIT 50")
    .bind(project.id)
    .all<Row>();
  const [buyer, comparables, window] = await Promise.all([
    loadBuyerHistory(db, primary, today),
    loadComparables(db, primary, trades, today),
    loadWindowStats(db, primary),
  ]);

  const evidence: Record<string, EvidenceRef> = {};
  const src = (id: string) => sourceById(id);
  const addRecord = (r: StoredRecord) => {
    const s = src(r.sourceId);
    evidence[recordKey(r.id)] = {
      key: recordKey(r.id), kind: r.kind === "award" ? "award" : "record", recordId: r.id, sourceId: r.sourceId,
      label: `${s?.name ?? r.sourceId} · document ${r.reference ?? r.nativeId}`, url: s?.url, observedAt: r.lastSeenAt,
    };
  };
  addRecord(primary);
  links.forEach((l) => addRecord(l.record));
  for (const seg of facts.segments) {
    evidence[sentenceKey(primary.id, seg.i)] = {
      key: sentenceKey(primary.id, seg.i), kind: "sentence", recordId: primary.id, sourceId: primary.sourceId,
      label: `Description, sentence ${seg.i + 1}`, quote: seg.text.length > 400 ? `${seg.text.slice(0, 399)}…` : seg.text,
      url: src(primary.sourceId)?.url, observedAt: primary.lastSeenAt,
    };
  }
  const changes: DossierChange[] = changeRows.map((c) => ({
    id: c.id, recordId: c.record_id, field: c.field, oldValue: c.old_value, newValue: c.new_value, material: c.material === 1, observedAt: c.observed_at,
  }));
  for (const c of changes) {
    evidence[changeKey(c.id)] = {
      key: changeKey(c.id), kind: "change", recordId: c.recordId, label: `Change to ${c.field} seen ${c.observedAt.slice(0, 10)}`,
      quote: `${c.oldValue ?? "none"} → ${c.newValue ?? "none"}`.slice(0, 400), observedAt: c.observedAt,
    };
  }
  for (const id of [...(buyer?.recordIds ?? []), ...(comparables?.recordIds ?? [])]) {
    if (!evidence[recordKey(id)]) evidence[recordKey(id)] = { key: recordKey(id), kind: "award", recordId: id, sourceId: "toronto-bids-awards", label: "Toronto Bids Awarded Contracts", url: src("toronto-bids-awards")?.url };
  }

  return {
    project, primary, facts, stage: stageOf(primary, awards, today), links, awards,
    prequalification: links.filter((l) => l.role === "prequalification"),
    related: links.filter((l) => l.role === "related_solicitation"),
    changes,
    events: eventRows.map((e) => ({
      id: String(e.id), projectId: String(e.project_id), version: Number(e.version), kind: e.kind as ProjectEvent["kind"],
      material: Number(e.material) === 1, summary: String(e.summary), detail: JSON.parse(String(e.detail ?? "{}")), createdAt: String(e.created_at),
    })),
    buyer, comparables, window, trades, evidence, today,
  };
}

/* ------------------------------------------------------------ list */

export interface ProjectListItem {
  slug: string;
  title: string;
  reference: string | null;
  division: string | null;
  rfxType: string | null;
  category: string | null;
  closesOn: string | null;
  publishedOn: string | null;
  stage: Stage;
  awarded: boolean;
  missing: boolean;
  version: number;
}

export async function listProjects(
  db: D1Binding,
  opts: { today: string; view: "open" | "recent" | "awarded"; q?: string; limit?: number },
): Promise<ProjectListItem[]> {
  const where =
    opts.view === "open"
      ? "r.closes_on >= ?"
      : opts.view === "awarded"
        ? "EXISTS (SELECT 1 FROM intel_project_links l WHERE l.project_id=p.id AND l.role='award' AND l.relation='confirmed') AND r.closes_on >= ?"
        : "r.closes_on < ?";
  const params: (string | number)[] = [opts.view === "awarded" ? `${Number(opts.today.slice(0, 4)) - 2}${opts.today.slice(4)}` : opts.today];
  let search = "";
  if (opts.q && opts.q.trim().length >= 2) {
    search = " AND (p.title LIKE ? ESCAPE '\\' OR r.reference = ?)";
    const q = opts.q.trim().slice(0, 80).replace(/[\\%_]/g, (m) => `\\${m}`);
    params.push(`%${q}%`, opts.q.trim());
  }
  const order = opts.view === "open" ? "r.closes_on ASC" : "r.closes_on DESC";
  const { results } = await db
    .prepare(`SELECT p.slug, p.title, p.version, r.reference, r.category, r.closes_on, r.published_on, r.stage, r.missing_since,
        json_extract(r.fields,'$.divisions[0]') AS division, json_extract(r.fields,'$.rfx_type') AS rfx_type,
        EXISTS (SELECT 1 FROM intel_project_links l WHERE l.project_id=p.id AND l.role='award' AND l.relation='confirmed') AS awarded
      FROM intel_projects p JOIN intel_records r ON r.id=p.primary_record_id
      WHERE ${where}${search} ORDER BY ${order} LIMIT ?`)
    .bind(...params, Math.min(opts.limit ?? 60, 200))
    .all<Row>();
  return results.map((r) => {
    const awarded = Number(r.awarded) === 1;
    const closes = (r.closes_on as string) ?? null;
    const stage = awarded ? "awarded" : r.stage === "presolicitation" ? "presolicitation" : closes && closes < opts.today ? "closed_pending_award" : (r.stage as Stage);
    return {
      slug: String(r.slug), title: String(r.title), reference: (r.reference as string) ?? null, division: (r.division as string) ?? null,
      rfxType: (r.rfx_type as string) ?? null, category: (r.category as string) ?? null, closesOn: closes, publishedOn: (r.published_on as string) ?? null,
      stage, awarded, missing: !!r.missing_since, version: Number(r.version),
    };
  });
}

export async function recordByNative(db: D1Binding, sourceId: string, nativeId: string): Promise<StoredRecord | null> {
  const row = await db.prepare("SELECT * FROM intel_records WHERE source_id=? AND native_id=?").bind(sourceId, nativeId).first<Row>();
  return row ? recordFromRow(row) : null;
}
