/**
 * OPEN DATA: generic Socrata permit connector (data.calgary.ca,
 * data.edmonton.ca, data.winnipeg.ca and other Socrata portals). The
 * Socrata twin of arcgis-permits.ts: one config entry per city.
 *
 * The server filters to value >= PERMIT_MIN_VALUE_CAD, the last 24 months and
 * a named contractor before any row is sent ($where); a run pages through the result 1,000 rows
 * at a time ($order on the permit number, so pages never shift), at most one
 * request a second, and stops past SOCRATA_MAX_REQUESTS. Only the id, date,
 * value, contractor and work-type columns are asked for ($select), so owner,
 * applicant, address and description columns never leave the publisher.
 *
 * HOW TO ADD A CITY:
 *   1. Open https://<portal>/resource/<id>.json?$limit=5 : the dataset must
 *      have a CONTRACTOR (business) column, a VALUE column and an issue date.
 *   2. Add an entry to SOCRATA_CITIES with the exact column names, the
 *      licence and attribution, and estimatedRows (a dry run's count).
 *   3. Read the portal's robots.txt (crawl delay) and set delayMs if needed.
 *
 * US cities (Dec 7, 2026) store the state where Canadian rows store the
 * province ("Washington", "Texas"); the site tells the two countries apart by
 * it (isUsState in lib/geo). Values are in the city's own currency.
 *
 * A city whose contractor is one of several numbered contacts (Chicago:
 * contact_1_type/contact_1_name ... contact_15_*) uses `contacts` instead of
 * fields.contractor: the server keeps permits with any contractor contact
 * that is not the owner, and the general contractor is picked first.
 */
import { AUSTIN_PERMITS_CREDIT, BATON_ROUGE_PERMITS_CREDIT, CHICAGO_PERMITS_CREDIT, CINCINNATI_PERMITS_CREDIT, NEW_YORK_PERMITS_CREDIT, OGL_CALGARY, SEATTLE_PERMITS_CREDIT } from "./attribution";
import { openDataJson, RequestBudget } from "./fetch";
import { PERMIT_MIN_VALUE_CAD, foldPermits, permitDate, permitValue, permitWindowStart, workType, type PermitBatch, type RawPermit } from "./permits";

export const SOCRATA_PAGE = 1000;
export const SOCRATA_MAX_REQUESTS = 20;
/** Never set a city's cap above this (60 requests is about a minute at one a second). */
export const SOCRATA_REQUEST_CEILING = 60;

export interface SocrataCity {
  key: string;
  /** Source key stored on every lead. */
  source: string;
  city: string;
  province: string;
  /** https://<portal>/resource/<id>.json */
  resourceUrl: string;
  fields: { id: string; issued: string; value: string; contractor?: string; workType: string[] };
  /** Numbered contact columns ("{n}" is the slot number), used instead of fields.contractor. */
  contacts?: { slots: number; type: string; name: string };
  /** Tidies each work-type part (Chicago: "PERMIT - RENOVATION/ALTERATION" -> "Renovation/Alteration"). */
  workTypeTidy?: (part: string) => string;
  /** Tidies the contractor name before the business filter (Austin: "DPR Construction *MAIN" -> "DPR Construction"). */
  contractorTidy?: (name: string) => string;
  /**
   * Column grouping permits into one project (Austin: masterpermitnum). The
   * group becomes one lead keyed by the group id, at its LARGEST value (a
   * project can repeat its whole valuation on every permit) and earliest date.
   */
  groupBy?: string;
  /** The value column is text on this dataset: compare it as a number. */
  valueIsText?: boolean;
  /** One more SoQL condition for this dataset (NYC: first permits only, no sheds or scaffolds). */
  extraWhere?: string;
  /**
   * Read only permits issued in the last N days (a slow server). The weekly write upserts and only
   * prunes leads past the 24-month window, so earlier leads stay and the city fills up week by week.
   */
  recentDays?: number;
  /** Retries after a server error (HTTP 5xx) for a flaky portal; default none. */
  retries?: number;
  /** Pause before each retry (default 5 s). */
  retryDelayMs?: number;
  /** Gap between requests to this portal (its robots.txt crawl delay), ms. */
  delayMs?: number;
  /** Request cap for a big city (default SOCRATA_MAX_REQUESTS, never above SOCRATA_REQUEST_CEILING). */
  maxRequests?: number;
  attribution: string;
  licence: string;
  licenceChecked: boolean;
  datasetUrl: string;
  /** Expected leads after the filter (24 months, >= the minimum, business contractor). */
  estimatedRows: number;
  enabled: boolean;
}

