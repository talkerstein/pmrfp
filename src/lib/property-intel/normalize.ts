/**
 * PROPERTY INTEL: one City of Toronto datastore row -> one record we show.
 * Pure (test/unit/property-intel/normalize.test.ts).
 *
 * Privacy (docs/intelligence/DECISIONS.md, 2026-11-29):
 *   - BUILDER_NAME is shown only when businessOnly() says it is a business;
 *     otherwise we say a builder is named but withheld. 25% of the sampled
 *     active rows name a builder at all, and some are individuals.
 *   - The scope text is shown (it is the point of a permit history), with
 *     e-mail addresses and phone numbers removed and a 600-character cap.
 *   - Development-application planner contacts are never requested.
 * Dates keep their own meaning: applied, issued and completed are separate
 * fields and a blank stays blank.
 */
import { businessOnly } from "@/lib/open-data/business-name.mjs";
import { permitDate } from "@/lib/open-data/permits";
import { isOpenStage, stageOf, type Stage } from "./lifecycle";
import { tradeSignals, type TradeSignal } from "./trades";
import type { TorontoSourceId } from "./toronto/sources";

type Row = Record<string, unknown>;

export type MatchMethod = "geo_id" | "street_address";

export interface PermitRecord {
  /** `${source}:${_id}`: the evidence id every observation cites. */
  evidenceId: string;
  source: Extract<TorontoSourceId, "toronto-permits-active" | "toronto-permits-cleared">;
  permitNum: string;
  revision: string;
  /** "26 234799": the City's application number, shared by the building, plumbing, HVAC and drain permits of one job. */
  projectKey: string;
  permitType: string | null;
  structureType: string | null;
  work: string | null;
  statusNative: string | null;
  stage: Stage;
  open: boolean;
  appliedOn: string | null;
  issuedOn: string | null;
  completedOn: string | null;
  description: string | null;
  currentUse: string | null;
  proposedUse: string | null;
  unitsCreated: number | null;
  unitsLost: number | null;
  /** Declared construction value (City record); null when blank or 0. Never a contract budget. */
  estCostCad: number | null;
  builder: string | null;
  builderWithheld: boolean;
  /** "5 STRATHEDEN RD" exactly as the City filed it. */
  filedAddress: string;
  geoId: string | null;
  /** The route that found it, geo_id when any did (the City's own address id). */
  match: MatchMethod;
  /** Every route that found it (the benchmark measures what each adds). */
  matchedBy: MatchMethod[];
  trades: TradeSignal[];
  /** Also present in the other permit dataset (a permit moving from active to cleared between the two daily refreshes). */
  alsoIn: string | null;
}

export interface ApplicationRecord {
  evidenceId: string;
  source: "toronto-dev-applications";
  applicationNum: string;
  type: string | null;
  typeLabel: string;
  statusNative: string | null;
  open: boolean;
  submittedOn: string | null;
  description: string | null;
  url: string | null;
  filedAddress: string;
  match: "street_address";
}

const str = (v: unknown): string | null => {
  if (v == null) return null;
  const s = String(v).replace(/\s+/g, " ").trim();
  return s && s !== "None" && s !== "null" ? s : null;
};

const int = (v: unknown): number | null => {
  const s = str(v);
  if (s == null) return null;
  const n = Number(s.replace(/,/g, ""));
  return Number.isFinite(n) ? Math.round(n) : null;
};

