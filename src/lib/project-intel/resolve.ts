/**
 * Projects and the records that belong to them.
 *
 * Each solicitation is one project. Other records join it only on hard
 * evidence:
 *   - an award with the same City document number      -> award, confirmed
 *     (conflict instead when the two name different divisions)
 *   - a document number written in the solicitation text -> prequalification /
 *     related solicitation, confirmed, citing the sentence
 *   - a later solicitation that names this one's number   -> related, confirmed
 * Titles and names are never compared: two "Roof replacement" tenders stay two
 * projects. Site permits by address are shown live as *suggested* only.
 *
 * When the evidence behind a project changes, its version goes up, the change
 * is written as an event, saved answers are marked stale on material changes,
 * and each follower gets one notice per version.
 */
import type { D1Binding, D1Statement } from "@/lib/d1/contracts";
import { slugify } from "@/lib/tenders/shared";
import type { LinkRelation, LinkRole, ProjectEventKind, ProjectLink, ProjectRow, StoredRecord } from "./types";
import { extractFacts } from "./normalize/text";
import { readRecords, recordChanges, recordsByReference, recordsReferring, writeBatches } from "./store";
import { newId, sha256, stableStringify } from "./util";

export function projectSlug(record: Pick<StoredRecord, "title" | "reference" | "nativeId">): string {
  const base = slugify(record.title).slice(0, 90).replace(/-+$/, "") || "project";
  return `${base}-${record.reference ?? record.nativeId}`.slice(0, 160);
}

interface Candidate {
  record: StoredRecord;
  role: LinkRole;
  relation: LinkRelation;
  method: string;
  evidence: Record<string, unknown>;
}

function sentenceNaming(primary: StoredRecord, doc: string): string | null {
  const facts = extractFacts(String(primary.fields.description ?? ""));
  const ref = facts.referencedDocs.find((d) => d.value === doc);
  return ref ? facts.segments[ref.s]?.text ?? null : null;
}

export async function linkCandidates(db: D1Binding, primary: StoredRecord): Promise<Candidate[]> {
  const out: Candidate[] = [];
  const named = Array.isArray(primary.fields.referenced_docs) ? (primary.fields.referenced_docs as string[]) : [];
  const facts = extractFacts(String(primary.fields.description ?? ""));
  const refs = [primary.reference, ...named].filter((r): r is string => !!r);
  for (const r of await recordsByReference(db, refs)) {
    if (r.id === primary.id) continue;
    if (r.reference === primary.reference) {
      if (r.kind !== "award") continue;
      const disagree = primary.issuerKey && r.issuerKey && primary.issuerKey !== r.issuerKey;
      out.push({
        record: r,
        role: "award",
        relation: disagree ? "conflict" : "confirmed",
        method: "same_document_number",
        evidence: {
          document: primary.reference,
          ...(disagree ? { solicitationDivision: (primary.fields.divisions as string[])?.[0] ?? null, awardDivision: (r.fields.divisions as string[])?.[0] ?? null } : {}),
        },
      });
      continue;
    }
    const prequal = r.fields.rfx_type === "RFSQ" || !!facts.restrictedTo;
    out.push({
      record: r,
      role: prequal ? "prequalification" : "related_solicitation",
      relation: "confirmed",
      method: "document_number_in_text",
      evidence: { document: r.reference, sentence: sentenceNaming(primary, r.reference ?? "") },
    });
  }
  if (primary.reference) {
    for (const r of await recordsReferring(db, [primary.reference])) {
      if (r.id === primary.id || out.some((c) => c.record.id === r.id)) continue;
      out.push({
        record: r,
        role: "related_solicitation",
        relation: "confirmed",
        method: "named_by_later_document",
        evidence: { document: r.reference, names: primary.reference, sentence: sentenceNaming(r, primary.reference) },
      });
    }
  }
  return out;
}

export function versionHash(primary: StoredRecord, links: Candidate[]): string {
  return sha256(
    stableStringify({
      p: primary.contentHash,
      pm: !!primary.missingSince,
      l: links
        .map((l) => [l.role, l.record.id, l.relation, l.record.contentHash, !!l.record.missingSince])
        .sort((a, b) => String(a[1]).localeCompare(String(b[1])) || String(a[0]).localeCompare(String(b[0]))),
    }),
  );
}

type ProjectDbRow = Record<string, string | number | null>;
export function projectFromRow(r: ProjectDbRow): ProjectRow {
  return {
    id: String(r.id), slug: String(r.slug), primaryRecordId: String(r.primary_record_id), title: String(r.title),
    country: r.country as ProjectRow["country"], region: (r.region as string) ?? null, version: Number(r.version),
    versionHash: String(r.version_hash), createdAt: String(r.created_at), updatedAt: String(r.updated_at),
    lastMaterialChangeAt: (r.last_material_change_at as string) ?? null,
  };
}

interface PendingEvent {
  kind: ProjectEventKind;
  material: boolean;
  summary: string[];
  detail: Record<string, unknown>[];
}

const short = (v: string | null, n = 80) => (v == null ? "none" : v.length > n ? `${v.slice(0, n - 1)}…` : v);