export const SOCRATA_CITIES: SocrataCity[] = [
  {
    // Building Permits (c2es-76ed), updated daily. Measured Dec 7, 2026: 37,968
    // permits of $5K+ issued since 2024-12-07, 25,681 of them with a contractor
    // (~75% of new permits name one; the rest are homeowner permits).
    // robots.txt: Crawl-delay 1; /resource/ is allowed. applicantname (often a
    // person), originaladdress, location and description are never asked for.
    key: "calgary",
    source: "permits-lead-calgary",
    city: "Calgary",
    province: "Alberta",
    resourceUrl: "https://data.calgary.ca/resource/c2es-76ed.json",
    fields: { id: "permitnum", issued: "issueddate", value: "estprojectcost", contractor: "contractorname", workType: ["workclassgroup", "permitclassgroup"] },
    delayMs: 1_000,
    maxRequests: 40,
    attribution: OGL_CALGARY,
    licence: "Open Government Licence – City of Calgary",
    licenceChecked: true,
    datasetUrl: "https://data.calgary.ca/d/c2es-76ed",
    // Dry run Dec 7, 2026: 25,681 read, 22,276 kept (3,405 not a business), 27 requests, 27 s.
    estimatedRows: 28_000,
    enabled: true,
  },
  {
    // Building Permits (76t5-zqzr), updated daily. Measured Dec 7, 2026: 1,046
    // permits of $5K+ issued since 2024-12-07 name a contractor company (most
    // of them roofing; Seattle fills the column for few other permits).
    // robots.txt: Crawl-delay 1; /resource/ is allowed. originaladdress1,
    // description, location1 and link are never asked for. Licence: public domain.
    key: "seattle",
    source: "permits-lead-seattle",
    city: "Seattle",
    province: "Washington",
    resourceUrl: "https://data.seattle.gov/resource/76t5-zqzr.json",
    fields: { id: "permitnum", issued: "issueddate", value: "estprojectcost", contractor: "contractorcompanyname", workType: ["permittypemapped", "permittypedesc", "permitclass"] },
    delayMs: 1_000,
    attribution: SEATTLE_PERMITS_CREDIT,
    licence: "Public domain",
    licenceChecked: true,
    datasetUrl: "https://data.seattle.gov/d/76t5-zqzr",
    // Dry run Dec 7, 2026: 1,046 read, 808 kept (238 not a business), 3 requests.
    estimatedRows: 1_000,
    enabled: true,
  },
  {
    // Issued Construction Permits (3syk-w9eu), updated daily. Measured Dec 7,
    // 2026: 1,611 permits of $5K+ since 2024-12-07 name a contractor company
    // (building permits; trade permits rarely carry a valuation).
    // robots.txt: Crawl-delay 1; /resource/ is allowed. contractor_full_name,
    // contractor_phone/address, applicant_* and permit_location are never asked for.
    // Licence: Public Domain U.S. Government (usa.gov/government-works).
    key: "austin",
    source: "permits-lead-austin",
    city: "Austin",
    province: "Texas",
    resourceUrl: "https://data.austintexas.gov/resource/3syk-w9eu.json",
    fields: { id: "permit_number", issued: "issue_date", value: "total_job_valuation", contractor: "contractor_company_name", workType: ["work_class", "permit_class_mapped"] },
    // Dec 7, 2026: 1,516 of 1,611 permits hang off 905 master projects, and one
    // $830M project repeats its whole valuation on each of its building permits.
    groupBy: "masterpermitnum",
    // The City's account tags: "Flintco LLC *MAIN", "Window World **MAIN GC", "Davinci Pools**do Not Use", "... (MAIN)".
    contractorTidy: (n) => n.replace(/\s*\*+.*$/, "").replace(/\s*\(main\)\s*$/i, "").trim(),
    delayMs: 1_000,
    attribution: AUSTIN_PERMITS_CREDIT,
    licence: "Public domain (U.S. government work)",
    licenceChecked: true,
    datasetUrl: "https://data.austintexas.gov/d/3syk-w9eu",
    // Dry run Dec 7, 2026: 1,611 permits read, 1,000 after grouping by master permit, 790 kept ($6.3B).
    estimatedRows: 1_000,
    enabled: true,
  },
  {
    // Building Permits (ydr8-5enu), updated daily. The contractor is one of up
    // to 15 numbered contacts; contact_N_city/state/zipcode are never asked for.
    // Measured Dec 7, 2026: 39,908 permits of $5K+ since 2024-12-07; 993 of the
    // first 1,000 name a contractor contact that is not the owner.
    // Licence "See Terms of Use": the City's Data Terms of Use, read in a browser Dec 7,
    // 2026 (it refuses automated readers). Reuse allowed with the City's disclaimer shown
    // (part of the credit); Rishon, Dec 7: "If chicago allows reuse, turn it on."
    // The server is slow (5-24 s a page; a count takes ~20 s), so a run reads the last
    // 35 days (~2 pages) and the city fills up week by week.
    key: "chicago",
    source: "permits-lead-chicago",
    city: "Chicago",
    province: "Illinois",
    resourceUrl: "https://data.cityofchicago.org/resource/ydr8-5enu.json",
    fields: { id: "permit_", issued: "issue_date", value: "reported_cost", workType: ["permit_type"] },
    contacts: { slots: 15, type: "contact_{n}_type", name: "contact_{n}_name" },
    workTypeTidy: (p) => titleCase(p.replace(/^PERMIT\s*[-\u2013\u2014]\s*/i, "")),
    delayMs: 1_000,
    maxRequests: 40,
    attribution: CHICAGO_PERMITS_CREDIT,
    licence: "City of Chicago Data Terms of Use (chicago.gov/city/en/narr/foia/data_disclaimer.html): reuse allowed, disclaimer shown, City may require us to stop",
    licenceChecked: true,
    recentDays: 35,
    // 500/503 on about one request in three on Dec 7; the same request worked seconds later.
    retries: 2,
    datasetUrl: "https://data.cityofchicago.org/d/ydr8-5enu",
    // Dry run Dec 7, 2026 (last 35 days): 1,823 permits, 1,768 kept ($722M), 3 requests, 32 s.
    estimatedRows: 2_200,
    enabled: true,
  },
  // US phase 2 (Dec 8, 2026): each run reads the last 90 days (new work); the city fills up week by week.
  {
    // DOB NOW: Build - Approved Permits (rbx6-tga4), updated daily. robots.txt: Crawl-delay 1,
    // /resource/ allowed. One row per work permit (a job can carry GC, plumbing, mechanical...).
    // Renewals repeat a permit, and sheds, scaffolds, fences, protection and curb cuts are not
    // new work, so only first permits for real work are read. applicant_business_name is the
    // licensee's company; applicant and owner person/address columns are never asked for.
    // Measured Dec 8: about 5,900 such permits in 35 days. Filtered queries returned
    // "Service unavailable" on Dec 8 (most reads, even a plain one): retries with long pauses.
    // A failed run records an error for NYC only; the other cities are unaffected.
    // Count Dec 8 (90 days, these filters): 17,562.
    key: "new-york",
    source: "permits-lead-new-york",
    city: "New York",
    province: "New York",
    resourceUrl: "https://data.cityofnewyork.us/resource/rbx6-tga4.json",
    fields: { id: "work_permit", issued: "issued_date", value: "estimated_job_costs", contractor: "applicant_business_name", workType: ["work_type"] },
    valueIsText: true,
    extraWhere:
      "filing_reason = 'Initial Permit' AND work_type NOT IN ('Sidewalk Shed', 'Supported Scaffold', 'Construction Fence', 'Protection and Mechanical Methods', 'Curb Cut')",
    recentDays: 90,
    delayMs: 1_000,
    maxRequests: 40,
    retries: 4,
    retryDelayMs: 20_000,
    attribution: NEW_YORK_PERMITS_CREDIT,
    licence: "NYC Open Data, no licence set; NYC open-data law and portal FAQ: no restrictions on use (Owner's decision, Dec 8, 2026)",
    licenceChecked: true,
    datasetUrl: "https://data.cityofnewyork.us/d/rbx6-tga4",
    estimatedRows: 15_000,
    enabled: true,
  },
  {
    // Building Permits (uhjb-xac9, BLDS layout). Licence "Public Domain". robots.txt: Crawl-delay 1, /resource/ allowed.
    // 501 in 30 days. companyname arrives wrapped in literal double quotes.
    key: "cincinnati",
    source: "permits-lead-cincinnati",
    city: "Cincinnati",
    province: "Ohio",
    resourceUrl: "https://data.cincinnati-oh.gov/resource/uhjb-xac9.json",
    fields: { id: "permitnum", issued: "issueddate", value: "estprojectcostdec", contractor: "companyname", workType: ["permittypemapped", "workclassmapped"] },
    valueIsText: true,
    contractorTidy: (n) => n.replace(/^\s*"+|"+\s*$/g, "").trim(),
    recentDays: 90,
    delayMs: 1_000,
    attribution: CINCINNATI_PERMITS_CREDIT,
    licence: "Public domain",
    licenceChecked: true,
    datasetUrl: "https://data.cincinnati-oh.gov/d/uhjb-xac9",
    estimatedRows: 1_500,
    enabled: true,
  },
  {
    // Building Permits (7fq7-8j7r), East Baton Rouge Parish. Licence "Public Domain". robots.txt: Crawl-delay 1.
    // 228 in 30 days. contractorname often ends " - <person>": the tail is cut; ownername/applicantname never asked for.
    key: "baton-rouge",
    source: "permits-lead-baton-rouge",
    city: "Baton Rouge",
    province: "Louisiana",
    resourceUrl: "https://data.brla.gov/resource/7fq7-8j7r.json",
    fields: { id: "permitnumber", issued: "issueddate", value: "projectvalue", contractor: "contractorname", workType: ["permittype", "designation"] },
    contractorTidy: (n) => n.replace(/\s+-\s+.*$/, "").trim(),
    recentDays: 90,
    delayMs: 1_000,
    attribution: BATON_ROUGE_PERMITS_CREDIT,
    licence: "Public domain",
    licenceChecked: true,
    datasetUrl: "https://data.brla.gov/d/7fq7-8j7r",
    estimatedRows: 700,
    enabled: true,
  },
];

