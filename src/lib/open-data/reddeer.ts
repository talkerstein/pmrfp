/**
 * OPEN DATA: City of Red Deer building permits (AB-RD01). Open Government
 * Licence – The City of Red Deer (data.reddeer.ca/about, read 2026-12-07):
 * commercial use allowed, credit required. data.reddeer.ca has no robots.txt
 * (404, so no crawl rules). Not in the Oct 22 catalogue: found in the
 * December 2026 source hunt.
 *
 * THE API has no date filter and no sort:
 *   GET https://data.reddeer.ca/api/datasets/building-permits?skip=N&take=M
 * returns { totalCount, filterCount, buildingPermits: [...] } in permit-number
 * order, oldest first, at most 1,000 permits per request. Issue dates follow
 * permit numbers only roughly, so a run reads 1,000-permit pages from the END
 * of the list backwards and stops after the first page that holds no permit
 * issued in the 24-month window. Measured 2026-12-07: 49,339 permits; the
 * window reached 3,271 places back, so a run makes 6 requests (1 count + 5
 * pages), one a second.
 *
 * The usual permit-lead filter then applies (permits.ts: 24 months,
 * >= $10,000 since Dec 7, 2026, business contractor), after cancelled and expired permits are
 * set aside (no work is done under them). Offline dry run of this code on
 * the newest 5,000 permits, 2026-12-07: 464 leads (2,687 too old, 1,532
 * under $100,000 and 77 with no value, 173 cancelled or expired, 67 without
 * a business contractor), about 19 new leads a month.
 *
 * Fields read: permitNumber, permitDate, value, contractor, type, subType,
 * status. The response also carries the street address, block/plan/lot, the
 * land-use district and a free-text description; rawRedDeerPermits() drops
 * them at once. The work type is looked up in fixed lists (see TYPES), so
 * no text from the record is ever copied into it.
 */
import { OGL_RED_DEER } from "./attribution";
import { openDataJson, RequestBudget } from "./fetch";
import { foldPermits, permitDate, permitWindowStart, workType, type PermitBatch, type RawPermit } from "./permits";

export const REDDEER_SOURCE = "permits-lead-red-deer";
export const REDDEER_CITY = "Red Deer";
export const REDDEER_PROVINCE = "Alberta";
export const REDDEER_API = "https://data.reddeer.ca/api/datasets/building-permits";
export const REDDEER_DATASET_URL = "https://data.reddeer.ca/buildingpermits";
export const REDDEER_LICENCE = "Open Government Licence – The City of Red Deer";
export const REDDEER_ATTRIBUTION = OGL_RED_DEER;
/** The largest page the API returns. */
export const REDDEER_PAGE = 1000;
/** 6 requests measured; the cap leaves room for a busier year and stops a runaway loop. */
export const REDDEER_MAX_REQUESTS = 12;
/** Leads expected after the filter (464 in the offline dry run of 2026-12-07). */
export const REDDEER_ESTIMATED_ROWS = 1_000; // 769 kept at $10K, dry run Dec 7, 2026 (464 at $100K)

/** The fields read from each permit the API sends. */
export interface RedDeerPermit {
  permitNumber?: unknown;
  permitDate?: unknown;
  value?: unknown;
  contractor?: unknown;
  type?: unknown;
  subType?: unknown;
  status?: unknown;
}

interface RedDeerPage {
  totalCount?: unknown;
  buildingPermits?: unknown;
}

export const redDeerUrl = (skip: number, take: number): string =>
  `${REDDEER_API}?skip=${Math.max(0, Math.floor(skip))}&take=${Math.max(1, Math.floor(take))}`;

/** No work is done under these. */
const DEAD = /^(?:cancell?ed|expired)$/i;

/*
 * WORK TYPE: the City's subType field is half code, half free text. In the
 * 2026-12-07 sample it held tenants, food trucks and shop names ("COM-REN-
 * TENANT - <tenant>", "- MCO - <food truck>", "<shop name>" alone), some
 * with a person's first name in them. So nothing is ever copied from the
 * record: a permit's type and subType are LOOKED UP in the lists below, and
 * the work type is built only from our own words. Anything not on a list is
 * left out (the work type falls back to the permit type, or to nothing).
 * Lists built from every type and subType in the 5,000-permit sample.
 */
