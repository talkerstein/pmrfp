/**
 * OPEN DATA: Toronto building permits whose BUILDER_NAME is a business
 * (City of Toronto "Building Permits - Active Permits", CKAN datastore,
 * Open Government Licence – Toronto). robots.txt on the CKAN host allows
 * /api/; no crawl delay, one request a second here anyway.
 *
 * BUILDER_NAME is filled on few recent permits (about 4% of $5K+ permits
 * name a company, Dec 7, 2026), and is sometimes the owner. Only names the
 * shared business filter accepts are kept, as everywhere else.
 *
 * The datastore has no date-range filter, so a run reads newest-issued first
 * ("ISSUED_DATE desc nulls last", _id breaks ties so pages never shift) and
 * stops at the first page that reaches permits older than the 24-month
 * window: about 2 requests of 32,000 rows. Only the permit number, revision,
 * issue date, value, builder and three structured type columns are asked
 * for; address, postal code, description and use columns never are.
 */
import { OGL_TORONTO } from "./attribution";
import { openDataJson, RequestBudget } from "./fetch";
import { foldPermits, permitDate, permitWindowStart, workType, type PermitBatch, type RawPermit } from "./permits";

export const TORONTO_LEADS_SOURCE = "permits-lead-toronto";
export const TORONTO_LEADS_CITY = "Toronto";
export const TORONTO_LEADS_PROVINCE = "Ontario";
export const TORONTO_LEADS_LICENCE = "Open Government Licence – Toronto";
export const TORONTO_LEADS_ATTRIBUTION = OGL_TORONTO;
export const TORONTO_LEADS_DATASET_URL = "https://open.toronto.ca/dataset/building-permits-active-permits/";
const RESOURCE = "6d0229af-bc54-46de-9c2b-26759b01dd05";
export const TORONTO_LEADS_PAGE = 32_000;
const MAX_REQUESTS = 6;
/** Expected leads (24 months, $5K+, business builder). */
export const TORONTO_LEADS_ESTIMATED_ROWS = 800; // 480 kept, live dry run Dec 7, 2026 (2 requests)

const FIELDS = ["PERMIT_NUM", "REVISION_NUM", "ISSUED_DATE", "EST_CONST_COST", "BUILDER_NAME", "WORK", "STRUCTURE_TYPE", "PERMIT_TYPE"];

export function torontoLeadsUrl(offset: number): string {
  const q = new URLSearchParams({
    resource_id: RESOURCE,
    fields: FIELDS.join(","),
    sort: "ISSUED_DATE desc nulls last, _id asc",
    limit: String(TORONTO_LEADS_PAGE),
    offset: String(offset),
  });
  return `https://ckan0.cf.opendata.inter.prod-toronto.ca/api/3/action/datastore_search?${q}`;
}

type Rec = Record<string, unknown>;
const s = (r: Rec, k: string) => (r[k] == null ? "" : String(r[k]).trim());

export interface TorontoLeadsBatch extends PermitBatch {
  /** Permits with no builder named. */
  noBuilder: number;
}

/** Records to leads: the latest revision of each permit, builder named, then the shared filter. */
export function torontoLeadsBatch(records: readonly Rec[], today: string): TorontoLeadsBatch {
  const latest = new Map<string, Rec>();
  for (const r of records) {
    const id = s(r, "PERMIT_NUM");
    if (!id) continue;
    const prev = latest.get(id);
    if (!prev || s(r, "REVISION_NUM") > s(prev, "REVISION_NUM")) latest.set(id, r);
  }
  const raws: RawPermit[] = [];
  let noBuilder = 0;
  for (const [id, r] of latest) {
    if (!s(r, "BUILDER_NAME")) {
      noBuilder++;
      continue;
    }
    raws.push({
      source: TORONTO_LEADS_SOURCE,
      id,
      city: TORONTO_LEADS_CITY,
      province: TORONTO_LEADS_PROVINCE,
      issued: s(r, "ISSUED_DATE"),
      value: s(r, "EST_CONST_COST"),
      contractor: s(r, "BUILDER_NAME"),
      workType: workType(s(r, "WORK"), s(r, "STRUCTURE_TYPE")),
    });
  }
  return { ...foldPermits(raws, today), noBuilder };
}

export interface TorontoLeadsRun extends TorontoLeadsBatch {
  requests: number;
}

export async function collectTorontoPermitLeads(today: string, o: { delayMs?: number } = {}): Promise<TorontoLeadsRun> {
  const budget = new RequestBudget(MAX_REQUESTS);
  const start = permitWindowStart(today);
  const records: Rec[] = [];
  for (let offset = 0; ; offset += TORONTO_LEADS_PAGE) {
    const res = await openDataJson<{ success?: boolean; result?: { records?: Rec[] } }>(torontoLeadsUrl(offset), budget, { delayMs: o.delayMs, timeoutMs: 120_000 });
    const page = res.result?.records;
    if (!res.success || !Array.isArray(page)) throw new Error("Toronto permits: unexpected response");
    records.push(...page);
    const oldest = permitDate(page.at(-1)?.ISSUED_DATE);
    if (page.length < TORONTO_LEADS_PAGE || !oldest || oldest < start) break;
  }
  return { ...torontoLeadsBatch(records, today), requests: budget.used };
}