/** "RENOVATION/ALTERATION" -> "Renovation/Alteration". */
function titleCase(s: string): string {
  return s.toLowerCase().replace(/(^|[\s/-])([a-z])/g, (_, p: string, ch: string) => p + ch.toUpperCase());
}

const slotField = (pattern: string, n: number) => pattern.replace("{n}", String(n));
const slots = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

/** "CONTRACTOR-ELECTRICAL", "ELECTRICAL CONTRACTOR" -> "Electrical contractor". */
export function contactLabel(type: string): string {
  const core = type.trim().toUpperCase().replace(/^CONTRACTOR\s*[-\u2013]\s*/, "").replace(/\s*CONTRACTOR$/, "").trim();
  if (!core) return "Contractor";
  const t = core.toLowerCase();
  return `${t[0].toUpperCase()}${t.slice(1)} contractor`;
}

const isContractorType = (t: string) => /CONTRACTOR/i.test(t) && !/^\s*OWNER/i.test(t);

/** The general contractor among the numbered contacts, else the first other contractor; never the owner. */
function pickContact(c: SocrataCity, r: Row): { name: unknown; type: string } | null {
  if (!c.contacts) return null;
  const found: { name: unknown; type: string }[] = [];
  for (const n of slots(c.contacts.slots)) {
    const type = String(r[slotField(c.contacts.type, n)] ?? "").trim();
    const name = r[slotField(c.contacts.name, n)];
    if (type && isContractorType(type) && String(name ?? "").trim()) found.push({ name, type });
  }
  return found.find((x) => /GENERAL CONTRACTOR/i.test(x.type)) ?? found[0] ?? null;
}

