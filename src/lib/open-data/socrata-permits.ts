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
import { AUSTIN_PERMITS_CREDIT, CHICAGO_PERMITS_CREDIT, OGL_CALGARY, SEATTLE_PERMITS_CREDIT } from "./attribution";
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
    // Measured Dec 7, 2026: 15,632 permits of $5K+ since 2024-12-07 have a
    // contact typed CONTRACTOR-* (more with "ELECTRICAL CONTRACTOR"-style types).
    // OFF: the dataset's licence is "See Terms of Use" and the City's terms page
    // (chicago.gov .../data_disclaimer.html) refused automated readers (HTTP 403).
    // Read the terms in a browser, then set licenceChecked and enabled.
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
    licence: "City of Chicago Data Portal terms of use (not yet read)",
    licenceChecked: false,
    datasetUrl: "https://data.cityofchicago.org/d/ydr8-5enu",
    estimatedRows: 25_000,
    enabled: false,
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

/** value >= min AND issued on/after the window start (floating timestamps compare as ISO text) AND a contractor. */
export function socrataWhere(c: SocrataCity, today: string, minValue: number): string {
  const value = c.valueIsText ? `${c.fields.value}::number` : c.fields.value;
  const contractor = c.contacts
    ? `(${slots(c.contacts.slots).map((n) => {
        const t = slotField(c.contacts!.type, n);
        return `(${t} like '%CONTRACTOR%' AND ${t} not like 'OWNER%')`;
      }).join(" OR ")})`
    : `${c.fields.contractor} IS NOT NULL`;
  return `${value} >= ${minValue} AND ${c.fields.issued} >= '${permitWindowStart(today)}T00:00:00' AND ${contractor}`;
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
  const count = await openDataJson<{ n?: string | number }[]>(socrataCountUrl(c, today, minValue), budget, { delayMs });
  const raws: RawPermit[] = [];
  for (let offset = 0; ; offset += SOCRATA_PAGE) {
    const rows = await openDataJson<Row[]>(socrataPageUrl(c, today, minValue, offset), budget, { delayMs });
    if (!Array.isArray(rows)) throw new Error(`${c.key}: unexpected response`);
    raws.push(...socrataRawPermits(c, rows));
    if (rows.length < SOCRATA_PAGE) break;
    if (o.limit && raws.length >= o.limit) break;
  }
  const n = Number(count[0]?.n);
  const batch = foldPermits(o.limit ? raws.slice(0, o.limit) : raws, today, minValue);
  return { ...batch, city: c.city, serverCount: Number.isFinite(n) ? n : null, requests: budget.used };
}
