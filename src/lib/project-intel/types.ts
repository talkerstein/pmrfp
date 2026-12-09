/**
 * Project intelligence: shared types.
 *
 * Vocabulary (kept apart on purpose):
 *   observation  the raw record exactly as a source published it, on one fetch
 *   record       the current normalized view of one source record (one per source + native id)
 *   project      a real piece of work; records attach to it through links
 *   link         record -> project, with relation confirmed / suggested / conflict / rejected
 *   event        a material change to a project between versions
 *   answer       one paid "Ask about this project" result, scoped to one organization
 *
 * Generated text never becomes a record: answers live in intel_answers and
 * are never read back as source evidence.
 */

export type Country = "CA" | "US";

/** The 12 lifecycle stages the platform distinguishes, plus the in-between state after a close. */
export const STAGES = [
  "proposed",
  "planning_application",
  "approved",
  "permit_application",
  "issued_permit",
  "presolicitation",
  "open_tender",
  "prequalification",
  "closed_pending_award",
  "awarded",
  "construction",
  "completion",
  "cancelled",
] as const;
export type Stage = (typeof STAGES)[number];

export type RecordKind = "opportunity" | "award" | "permit" | "planning_application" | "project_signal";

/** Where a source stands. Only "integrated" means real records passed the whole pipeline in production. */
export type SourceStatus = "integrated" | "tested" | "configured" | "proposed" | "blocked" | "manual";

export type CollectionMethod =
  | "ckan_datastore"
  | "csv_download"
  | "json_api"
  | "xml_feed"
  | "notice_page"
  | "authorized_account"
  | "licensed_feed"
  | "manual_upload"
  | "live_lookup";

export interface FieldRule {
  /** Source column name, exactly as published. */
  source: string;
  /** Normalized field name, or null to drop the column before anything is stored. */
  keep: string | null;
  /** Why a dropped column is dropped (shown on the admin page). */
  reason?: string;
}

export interface SourceDefinition {
  id: string;
  name: string;
  publisher: string;
  jurisdiction: string;
  country: Country;
  /** Province / state code. */
  region: string;
  kind: RecordKind;
  platform: string;
  method: CollectionMethod;
  status: SourceStatus;
  /** Human-readable page for the dataset. */
  url: string;
  /** Machine endpoint actually called (when collected). */
  endpoint?: string;
  access: string;
  licence: { name: string; url: string; evidence: string; attribution?: string };
  /** Native id column and the fields kept / dropped, in source column names. */
  nativeId?: string;
  fields?: FieldRule[];
  /** Expected column list; drift from it goes to review. */
  expectedColumns?: string[];
  cadence: string;
  pagination?: string;
  checkpoint?: string;
  parserVersion?: string;
  /** Requests per second this collector allows itself against the host. */
  hostRate?: number;
  /** Known gaps, stated plainly on the source page. */
  gaps: string[];
  /** Why the source is blocked / manual / proposed, with the evidence location. */
  note?: string;
  /** Row in the supplied research catalogue, when it came from there. */
  catalogueId?: string;
  priority?: "P0" | "P1" | "P2" | "P3";
}

/** A citation the UI can render and the verifier can check. */
export interface EvidenceRef {
  /** Stable key inside one answer / dossier: "R:<recordId>", "R:<recordId>#s3", "C:<changeId>", "L:<lookup>". */
  key: string;
  kind: "record" | "sentence" | "change" | "award" | "lookup" | "profile";
  label: string;
  /** Quoted source text (sentence or field value), trimmed. */
  quote?: string;
  sourceId?: string;
  recordId?: string;
  url?: string;
  observedAt?: string;
}

export interface NormalizedRecord {
  sourceId: string;
  nativeId: string;
  kind: RecordKind;
  /** The source's own stage signal; the displayed stage is recomputed at read time. */
  stage: Stage;
  country: Country;
  issuer: string | null;
  issuerKey: string | null;
  title: string;
  reference: string | null;
  category: string | null;
  publishedOn: string | null;
  closesOn: string | null;
  awardedOn: string | null;
  /** Retained fields only (dropped columns never reach this object). */
  fields: Record<string, unknown>;
  /** sha-256 over the retained source fields; the change detector. */
  contentHash: string;
}

/** One raw source row on its way into the store. */
export interface Observation {
  sourceId: string;
  nativeId: string;
  contentHash: string;
  resourceVersion: string | null;
  parserVersion: string;
  fetchedAt: string;
  sourceModified: string | null;
  /** Retained source columns only, as published. */
  payload: Record<string, unknown>;
}

export interface StoredRecord extends NormalizedRecord {
  id: string;
  observationId: string;
  firstSeenAt: string;
  lastSeenAt: string;
  lastChangedAt: string;
  missingSince: string | null;
}

export interface RecordChange {
  id: string;
  recordId: string;
  field: string;
  oldValue: string | null;
  newValue: string | null;
  material: boolean;
  observedAt: string;
}

export type LinkRole =
  | "primary"
  | "award"
  | "prequalification"
  | "related_solicitation"
  | "site_permit"
  | "site_planning"
  | "buyer_history";
export type LinkRelation = "confirmed" | "suggested" | "conflict" | "rejected";

export interface ProjectLink {
  projectId: string;
  recordId: string;
  role: LinkRole;
  relation: LinkRelation;
  method: string;
  evidence: Record<string, unknown>;
}

export interface ProjectRow {
  id: string;
  slug: string;
  primaryRecordId: string;
  title: string;
  country: Country;
  region: string | null;
  version: number;
  versionHash: string;
  createdAt: string;
  updatedAt: string;
  lastMaterialChangeAt: string | null;
}

export type ProjectEventKind =
  | "created"
  | "deadline_changed"
  | "scope_changed"
  | "status_changed"
  | "qualification_changed"
  | "award_published"
  | "link_added"
  | "record_missing"
  | "record_returned";

export interface ProjectEvent {
  id: string;
  projectId: string;
  version: number;
  kind: ProjectEventKind;
  material: boolean;
  summary: string;
  detail: Record<string, unknown>;
  createdAt: string;
}

/** Insight classes from the brief: confirmed facts, derived analysis, hypotheses. */
export type InsightClass = "fact" | "derived" | "hypothesis";

export interface Insight {
  id: string;
  cls: InsightClass;
  title: string;
  body: string;
  evidence: string[];
  /** Derived: inputs + method. */
  method?: string;
  /** Derived: sample size, period, geography, value basis. */
  sample?: { n: number; period: string; geography: string; basis: string };
  /** Hypothesis: what would confirm or rule it out. */
  validate?: string;
  /** Free = visible to everyone; pro = paid or trial. */
  tier: "free" | "pro";
}