export const socrataCity = (key: string): SocrataCity | undefined => SOCRATA_CITIES.find((c) => c.key === key);

/** The first issue date a run asks for: the 24-month window, or the last `recentDays` for a slow server. */
function windowStart(c: SocrataCity, today: string): string {
  const full = permitWindowStart(today);
  if (!c.recentDays) return full;
  const recent = new Date(Date.parse(`${today}T00:00:00Z`) - c.recentDays * 86_400_000).toISOString().slice(0, 10);
  return recent > full ? recent : full;
}

/**
 * value >= min AND issued on/after the window start (floating timestamps compare as ISO text) AND a
 * contractor. A numbered-contacts city is not filtered on its contacts on the server (Chicago:
 * a 15-column LIKE filter got HTTP 503, and 993 of 1,000 permits have one anyway); pickContact
 * picks the contractor from the row and the shared filter drops rows without one.
 */
export function socrataWhere(c: SocrataCity, today: string, minValue: number): string {
  const value = c.valueIsText ? `${c.fields.value}::number` : c.fields.value;
  const base = `${value} >= ${minValue} AND ${c.fields.issued} >= '${windowStart(c, today)}T00:00:00'`;
  const where = c.contacts ? base : `${base} AND ${c.fields.contractor} IS NOT NULL`;
  return c.extraWhere ? `${where} AND (${c.extraWhere})` : where;
}

const select = (c: SocrataCity) =>
  [
    c.fields.id,
    c.fields.issued,
    c.fields.value,
    ...(c.fields.contractor ? [c.fields.contractor] : []),
    ...c.fields.workType,
    ...(c.groupBy ? [c.groupBy] : []),
    ...(c.contacts ? slots(c.contacts.slots).flatMap((n) => [slotField(c.contacts!.type, n), slotField(c.contacts!.name, n)]) : []),
  ].join(",");

