/**
 * Property Management Command Centre: the pure rules (no database, no
 * session). What a property, an assigned vendor and a maintenance task may
 * hold; which existing records belong to which property; and what "requires
 * your attention" today. Everything here is computed from the company's own
 * records: an empty company gets empty lists and zero counts, never samples.
 */
import { addMonths, contractStatus, daysUntil } from "@/lib/contracts/rules";
import { certStatus, cleanEmail } from "@/lib/vendor-certs/rules";
import { provincesFor, type RosterCountry } from "@/lib/roster/rules";

export type PropertyCountry = RosterCountry;

export const PROPERTY_TYPES = ["condo", "rental", "office", "retail", "industrial", "mixed_use", "other"] as const;
export type PropertyType = (typeof PROPERTY_TYPES)[number];

export const TASK_KINDS = ["maintenance", "inspection", "repair", "other"] as const;
export type TaskKind = (typeof TASK_KINDS)[number];

export const TASK_PRIORITIES = ["urgent", "high", "normal", "low"] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

export const REPEAT_MONTHS = [0, 1, 3, 6, 12] as const;
export type RepeatMonths = (typeof REPEAT_MONTHS)[number];

export const RECORD_TYPES = ["contract", "certificate", "comparison", "roster", "rfp"] as const;
export type RecordType = (typeof RECORD_TYPES)[number];

export const ACTIVITY_ACTIONS = [
  "property_added", "property_updated", "property_archived", "property_restored",
  "vendor_assigned", "vendor_updated", "vendor_removed",
  "task_added", "task_updated", "task_done", "task_reopened", "task_deleted",
  "record_linked", "record_unlinked",
] as const;
export type ActivityAction = (typeof ACTIVITY_ACTIONS)[number];

/** An open task is "due soon" this many days ahead (inclusive). */
export const TASK_SOON_DAYS = 14;
/** A published RFP is "closing soon" this many days ahead (inclusive). */
export const RFP_SOON_DAYS = 7;
/** An ended contract stays on the list this long, then it is old news. */
export const CONTRACT_ENDED_DAYS = 90;
/** "Upcoming renewals" counts contract terms ending within this many days. */
export const RENEWAL_HORIZON_DAYS = 90;

// ── Stored rows (as the store reads them) ─────────────────────────────