/** Turn record changes and link changes into the events a reader sees. */
async function deriveEvents(
  db: D1Binding,
  primary: StoredRecord,
  project: ProjectRow,
  candidates: Candidate[],
  oldLinks: { record_id: string; role: string; relation: string }[],
): Promise<PendingEvent[]> {
  const events = new Map<ProjectEventKind, PendingEvent>();
  const add = (kind: ProjectEventKind, material: boolean, summary: string, detail: Record<string, unknown>) => {
    const e = events.get(kind) ?? { kind, material: false, summary: [], detail: [] };
    e.material ||= material;
    e.summary.push(summary);
    e.detail.push(detail);
    events.set(kind, e);
  };
  const ids = [primary.id, ...candidates.map((c) => c.record.id)];
  for (const c of await recordChanges(db, ids, project.updatedAt)) {
    const onPrimary = c.record_id === primary.id;
    const detail = { changeId: c.id, recordId: c.record_id, field: c.field, from: c.old_value, to: c.new_value };
    if (c.field === "closes_on" && onPrimary) add("deadline_changed", true, `Deadline moved from ${c.old_value ?? "none"} to ${c.new_value ?? "none"}`, detail);
    else if (c.field === "description" && onPrimary) {
      const before = extractFacts(c.old_value ?? "").restrictedTo;
      const after = extractFacts(c.new_value ?? "").restrictedTo;
      if (!!before !== !!after || stableStringify(before?.value ?? []) !== stableStringify(after?.value ?? [])) {
        add("qualification_changed", true, after ? `Bidding is now limited to ${after.value.length || "named"} prequalified firms` : "The prequalified-only restriction no longer appears", detail);
      } else add("scope_changed", true, "The published description changed", detail);
    } else if ((c.field === "rfx_type" || c.field === "notice_type" || c.field === "stage") && onPrimary) {
      add("status_changed", true, `${c.field.replace("_", " ")} changed from ${short(c.old_value)} to ${short(c.new_value)}`, detail);
    } else if (c.field === "winners" && !onPrimary) add("award_published", true, "The award record changed", detail);
  }
  const before = new Set(oldLinks.map((l) => `${l.record_id}:${l.role}`));
  for (const c of candidates) {
    if (before.has(`${c.record.id}:${c.role}`)) continue;
    if (c.role === "award") {
      const winners = Array.isArray(c.record.fields.winners) ? (c.record.fields.winners as unknown[]).length : 0;
      add("award_published", true, `Award published: ${winners} winning supplier${winners === 1 ? "" : "s"}${c.relation === "conflict" ? " (divisions disagree, under review)" : ""}`, { recordId: c.record.id, relation: c.relation });
    } else add("link_added", false, `Linked ${c.role.replace("_", " ")} ${c.record.reference ?? ""}`.trim(), { recordId: c.record.id, role: c.role });
  }
  const wasMissing = await db
    .prepare("SELECT kind FROM intel_project_events WHERE project_id=? AND kind IN ('record_missing','record_returned') ORDER BY version DESC, created_at DESC LIMIT 1")
    .bind(project.id)
    .first<{ kind: string }>();
  if (primary.missingSince && wasMissing?.kind !== "record_missing") {
    add("record_missing", false, "The City no longer lists this solicitation in its open data (usually it closed). Not treated as cancelled.", { since: primary.missingSince });
  } else if (!primary.missingSince && wasMissing?.kind === "record_missing") {
    add("record_returned", false, "The solicitation is listed again in the City's open data", {});
  }
  return [...events.values()];
}

const UUID_SQL =
  "lower(hex(randomblob(4)))||'-'||lower(hex(randomblob(2)))||'-4'||substr(lower(hex(randomblob(2))),2)||'-'||substr('89ab',1+(abs(random())%4),1)||substr(lower(hex(randomblob(2))),2)||'-'||lower(hex(randomblob(6)))";