export function socrataCountUrl(c: SocrataCity, today: string, minValue: number): string {
  return `${c.resourceUrl}?${new URLSearchParams({ $select: "count(*) AS n", $where: socrataWhere(c, today, minValue) })}`;
}

export function socrataPageUrl(c: SocrataCity, today: string, minValue: number, offset: number): string {
  const q = new URLSearchParams({
    $select: select(c),
    $where: socrataWhere(c, today, minValue),
    $order: c.fields.id,
    $limit: String(SOCRATA_PAGE),
    $offset: String(offset),
  });
  return `${c.resourceUrl}?${q}`;
}

type Row = Record<string, unknown>;

/** Rows -> raw permits (the shared permit filter then decides what is kept). */
export function socrataRawPermits(c: SocrataCity, rows: Row[]): RawPermit[] {
  const tidy = c.workTypeTidy ?? ((p: string) => p);
  const permits = rows.map((r): RawPermit => {
    const contact = pickContact(c, r);
    const parts = c.fields.workType.map((f) => (r[f] == null ? r[f] : tidy(String(r[f]))));
    const name = c.contacts ? (contact?.name ?? null) : r[c.fields.contractor!];
    return {
      source: c.source,
      id: r[c.fields.id],
      city: c.city,
      province: c.province,
      issued: r[c.fields.issued],
      value: r[c.fields.value],
      contractor: c.contractorTidy && typeof name === "string" ? c.contractorTidy(name) : name,
      workType: workType(...parts, ...(contact ? [contactLabel(contact.type)] : [])),
    };
  });
  return c.groupBy ? groupProjects(permits, rows.map((r) => String(r[c.groupBy!] ?? "").trim())) : permits;
}

/** One permit per project: the group id, its largest value, its earliest date. Ungrouped permits pass through. */
function groupProjects(permits: RawPermit[], groups: string[]): RawPermit[] {
  const out = new Map<string, RawPermit>();
  permits.forEach((p, i) => {
    const g = groups[i];
    if (!g) return void out.set(`#${i}`, p);
    const prev = out.get(`g:${g}`);
    const value = permitValue(p.value) ?? 0;
    if (!prev) return void out.set(`g:${g}`, { ...p, id: g, value });
    const prevValue = Number(prev.value) || 0;
    const earlier = (permitDate(p.issued) ?? "9999") < (permitDate(prev.issued) ?? "9999");
    const top = value > prevValue ? { ...p, id: g, value } : prev;
    out.set(`g:${g}`, { ...top, issued: earlier ? p.issued : prev.issued });
  });
  return [...out.values()];
}

export interface SocrataResult extends PermitBatch {
  city: string;
  /** Rows matching value + window on the server (before the business-name filter). */
  serverCount: number | null;
  requests: number;
}

/** Fetch and filter one city. `limit` stops paging after that many raw rows (dry runs). */
export async function collectSocrataCity(
  c: SocrataCity,
  today: string,
  o: { minValue?: number; limit?: number; delayMs?: number } = {},
): Promise<SocrataResult> {
  const minValue = o.minValue ?? PERMIT_MIN_VALUE_CAD;
  const delayMs = o.delayMs ?? c.delayMs;
  const budget = new RequestBudget(Math.min(c.maxRequests ?? SOCRATA_MAX_REQUESTS, SOCRATA_REQUEST_CEILING));
  const count = await openDataJson<{ n?: string | number }[]>(socrataCountUrl(c, today, minValue), budget, { delayMs, retries: c.retries, retryDelayMs: c.retryDelayMs });
  const raws: RawPermit[] = [];
  for (let offset = 0; ; offset += SOCRATA_PAGE) {
    const rows = await openDataJson<Row[]>(socrataPageUrl(c, today, minValue, offset), budget, { delayMs, retries: c.retries, retryDelayMs: c.retryDelayMs });
    if (!Array.isArray(rows)) throw new Error(`${c.key}: unexpected response`);
    raws.push(...socrataRawPermits(c, rows));
    if (rows.length < SOCRATA_PAGE) break;
    if (o.limit && raws.length >= o.limit) break;
  }
  const n = Number(count[0]?.n);
  const batch = foldPermits(o.limit ? raws.slice(0, o.limit) : raws, today, minValue);
  return { ...batch, city: c.city, serverCount: Number.isFinite(n) ? n : null, requests: budget.used };
}