const TYPES: Readonly<Record<string, string>> = {
  RESIDENTIAL: "Residential",
  COMMERCIAL: "Commercial",
  "PUBLIC SERVICE": "Public service",
  INDUSTRIAL: "Industrial",
};

/** Coded subtypes, matched on the code at the start ("COM-REN-TENANT - <tenant>" reads COM-REN-TENANT). */
const CODES: Readonly<Record<string, string>> = {
  "COM-REN-TENANT": "Tenant improvement",
  "COM-REN": "Renovation",
  "COM-REN-OTHER": "Renovation",
  "COM-REN-DESIGN": "Renovation",
  "COM-REN-MULTI": "Renovation",
  "COM-REN-FULL": "Renovation",
  "COM-REN-BASE": "Base building renovation",
  "COM-REN-WINDOWS": "Windows",
  "COM-REN-TEMPORARY": "Temporary structure",
  "COM-REN-TENT": "Temporary structure",
  "COM-ADD-TEMPORARY": "Temporary structure",
  "COM-NEW-TEMPORARY": "Temporary structure",
  "COM-ADD": "Addition",
  "COM-ADD-OTHER": "Addition",
  "COM-ADD-DESIGN": "Addition",
  "COM-ADD-FULL": "Addition",
  "COM-ADD-TENANT": "Addition",
  "COM-NEW": "New building",
  "COM-NEW-FULL": "New building",
  "COM-NEW-BASE": "New building",
  "COM-NEW-OTHER": "New building",
  "COM-NEW-DESIGN": "New building",
  "COM-NEW-TENANT": "New building",
  "COM-NEW-MULTI": "New multi-unit building",
  "RES-NEW-MULTI": "New multi-unit building",
  "COM-DEMO": "Demolition",
  "COMM-DEMO": "Demolition",
  "RES-DEMO": "Demolition",
  "COM-COO": "Change of use",
  "COMM-COO": "Change of use",
  "COM-CH": "Change of use",
  "COM-CH-OCC": "Change of use",
  "RES-NEW-DETACHED": "New house",
  "RES-NEW-OTHER": "New construction",
  "RES-NEW-HOT": "Hot tub",
  "RES-NEW-DECK": "Deck",
  "RES-NEW-SOLAR": "Solar",
  "RES-NEW-BASEMENT": "Basement development",
  "RES-NEW-ACCESSORY": "Accessory building",
  "RES-NEW-MANUFACTURED": "Manufactured home",
  "RES-REN-OTHER": "Renovation",
  "RES-REN-DETACHED": "Renovation",
  "RES-REN-SEMI-DETACHED": "Renovation",
  "RES-REN-MULTI": "Renovation",
  "RES-REN-APARTMENT": "Renovation",
  "RES-REN-DECK": "Deck",
  "RES-REN-SOLAR": "Solar",
  "RES-REN-BASEMENT": "Basement development",
  "RES-REN-HOT": "Hot tub",
  "RES-REN-ACCESSORY": "Accessory building",
  "RES-REN-WINDOWS": "Windows",
  "RES-REN-MANUFACTURED": "Manufactured home",
  "RES-REN-SECONDARY": "Secondary suite",
  "RES-ADD-OTHER": "Addition",
  "RES-ADD-DETACHED": "Addition",
  "RES-ADD-DECK": "Deck",
  "RES-ADD-SOLAR": "Solar",
};

/** Plain-word subtypes, matched whole (after a leading "ONLY " or "- " and before any " - " tail). */
const PLAIN: Readonly<Record<string, string>> = {
  "RENO/ALTERATION": "Renovation",
  "KITCHEN RENOVATION": "Kitchen renovation",
  "BASEMENT DEVELOPMENT": "Basement development",
  "SECONDARY SUITE": "Secondary suite",
  "GARDEN SUITE": "Garden suite",
  "BACKYARD SUITE": "Backyard suite",
  "SINGLE FAMILY DWELLING": "Single-family house",
  "DETACHED DWELLING": "Detached house",
  "TOWN HOUSE": "Town house",
  DUPLEX: "Duplex",
  "MULTI-FAMILY ATTACHED": "Multi-family attached",
  "APARTMENT SINGLE UNIT": "Apartment unit",
  "APARTMENT BUILDING": "Apartment building",
  "CONDOMINIUM BUILDING": "Condominium building",
  "MANUFACTURED HOME": "Manufactured home",
  "ACCESSORY BUILDING": "Accessory building",
  "DETACHED GARAGE": "Detached garage",
  GARAGE: "Garage",
  SHED: "Shed",
  DECK: "Deck",
  SUNROOM: "Sunroom",
  ADDITION: "Addition",
  WINDOWS: "Windows",
  SOLAR: "Solar",
  "HOT TUB": "Hot tub",
  POOL: "Pool",
  "TENANT IMPROVEMENT": "Tenant improvement",
  "CHANGE OF USE": "Change of use",
  "CHG OF USE": "Change of use",
  "CHANGE OF OCCUPANCY": "Change of use",
  DEMOLITION: "Demolition",
  DEMO: "Demolition",
  "INTERIOR DEMOLITION": "Demolition",
  "INTERIOR DEMO": "Demolition",
};