/** Create or refresh the project whose primary record is `primary`. Returns true when the project changed. */
export async function upsertProject(db: D1Binding, primary: StoredRecord, now: Date): Promise<boolean> {
  if (primary.kind !== "opportunity") return false;
  const at = now.toISOString();
  const candidates = await linkCandidates(db, primary);
  const hash = versionHash(primary, candidates);
  const row = await db.prepare("SELECT * FROM intel_projects WHERE primary_record_id=?").bind(primary.id).first<ProjectDbRow>();
  const statements: D1Statement[] = [];
  const linkStatement = (projectId: string, c: Pick<ProjectLink, "recordId" | "role" | "relation" | "method" | "evidence">) =>
    db
      .prepare(`INSERT INTO intel_project_links (project_id,record_id,role,relation,method,evidence,created_at) VALUES (?,?,?,?,?,?,?)
        ON CONFLICT(project_id,record_id,role) DO UPDATE SET relation=excluded.relation, method=excluded.method, evidence=excluded.evidence
        WHERE intel_project_links.reviewed_at IS NULL`)
      .bind(projectId, c.recordId, c.role, c.relation, c.method, JSON.stringify(c.evidence), at);

  if (!row) {
    const id = newId();
    statements.push(
      db
        .prepare(`INSERT INTO intel_projects (id,slug,primary_record_id,title,country,region,version,version_hash,created_at,updated_at,last_material_change_at)
          VALUES (?,?,?,?,?,?,1,?,?,?,NULL) ON CONFLICT(primary_record_id) DO NOTHING`)
        .bind(id, projectSlug(primary), primary.id, primary.title, primary.country, "ON", hash, at, at),
      linkStatement(id, { recordId: primary.id, role: "primary", relation: "confirmed", method: "primary_record", evidence: { source: primary.sourceId, nativeId: primary.nativeId } }),
      ...candidates.map((c) => linkStatement(id, { recordId: c.record.id, role: c.role, relation: c.relation, method: c.method, evidence: c.evidence })),
      db
        .prepare(`INSERT INTO intel_project_events (id,project_id,version,kind,material,summary,detail,created_at) VALUES (?,?,1,'created',0,?,?,?)
          ON CONFLICT(project_id,version,kind) DO NOTHING`)
        .bind(newId(), id, "First seen in the City's open data", JSON.stringify({ recordId: primary.id, links: candidates.length }), at),
    );
    await writeBatches(db, statements);
    return true;
  }

  const project = projectFromRow(row);
  if (project.versionHash === hash && project.title === primary.title) return false;
  const { results: oldLinks } = await db
    .prepare("SELECT record_id, role, relation FROM intel_project_links WHERE project_id=?")
    .bind(project.id)
    .all<{ record_id: string; role: string; relation: string }>();
  const events = await deriveEvents(db, primary, project, candidates, oldLinks);
  const version = project.version + 1;
  const material = events.some((e) => e.material);
  statements.push(
    db
      .prepare(`UPDATE intel_projects SET title=?, version=?, version_hash=?, updated_at=?, last_material_change_at=coalesce(?, last_material_change_at)
        WHERE id=? AND version=?`)
      .bind(primary.title, version, hash, at, material ? at : null, project.id, project.version),
    ...candidates.map((c) => linkStatement(project.id, { recordId: c.record.id, role: c.role, relation: c.relation, method: c.method, evidence: c.evidence })),
  );
  const keep = new Set([`${primary.id}:primary`, ...candidates.map((c) => `${c.record.id}:${c.role}`)]);
  for (const l of oldLinks) {
    if (!keep.has(`${l.record_id}:${l.role}`)) {
      statements.push(
        db.prepare("DELETE FROM intel_project_links WHERE project_id=? AND record_id=? AND role=? AND reviewed_at IS NULL").bind(project.id, l.record_id, l.role),
      );
    }
  }
  for (const e of events) {
    statements.push(
      db
        .prepare(`INSERT INTO intel_project_events (id,project_id,version,kind,material,summary,detail,created_at) VALUES (?,?,?,?,?,?,?,?)
          ON CONFLICT(project_id,version,kind) DO NOTHING`)
        .bind(newId(), project.id, version, e.kind, e.material ? 1 : 0, e.summary.join("; ").slice(0, 500), JSON.stringify(e.detail).slice(0, 8000), at),
    );
  }
  if (material) {
    const reason = events.filter((e) => e.material).map((e) => e.summary[0]).join("; ").slice(0, 300);
    statements.push(
      db
        .prepare("UPDATE intel_answers SET stale_at=?, stale_reason=? WHERE project_id=? AND stale_at IS NULL AND project_version < ?")
        .bind(at, reason, project.id, version),
      db
        .prepare(`INSERT INTO notifications (id,user_id,type,title,message,link_url,created_at)
          SELECT ${UUID_SQL}, f.user_id, 'project_update', ?, ?, ?, ? FROM intel_follows f
          WHERE f.project_id=? AND f.last_seen_version < ? AND NOT EXISTS (
            SELECT 1 FROM notifications n WHERE n.user_id=f.user_id AND n.type='project_update' AND n.link_url=?)`)
        .bind(`Update: ${primary.title}`.slice(0, 200), reason, `/project-intel/${project.slug}?v=${version}`, at, project.id, version, `/project-intel/${project.slug}?v=${version}`),
    );
  }
  await writeBatches(db, statements);
  return true;
}

/** Refresh every project a set of changed records can affect. Returns how many projects changed. */
export async function refreshProjectsForRecords(db: D1Binding, recordIds: string[], now: Date): Promise<number> {
  const records = await readRecords(db, recordIds);
  const primaries = new Map<string, StoredRecord>();
  for (const r of records) if (r.kind === "opportunity") primaries.set(r.id, r);
  const refs = records.map((r) => r.reference).filter((r): r is string => !!r);
  if (refs.length) {
    for (const r of await recordsByReference(db, refs)) if (r.kind === "opportunity") primaries.set(r.id, r);
    for (const r of await recordsReferring(db, refs)) primaries.set(r.id, r);
  }
  let changed = 0;
  for (const p of primaries.values()) if (await upsertProject(db, p, now)) changed++;
  return changed;
}
