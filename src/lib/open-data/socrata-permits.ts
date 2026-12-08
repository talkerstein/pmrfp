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
 */
import { OGL_CALGARY } from "./attribution";
import { openDataJson, RequestBudget } from "./fetch";
import { PERMIT_MIN_VALUE_CAD, foldPermits, permitWindowStart, workType, type PermitBatch, type RawPermit } from "./permits";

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
  fields: { id: string; issued: string; value: string; contractor: string; workType: string[] };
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
];

export const socrataCity = (key: string): SocrataCity | undefined => SOCRATA_CITIES.find((c) => c.key === key);

/** value >= min AND issued on/after the window start (floating timestamps compare as ISO text) AND a contractor. */
export function socrataWhere(c: SocrataCity, today: string, minValue: number): string {
  const value = c.valueIsText ? `${c.fields.value}::number` : c.fields.value;
  return `${value} >= ${minValue} AND ${c.fields.issued} >= '${permitWindowStart(today)}T00:00:00' AND ${c.fields.contractor} IS NOT NULL`;
}

const select = (c: SocrataCity) => [c.fields.id, c.fields.issued, c.fields.value, c.fields.contractor, ...c.fields.workType].join(",");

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
  return rows.map((r) => ({
    source: c.source,
    id: r[c.fields.id],
    city: c.city,
    province: c.province,
    issued: r[c.fields.issued],
    value: r[c.fields.value],
    contractor: r[c.fields.contractor],
    workType: workType(...c.fields.workType.map((f) => r[f])),
  }));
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