const upper = (v: unknown) => String(v ?? "").replace(/\s+/g, " ").trim().toUpperCase();

/** "RESIDENTIAL" + "RES 1 UNIT" -> "Residential · 1 unit". Only our own words, never the record's text. */
export function redDeerWorkType(type: unknown, subType: unknown): string | null {
  const kind = TYPES[upper(type)] ?? null;
  const s = upper(subType).replace(/^(?:ONLY\s+|-\s*)/, "");
  const units = s.match(/^RES ([1-9]\d?) UNITS?$/);
  const code = s.match(/^(?:COM|COMM|RES)(?:-[A-Z]+)+/)?.[0];
  const what = units
    ? `${Number(units[1])} unit${units[1] === "1" ? "" : "s"}`
    : ((code && CODES[code]) || PLAIN[s.split(/\s+-\s+/)[0]] || null);
  return workType(kind, what);
}

/** The fields a lead may use and nothing else. Cancelled and expired permits are counted, not kept. */
export function rawRedDeerPermits(items: readonly RedDeerPermit[]): { raws: RawPermit[]; dead: number } {
  const raws: RawPermit[] = [];
  let dead = 0;
  for (const p of items) {
    if (DEAD.test(String(p.status ?? "").trim())) {
      dead++;
      continue;
    }
    raws.push({
      source: REDDEER_SOURCE,
      id: p.permitNumber,
      city: REDDEER_CITY,
      province: REDDEER_PROVINCE,
      issued: p.permitDate,
      value: p.value,
      contractor: p.contractor,
      workType: redDeerWorkType(p.type, p.subType),
    });
  }
  return { raws, dead };
}

/** Permit leads from a list of Red Deer permits, with a count of why the rest were dropped. */
export function redDeerBatch(items: readonly RedDeerPermit[], today: string): PermitBatch {
  const { raws, dead } = rawRedDeerPermits(items);
  const batch = foldPermits(raws, today);
  return dead ? { ...batch, read: batch.read + dead, skipped: { ...batch.skipped, "cancelled-or-expired": dead } } : batch;
}

export interface RedDeerRun extends PermitBatch {
  /** Permits on the City's whole list. */
  total: number;
  requests: number;
}

/** Read the newest pages until one has nothing from the 24-month window, then filter. */
export async function collectRedDeer(today: string, opts: { limit?: number; delayMs?: number } = {}): Promise<RedDeerRun> {
  const budget = new RequestBudget(REDDEER_MAX_REQUESTS);
  const get = (skip: number, take: number) => openDataJson<RedDeerPage>(redDeerUrl(skip, take), budget, { delayMs: opts.delayMs });
  const total = Number((await get(0, 1))?.totalCount);
  if (!Number.isInteger(total) || total < 1) throw new Error("data.reddeer.ca: no totalCount in the response");
  const start = permitWindowStart(today);
  const items: RedDeerPermit[] = [];
  for (let end = total; end > 0; ) {
    const skip = Math.max(0, end - REDDEER_PAGE);
    const rows = (await get(skip, end - skip))?.buildingPermits;
    if (!Array.isArray(rows)) throw new Error("data.reddeer.ca: unexpected response (no buildingPermits list)");
    items.push(...(rows as RedDeerPermit[]));
    end = skip;
    // Dates follow permit numbers only roughly: stop after a whole page with nothing in the window.
    if (!rows.some((r: RedDeerPermit) => (permitDate(r?.permitDate) ?? "") >= start)) break;
    if (opts.limit && items.length >= opts.limit) break;
  }
  return { ...redDeerBatch(items, today), total, requests: budget.used };
}