export interface PropertyRow {
  id: string;
  organization_id: string;
  name: string;
  address: string | null;
  city: string | null;
  province: string | null;
  postal_code: string | null;
  country: PropertyCountry;
  property_type: PropertyType | null;
  units: number | null;
  notes: string | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface VendorRow {
  id: string;
  property_id: string;
  vendor_name: string;
  trade_slug: string | null;
  service: string | null;
  contact_name: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  vendor_organization_id: string | null;
  notes: string | null;
  created_at: string;
  /** The vendor's live PMRFP profile slug, when it has one (property workspace only). */
  vendor_slug?: string | null;
}

export interface TaskRow {
  id: string;
  property_id: string;
  title: string;
  details: string | null;
  kind: TaskKind;
  priority: TaskPriority;
  status: "open" | "done";
  due_on: string | null;
  repeat_months: number;
  vendor_id: string | null;
  completed_at: string | null;
  created_at: string;
}

export interface LinkRow {
  property_id: string;
  record_type: RecordType;
  record_id: string;
}

export interface ActivityRow {
  id: string;
  property_id: string;
  user_id: string | null;
  user_name: string | null;
  action: ActivityAction;
  subject: string | null;
  record_type: RecordType | null;
  created_at: string;
}

/** Existing records from the four PM tools and the RFP board, as the Command Centre reads them. */
export interface ContractRecord {
  id: string;
  building_name: string | null;
  building_address: string | null;
  service_detail: string | null;
  vendor_name: string | null;
  vendor_email: string | null;
  trade_slug: string | null;
  start_date: string | null;
  end_date: string | null;
  auto_renews: boolean;
  notice_days: number;
  retender_rfp_id: string | null;
}
export interface CertificateRecord {
  id: string;
  vendor_name: string;
  contact_email: string | null;
  vendor_organization_id: string | null;
  cert_type: string;
  expires_on: string | null;
}
export interface RfpRecord {
  id: string;
  title: string;
  status: string;
  deadline: string | null;
  exact_address: string | null;
  city: string | null;
  interests: number;
}
export interface ComparisonRecord {
  id: string;
  title: string;
  building_name: string | null;
  building_address: string | null;
  bids: number;
  awarded_at: string | null;
  awarded_company: string | null;
}
export interface RosterRecord {
  id: string;
  building_name: string;
  address: string | null;
}

export interface CompanyRecords {
  contracts: ContractRecord[];
  certificates: CertificateRecord[];
  rfps: RfpRecord[];
  comparisons: ComparisonRecord[];
  rosters: RosterRecord[];
}

// ── Form fields ───────────────────────────────────────────────────────

function text(v: unknown, max: number): string | null {
  if (typeof v !== "string") return null;
  const s = v.replace(/\s+/g, " ").trim();
  return s ? s.slice(0, max) : null;
}

/** Multi-line notes: keep line breaks, trim each line, cap the length. */
function notes(v: unknown, max: number): string | null {
  if (typeof v !== "string") return null;
  const s = v.replace(/\r\n?/g, "\n").split("\n").map((line) => line.replace(/[ \t]+/g, " ").trim()).join("\n").replace(/\n{3,}/g, "\n\n").trim();
  return s ? s.slice(0, max) : null;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** "YYYY-MM-DD" that is a real calendar day, or null. */
export function cleanDay(v: unknown): string | null {
  if (typeof v !== "string" || !DAY.test(v.trim())) return null;
  const day = v.trim();
  const d = new Date(`${day}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== day ? null : day;
}

const pick = <T extends string>(list: readonly T[], v: unknown): T | null =>
  typeof v === "string" && (list as readonly string[]).includes(v) ? (v as T) : null;

export type PropertyFieldError = "name" | "province" | "type" | "units";

export interface PropertyInput {
  name: string;
  address: string | null;
  city: string | null;
  province: string | null;
  postal_code: string | null;
  property_type: PropertyType | null;
  units: number | null;
  notes: string | null;
}

/** A property form → the row to save, or the first field that is wrong. The country is the company's. */
export function cleanPropertyInput(form: Record<string, unknown>, country: PropertyCountry): { ok: true; value: PropertyInput } | { ok: false; error: PropertyFieldError } {
  const name = text(form.name, 160);
  if (!name) return { ok: false, error: "name" };
  const rawProvince = text(form.province, 60);
  const province = rawProvince ? provincesFor(country).find((p) => p === rawProvince) ?? null : null;
  if (rawProvince && !province) return { ok: false, error: "province" };
  const rawType = text(form.property_type, 20);
  const property_type = rawType ? pick(PROPERTY_TYPES, rawType) : null;
  if (rawType && !property_type) return { ok: false, error: "type" };
  const rawUnits = text(form.units, 12);
  let units: number | null = null;
  if (rawUnits) {
    const n = Number(rawUnits.replace(/[\s,]/g, ""));
    if (!Number.isInteger(n) || n < 0 || n > 100_000) return { ok: false, error: "units" };
    units = n;
  }
  return {
    ok: true,
    value: {
      name,
      address: text(form.address, 240),
      city: text(form.city, 80),
      province,
      postal_code: text(form.postal_code, 12)?.toUpperCase() ?? null,
      property_type,
      units,
      notes: notes(form.notes, 2000),
    },
  };
}

export type VendorFieldError = "vendorName" | "email" | "trade";

export interface VendorInput {
  vendor_name: string;
  trade_slug: string | null;
  service: string | null;
  contact_name: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  notes: string | null;
}

/** An "assign a vendor" form → the row to save. `trades` are the known trade slugs. */
export function cleanVendorInput(form: Record<string, unknown>, trades: ReadonlySet<string>): { ok: true; value: VendorInput } | { ok: false; error: VendorFieldError } {
  const vendor_name = text(form.vendor_name, 160);
  if (!vendor_name) return { ok: false, error: "vendorName" };
  const rawEmail = text(form.contact_email, 254);
  const contact_email = rawEmail ? cleanEmail(rawEmail) : null;
  if (rawEmail && !contact_email) return { ok: false, error: "email" };
  const rawTrade = text(form.trade_slug, 80);
  if (rawTrade && !trades.has(rawTrade)) return { ok: false, error: "trade" };
  return {
    ok: true,
    value: {
      vendor_name,
      trade_slug: rawTrade,
      service: text(form.service, 160),
      contact_name: text(form.contact_name, 120),
      contact_email,
      contact_phone: text(form.contact_phone, 40),
      notes: notes(form.notes, 500),
    },
  };
}

export type TaskFieldError = "title" | "due" | "kind" | "priority" | "repeat" | "vendor";

export interface TaskInput {
  title: string;
  details: string | null;
  kind: TaskKind;
  priority: TaskPriority;
  due_on: string | null;
  repeat_months: RepeatMonths;
  vendor_id: string | null;
}

/** A maintenance task form → the row to save. `vendorIds` are the property's assigned vendors. */
export function cleanTaskInput(form: Record<string, unknown>, vendorIds: ReadonlySet<string>): { ok: true; value: TaskInput } | { ok: false; error: TaskFieldError } {
  const title = text(form.title, 160);
  if (!title) return { ok: false, error: "title" };
  const kind = form.kind === undefined || form.kind === "" ? "maintenance" : pick(TASK_KINDS, form.kind);
  if (!kind) return { ok: false, error: "kind" };
  const priority = form.priority === undefined || form.priority === "" ? "normal" : pick(TASK_PRIORITIES, form.priority);
  if (!priority) return { ok: false, error: "priority" };
  const rawDue = text(form.due_on, 10);
  const due_on = rawDue ? cleanDay(rawDue) : null;
  if (rawDue && !due_on) return { ok: false, error: "due" };
  const repeat = form.repeat_months === undefined || form.repeat_months === "" ? 0 : Number(form.repeat_months);
  if (!(REPEAT_MONTHS as readonly number[]).includes(repeat)) return { ok: false, error: "repeat" };
  if (repeat > 0 && !due_on) return { ok: false, error: "repeat" };
  const rawVendor = text(form.vendor_id, 40);
  if (rawVendor && !vendorIds.has(rawVendor)) return { ok: false, error: "vendor" };
  return {
    ok: true,
    value: { title, details: notes(form.details, 2000), kind, priority, due_on, repeat_months: repeat as RepeatMonths, vendor_id: rawVendor },
  };
}

/** The next due date of a repeating task, or null (one-off, or no date). */
export function nextDue(dueOn: string | null, repeatMonths: number): string | null {
  if (!dueOn || !cleanDay(dueOn) || !(REPEAT_MONTHS as readonly number[]).includes(repeatMonths) || repeatMonths === 0) return null;
  return addMonths(dueOn, repeatMonths);
}

// ── Matching records to properties ────────────────────────────────────

/** "123 Main St., Unit 4" and "123 main st unit 4" are the same place. */
export function placeKey(v: string | null | undefined): string {
  if (!v) return "";
  return v
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** One vendor, however the PM typed it: their PMRFP company, else their email, else their name. */
export function vendorKey(v: { vendor_organization_id?: string | null; contact_email?: string | null; vendor_name?: string | null }): string {
  if (v.vendor_organization_id) return `org:${v.vendor_organization_id}`;
  const email = cleanEmail(v.contact_email ?? null);
  if (email) return `email:${email}`;
  return `name:${placeKey(v.vendor_name)}`;
}

/** True when a certificate on file belongs to this assigned vendor. */
export function certificateMatchesVendor(cert: CertificateRecord, vendor: VendorRow): boolean {
  if (cert.vendor_organization_id && vendor.vendor_organization_id && cert.vendor_organization_id === vendor.vendor_organization_id) return true;
  const a = cleanEmail(cert.contact_email);
  const b = cleanEmail(vendor.contact_email);
  if (a && b && a === b) return true;
  const n = placeKey(cert.vendor_name);
  return n.length > 0 && n === placeKey(vendor.vendor_name);
}

function sameBuilding(property: PropertyRow, name: string | null, address: string | null): boolean {
  const pn = placeKey(property.name);
  const pa = placeKey(property.address);
  const n = placeKey(name);
  const a = placeKey(address);
  return (n.length > 0 && (n === pn || (pa.length > 0 && n === pa))) || (a.length > 0 && pa.length > 0 && a === pa);
}

export interface Suggestion {
  record_type: RecordType;
  record_id: string;
  title: string;
}

/**
 * Records that name this building (same building name or street address)
 * and are not linked to it yet. Certificates attach through assigned
 * vendors instead. Suggestions only: nothing is linked until the PM says so.
 */
export function suggestLinks(property: PropertyRow, records: CompanyRecords, links: LinkRow[]): Suggestion[] {
  const linked = new Set(links.filter((l) => l.property_id === property.id).map((l) => `${l.record_type}:${l.record_id}`));
  const out: Suggestion[] = [];
  const add = (record_type: RecordType, record_id: string, title: string) => {
    if (!linked.has(`${record_type}:${record_id}`)) out.push({ record_type, record_id, title });
  };
  for (const c of records.contracts) if (sameBuilding(property, c.building_name, c.building_address)) add("contract", c.id, contractTitle(c));
  for (const c of records.comparisons) if (sameBuilding(property, c.building_name, c.building_address)) add("comparison", c.id, c.title);
  for (const r of records.rosters) if (sameBuilding(property, r.building_name, r.address)) add("roster", r.id, r.building_name);
  for (const r of records.rfps) if (sameBuilding(property, null, r.exact_address)) add("rfp", r.id, r.title);
  return out;
}

/** What a contract is called in a list: the PM's own words, else the vendor, else the building. */
export function contractTitle(c: Pick<ContractRecord, "service_detail" | "vendor_name" | "building_name">): string {
  return c.service_detail || c.vendor_name || c.building_name || "—";
}

/** The property ids each record is linked to. */
export function linkIndex(links: LinkRow[], activeIds: ReadonlySet<string>): Map<string, string[]> {
  const index = new Map<string, string[]>();
  for (const l of links) {
    if (!activeIds.has(l.property_id)) continue;
    const key = `${l.record_type}:${l.record_id}`;
    const list = index.get(key) ?? [];
    if (!list.includes(l.property_id)) list.push(l.property_id);
    index.set(key, list);
  }
  return index;
}

/** Certificates that belong to a property: linked to it, or matching one of its assigned vendors. */
export function propertyCertificates(propertyId: string, vendors: VendorRow[], certificates: CertificateRecord[], links: LinkRow[]): CertificateRecord[] {
  const own = vendors.filter((v) => v.property_id === propertyId);
  const linked = new Set(links.filter((l) => l.property_id === propertyId && l.record_type === "certificate").map((l) => l.record_id));
  return certificates.filter((c) => linked.has(c.id) || own.some((v) => certificateMatchesVendor(c, v)));
}

// ── What requires attention ──────────────────────────────────────────

export type Severity = "critical" | "warning" | "info";
export type AttentionKind =
  | "task_overdue"
  | "task_due"
  | "task_urgent"
  | "cert_expired"
  | "cert_expiring"
  | "vendor_no_cert"
  | "contract_ended"
  | "contract_ending"
  | "contract_window"
  | "rfp_closing"
  | "bids_to_compare"
  | "no_roster";

export interface AttentionItem {
  key: string;
  kind: AttentionKind;
  severity: Severity;
  /** The properties it concerns; empty when the record is not linked to any. */
  propertyIds: string[];
  subject: string;
  /** The day that matters (due, expiry, end, closing), when there is one. */
  date: string | null;
  /** Days from today to `date` (negative once past). */
  days: number | null;
  /** How many (bids to compare, properties without a roster). */
  count: number | null;
  /** Where the PM acts on it (a dashboard path). */
  href: string;
}

export interface CommandInput extends CompanyRecords {
  today: string;
  properties: PropertyRow[];
  vendors: VendorRow[];
  tasks: TaskRow[];
  links: LinkRow[];
}

const SEVERITY_RANK: Record<Severity, number> = { critical: 0, warning: 1, info: 2 };

/** A certificate the same vendor has since replaced with a later one of the same type. */
function superseded(cert: CertificateRecord, all: CertificateRecord[]): boolean {
  const key = vendorKey(cert);
  return all.some((other) => other.id !== cert.id && other.cert_type === cert.cert_type && vendorKey(other) === key &&
    !!other.expires_on && !!cert.expires_on && other.expires_on > cert.expires_on);
}
const PROPERTIES = "/pm-dashboard/properties";

/** Active (not archived) properties only. */
export const activeProperties = (rows: PropertyRow[]) => rows.filter((p) => !p.archived_at);

/**
 * Everything that needs the PM today, most urgent first: overdue and due
 * maintenance, expired and expiring insurance, contract renewals, RFPs about
 * to close, bids waiting to be compared, vendors with no insurance on file
 * and properties with no after-hours roster. Records from the existing
 * tools count even when they are not linked to a property yet (they come
 * back with no property), so nothing the tools already flag goes missing.
 */
export function buildAttention(input: CommandInput): AttentionItem[] {
  const { today } = input;
  const active = activeProperties(input.properties);
  const activeIds = new Set(active.map((p) => p.id));
  const index = linkIndex(input.links, activeIds);
  const vendors = input.vendors.filter((v) => activeIds.has(v.property_id));
  const items: AttentionItem[] = [];
  const propsOf = (type: RecordType, id: string) => index.get(`${type}:${id}`) ?? [];

  // Maintenance tasks (open, on active properties).
  for (const t of input.tasks) {
    if (t.status !== "open" || !activeIds.has(t.property_id)) continue;
    const href = `${PROPERTIES}/${t.property_id}#task-${t.id}`;
    if (t.due_on && cleanDay(t.due_on)) {
      const days = daysUntil(t.due_on, today);
      if (days < 0) items.push({ key: `task:${t.id}`, kind: "task_overdue", severity: "critical", propertyIds: [t.property_id], subject: t.title, date: t.due_on, days, count: null, href });
      else if (days <= TASK_SOON_DAYS) items.push({ key: `task:${t.id}`, kind: "task_due", severity: t.priority === "urgent" ? "critical" : "warning", propertyIds: [t.property_id], subject: t.title, date: t.due_on, days, count: null, href });
      else if (t.priority === "urgent") items.push({ key: `task:${t.id}`, kind: "task_urgent", severity: "warning", propertyIds: [t.property_id], subject: t.title, date: t.due_on, days, count: null, href });
    } else if (t.priority === "urgent") {
      items.push({ key: `task:${t.id}`, kind: "task_urgent", severity: "warning", propertyIds: [t.property_id], subject: t.title, date: null, days: null, count: null, href });
    }
  }

  // Insurance certificates: linked, or held by a vendor assigned to a property, or on file at all.
  for (const c of input.certificates) {
    const status = certStatus(c.expires_on, today);
    if (status !== "expired" && status !== "expiring") continue;
    if (superseded(c, input.certificates)) continue;
    const days = daysUntil(c.expires_on as string, today);
    // Long-expired certificates of vendors nobody uses any more are the tracker's business, not today's.
    const viaVendor = active.filter((p) => vendors.some((v) => v.property_id === p.id && certificateMatchesVendor(c, v))).map((p) => p.id);
    const propertyIds = [...new Set([...propsOf("certificate", c.id), ...viaVendor])];
    if (status === "expired" && days < -CONTRACT_ENDED_DAYS && propertyIds.length === 0) continue;
    items.push({
      key: `cert:${c.id}`,
      kind: status === "expired" ? "cert_expired" : "cert_expiring",
      severity: status === "expired" ? "critical" : "warning",
      propertyIds,
      subject: c.vendor_name,
      date: c.expires_on,
      days,
      count: null,
      href: "/pm-dashboard/vendor-insurance",
    });
  }

  // Assigned vendors with no certificate on file at all (one line per vendor).
  const noCert = new Map<string, { name: string; propertyIds: string[] }>();
  for (const v of vendors) {
    if (input.certificates.some((c) => certificateMatchesVendor(c, v))) continue;
    const key = vendorKey(v);
    const entry = noCert.get(key) ?? { name: v.vendor_name, propertyIds: [] };
    if (!entry.propertyIds.includes(v.property_id)) entry.propertyIds.push(v.property_id);
    noCert.set(key, entry);
  }
  for (const [key, v] of noCert) {
    items.push({ key: `nocert:${key}`, kind: "vendor_no_cert", severity: "info", propertyIds: v.propertyIds, subject: v.name, date: null, days: null, count: null, href: "/pm-dashboard/vendor-insurance" });
  }

  // Service contracts: ended (recently), ending, renewal window open.
  for (const c of input.contracts) {
    if (c.retender_rfp_id) continue; // already re-tendered on PMRFP
    const s = contractStatus({ start_date: c.start_date, end_date: c.end_date, auto_renews: c.auto_renews, notice_days: c.notice_days }, today);
    const base = { key: `contract:${c.id}`, propertyIds: propsOf("contract", c.id), subject: contractTitle(c), date: s.end, days: s.days, count: null, href: "/pm-dashboard/contracts" };
    if (s.status === "expired" && s.days !== null && s.days >= -CONTRACT_ENDED_DAYS) items.push({ ...base, kind: "contract_ended", severity: "critical" });
    else if (s.status === "ending") items.push({ ...base, kind: "contract_ending", severity: "warning" });
    else if (s.status === "window") items.push({ ...base, kind: "contract_window", severity: "warning" });
  }

  // RFPs closing within the week.
  for (const r of input.rfps) {
    if (r.status !== "published" || !r.deadline) continue;
    const day = r.deadline.slice(0, 10);
    if (!cleanDay(day)) continue;
    const days = daysUntil(day, today);
    if (days < 0 || days > RFP_SOON_DAYS) continue;
    items.push({ key: `rfp:${r.id}`, kind: "rfp_closing", severity: "info", propertyIds: propsOf("rfp", r.id), subject: r.title, date: day, days, count: r.interests, href: `/pm-dashboard/rfps/${r.id}/interests` });
  }

  // Bid comparisons with two or more bids and no award yet.
  for (const c of input.comparisons) {
    if (c.awarded_at || c.bids < 2) continue;
    items.push({ key: `bids:${c.id}`, kind: "bids_to_compare", severity: "info", propertyIds: propsOf("comparison", c.id), subject: c.title, date: null, days: null, count: c.bids, href: `/pm-dashboard/bid-comparisons/${c.id}` });
  }

  // Properties with no after-hours roster linked (one line for all of them).
  const rosterIds = new Set(input.rosters.map((r) => r.id));
  const withoutRoster = active.filter((p) => !input.links.some((l) => l.property_id === p.id && l.record_type === "roster" && rosterIds.has(l.record_id)));
  if (withoutRoster.length) {
    items.push({ key: "no-roster", kind: "no_roster", severity: "info", propertyIds: withoutRoster.map((p) => p.id), subject: "", date: null, days: null, count: withoutRoster.length, href: "/pm-dashboard/roster" });
  }

  return items.sort(
    (a, b) =>
      SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] ||
      (a.days ?? Number.MAX_SAFE_INTEGER) - (b.days ?? Number.MAX_SAFE_INTEGER) ||
      a.subject.localeCompare(b.subject),
  );
}

/** The attention items that concern one property. */
export function attentionFor(items: AttentionItem[], propertyId: string): AttentionItem[] {
  return items.filter((i) => i.propertyIds.includes(propertyId));
}

export interface CommandStats {
  properties: number;
  vendors: number;
  renewals: number;
  openTasks: number;
  overdueTasks: number;
  critical: number;
}

/** The four counts at the top of the Command Centre, all from the company's own records. */
export function commandStats(input: CommandInput, items: AttentionItem[]): CommandStats {
  const { today } = input;
  const active = activeProperties(input.properties);
  const activeIds = new Set(active.map((p) => p.id));
  const vendorKeys = new Set(input.vendors.filter((v) => activeIds.has(v.property_id)).map(vendorKey));
  const openTasks = input.tasks.filter((t) => t.status === "open" && activeIds.has(t.property_id));
  const renewals = input.contracts.filter((c) => {
    const s = contractStatus({ start_date: c.start_date, end_date: c.end_date, auto_renews: c.auto_renews, notice_days: c.notice_days }, today);
    return s.days !== null && s.days >= 0 && s.days <= RENEWAL_HORIZON_DAYS;
  }).length;
  return {
    properties: active.length,
    vendors: vendorKeys.size,
    renewals,
    openTasks: openTasks.length,
    overdueTasks: openTasks.filter((t) => t.due_on && cleanDay(t.due_on) && daysUntil(t.due_on, today) < 0).length,
    critical: items.filter((i) => i.severity === "critical").length,
  };
}

export interface PropertySummary {
  id: string;
  vendors: number;
  openTasks: number;
  overdueTasks: number;
  linked: number;
  /** The worst attention level on this property, or null when nothing needs it. */
  worst: Severity | null;
  attention: number;
}

/** One line per active property for the Command Centre's property list. */
export function propertySummaries(input: CommandInput, items: AttentionItem[]): PropertySummary[] {
  const { today } = input;
  return activeProperties(input.properties).map((p) => {
    const mine = attentionFor(items, p.id);
    const open = input.tasks.filter((t) => t.property_id === p.id && t.status === "open");
    const worst = mine.reduce<Severity | null>((w, i) => (w === null || SEVERITY_RANK[i.severity] < SEVERITY_RANK[w] ? i.severity : w), null);
    return {
      id: p.id,
      vendors: input.vendors.filter((v) => v.property_id === p.id).length,
      openTasks: open.length,
      overdueTasks: open.filter((t) => t.due_on && cleanDay(t.due_on) && daysUntil(t.due_on, today) < 0).length,
      linked: input.links.filter((l) => l.property_id === p.id).length,
      worst,
      attention: mine.length,
    };
  });
}

/**
 * Vendors the company already keeps in its contracts and insurance tracker
 * that are not assigned to this property yet: one tap to assign them.
 */
export function knownVendors(propertyId: string, vendors: VendorRow[], records: CompanyRecords): { vendor_name: string; contact_email: string | null; trade_slug: string | null }[] {
  const assigned = new Set(vendors.filter((v) => v.property_id === propertyId).map(vendorKey));
  const seen = new Set<string>();
  const out: { vendor_name: string; contact_email: string | null; trade_slug: string | null }[] = [];
  const consider = (vendor_name: string | null, contact_email: string | null, trade_slug: string | null, vendor_organization_id: string | null) => {
    if (!vendor_name?.trim()) return;
    const key = vendorKey({ vendor_name, contact_email, vendor_organization_id });
    const nameKey = vendorKey({ vendor_name });
    if (assigned.has(key) || assigned.has(nameKey) || seen.has(key) || seen.has(nameKey)) return;
    seen.add(key);
    seen.add(nameKey);
    out.push({ vendor_name: vendor_name.trim(), contact_email: cleanEmail(contact_email), trade_slug });
  };
  for (const c of records.contracts) consider(c.vendor_name, c.vendor_email, c.trade_slug, null);
  for (const c of records.certificates) consider(c.vendor_name, c.contact_email, null, c.vendor_organization_id);
  return out.sort((a, b) => a.vendor_name.localeCompare(b.vendor_name)).slice(0, 30);
}