/** Strip e-mail addresses and phone numbers from free text, cap the length. */
export function scrubText(v: unknown, max = 600): string | null {
  const s = str(v);
  if (!s) return null;
  const t = s
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, "[email removed]")
    .replace(/(?:\+?1[\s.-]?)?\(?\b\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/g, "[phone removed]");
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

export function projectKeyOf(permitNum: string): string {
  const m = permitNum.match(/^(\d{2}\s\d{5,6})\s+[A-Z0-9]{2,4}$/);
  return m ? m[1] : permitNum;
}

export function filedAddressOf(r: Row): string {
  return [str(r.STREET_NUM), str(r.STREET_NAME), str(r.STREET_TYPE), str(r.STREET_DIRECTION)].filter(Boolean).join(" ");
}

export function toPermit(r: Row, source: PermitRecord["source"], match: MatchMethod): PermitRecord | null {
  const permitNum = str(r.PERMIT_NUM);
  if (!permitNum) return null;
  const statusNative = str(r.STATUS);
  const stage = stageOf(statusNative);
  const rawBuilder = str(r.BUILDER_NAME);
  const builder = rawBuilder ? businessOnly(rawBuilder) : null;
  const cost = int(r.EST_CONST_COST);
  const description = scrubText(r.DESCRIPTION);
  const permitType = str(r.PERMIT_TYPE);
  const work = str(r.WORK);
  return {
    evidenceId: `${source}:${str(r._id) ?? permitNum}`,
    source,
    permitNum,
    revision: str(r.REVISION_NUM) ?? "00",
    projectKey: projectKeyOf(permitNum),
    permitType,
    structureType: str(r.STRUCTURE_TYPE),
    work,
    statusNative,
    stage,
    open: isOpenStage(stage),
    appliedOn: permitDate(r.APPLICATION_DATE),
    issuedOn: permitDate(r.ISSUED_DATE),
    completedOn: permitDate(r.COMPLETED_DATE),
    description,
    currentUse: str(r.CURRENT_USE),
    proposedUse: str(r.PROPOSED_USE),
    unitsCreated: int(r.DWELLING_UNITS_CREATED),
    unitsLost: int(r.DWELLING_UNITS_LOST),
    estCostCad: cost && cost > 0 && cost < 1e11 ? cost : null,
    builder,
    builderWithheld: Boolean(rawBuilder) && !builder,
    filedAddress: filedAddressOf(r),
    geoId: str(r.GEO_ID),
    match,
    matchedBy: [match],
    trades: tradeSignals({ permitType, work, description }),
    alsoIn: null,
  };
}

const APP_TYPES: Record<string, string> = {
  OZ: "Official plan / zoning by-law amendment",
  SA: "Site plan application",
  SB: "Plan of subdivision",
  CD: "Draft plan of condominium",
  PL: "Part lot control exemption",
  MV: "Minor variance (Committee of Adjustment)",
  CO: "Consent (Committee of Adjustment)",
};

/** Planning statuses we treat as finished (closed, approved, refused, withdrawn...). Anything else stays open. */
const APP_DONE = /\b(closed|approved|refused|withdrawn|cancelled|final|appeal(?:ed)? (?:dismissed|allowed)|registered|deemed complete - closed)\b/i;

export function toApplication(r: Row): ApplicationRecord | null {
  const num = str(r["APPLICATION#"]);
  if (!num) return null;
  const type = str(r.APPLICATION_TYPE);
  const statusNative = str(r.STATUS);
  const url = str(r.APPLICATION_URL);
  return {
    evidenceId: `toronto-dev-applications:${str(r._id) ?? num}`,
    source: "toronto-dev-applications",
    applicationNum: num,
    type,
    typeLabel: (type && APP_TYPES[type]) || (type ? `Application type ${type}` : "Planning application"),
    statusNative,
    open: statusNative ? !APP_DONE.test(statusNative) : true,
    submittedOn: permitDate(r.DATE_SUBMITTED),
    description: scrubText(r.DESCRIPTION),
    url: url && /^https?:\/\/(?:app|www)\.toronto\.ca\//i.test(url) ? url : null,
    filedAddress: filedAddressOf(r),
    match: "street_address",
  };
}

/**
 * One record per permit number + revision. When both datasets carry it (the
 * daily refreshes run about an hour apart), the cleared row wins: it is the
 * later state. The other dataset is noted on the record.
 */
export function dedupePermits(rows: PermitRecord[]): PermitRecord[] {
  const byKey = new Map<string, PermitRecord>();
  for (const r of rows) {
    const k = `${r.permitNum}|${r.revision}`;
    const had = byKey.get(k);
    if (!had) {
      byKey.set(k, r);
      continue;
    }
    const matchedBy = [...new Set([...had.matchedBy, ...r.matchedBy])].sort() as MatchMethod[];
    const match: MatchMethod = matchedBy.includes("geo_id") ? "geo_id" : "street_address";
    if (had.source === r.source) {
      // Same dataset, two match routes (GEO_ID and street): one record, both routes noted.
      byKey.set(k, { ...had, match, matchedBy });
      continue;
    }
    const keep = r.source === "toronto-permits-cleared" ? r : had;
    const other = keep === r ? had : r;
    byKey.set(k, { ...keep, match, matchedBy, alsoIn: other.source });
  }
  return [...byKey.values()];
}
