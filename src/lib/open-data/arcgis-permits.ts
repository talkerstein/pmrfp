/**
 * OPEN DATA: generic ArcGIS permit connector (pilot: 5 cities).
 *
 * One config entry per city turns a municipal ArcGIS FeatureServer /
 * MapServer permit layer into permit leads (permits.ts): the server filters
 * to value >= PERMIT_MIN_VALUE_CAD and the last 24 months BEFORE any row is sent, we page
 * through the result 1,000 rows at a time with one request a second, and a
 * run is capped at ARCGIS_MAX_REQUESTS requests per city.
 *
 * HOW TO ADD A CITY (≈10 minutes, no code):
 *   1. Find the permit layer's REST URL (…/FeatureServer/0 or …/MapServer/0)
 *      and open it with ?f=json: the layer must expose a CONTRACTOR (business)
 *      field AND a declared / construction VALUE field AND an issue date.
 *   2. Add an entry to ARCGIS_CITIES below: key, city, province, layerUrl,
 *      fields {id, issued, value, contractor, workType[]}, dateKind (how the
 *      date field filters: "date" for esriFieldTypeDate, "string-iso" for
 *      "2026-10-15", "string-compact" for "20261015"), the licence and the
 *      attribution the city requires, and estimatedRows (24-month filtered).
 *   3. Dry-run: node scripts/run-open-data.mjs arcgis --city=<key>
 *      (prints rows kept and a sample, writes nothing).
 *   4. Re-read the city's open-data licence (set licenceChecked) and add the
 *      credit to the Data sources block (src/lib/open-data/sources.ts).
 *
 * What is NEVER read: owner, applicant, street address and description
 * fields. outFields lists only the id, date, value, contractor and
 * work-type columns.
 */
import { COLUMBUS_PERMITS_CREDIT, LAS_VEGAS_PERMITS_CREDIT, MIAMI_DADE_PERMITS_CREDIT, MIAMI_PERMITS_CREDIT, MINNEAPOLIS_PERMITS_CREDIT, RALEIGH_PERMITS_CREDIT } from "./attribution";
import { openDataJson, RequestBudget } from "./fetch";
import { PERMIT_MIN_VALUE_CAD, foldPermits, permitWindowStart, workType, type PermitBatch, type RawPermit } from "./permits";

export const ARCGIS_PAGE = 1000;
export const ARCGIS_MAX_REQUESTS = 12;

export type DateKind = "date" | "string-iso" | "string-compact";

export interface ArcgisCity {
  key: string;
  /** award_history-style source key stored on every lead. */
  source: string;
  city: string;
  province: string;
  layerUrl: string;
  fields: { id: string; issued: string; value: string; contractor: string; workType: string[] };
  dateKind: DateKind;
  /** The layer's own OBJECTID field, for stable paging. */
  oidField: string;
  /** Credit shown wherever the data surfaces, exactly as the city's licence asks. */
  attribution: string;
  licence: string;
  /** false = the clause text was not read yet (listed for counsel). */
  licenceChecked: boolean;
  datasetUrl: string;
  /**
   * Expected leads after the filter (24 months, >= $5K, business contractor).
   * Measured Dec 7, 2026 at $5K (dry run): Surrey 1,242, Maple Ridge 441,
   * Airdrie 3,508, Kitchener 909. A run keeping over twice this fails.
   */
  estimatedRows: number;
  /** The value field is text on this layer: compare it as a number (Miami's TotalCost). */
  valueIsText?: boolean;
  /**
   * Read only permits issued in the last N days. The weekly write upserts and only prunes leads
   * past the 24-month window, so earlier leads stay and the city fills up week by week.
   */
  recentDays?: number;
  /** Request cap for this city (default ARCGIS_MAX_REQUESTS). */
  maxRequests?: number;
  /** Skip values over this: the value is typed by hand and a few rows are impossible (Miami-Dade). */
  maxValue?: number;
  /** One more where condition for this layer (Miami-Dade: main permits only). */
  extraWhere?: string;
  /** Tidies the contractor name before the business filter (Miami-Dade: "ACME\\, INC" -> "ACME, INC"). */
  contractorTidy?: (name: string) => string;
  enabled: boolean;
}

// US phase 2 (Dec 8, 2026, Rishon: "more US cities"): each run reads the last 90 days, so the
// board is about new work, and a city fills up week by week. Hunted with a robots-first brief;
// services*.arcgis.com serve no robots.txt (403 "Invalid URL"). Owner, applicant person-name,
// address and contact columns are never asked for (outFields). Counts are permits issued
// Nov 8 to Dec 8, 2026 at $5K+ with a contractor named.
const US_RECENT_DAYS = 90;

export const ARCGIS_CITIES: ArcgisCity[] = [
  {
    key: "surrey",
    source: "permits-lead-surrey",
    city: "Surrey",
    province: "British Columbia",
    layerUrl: "https://services5.arcgis.com/YRpe0VKTJytZSSIB/arcgis/rest/services/IssuedBuildingPermits/FeatureServer/0",
    fields: { id: "PermitNumber", issued: "IssuedDate", value: "ValueOfConstruction", contractor: "BuildingGeneralContractorOrganization", workType: ["SubDescription", "WorkDescription"] },
    dateKind: "string-compact",
    oidField: "ObjectId",
    attribution: "Contains information licensed under the Open Government License – City of Surrey.",
    licence: "Open Government Licence – City of Surrey",
    licenceChecked: false,
    datasetUrl: "https://opendata-surrey.hub.arcgis.com/datasets/f3ec200f59a342e38c52248f07fe610d",
    estimatedRows: 1_600,
    enabled: true,
  },
  {
    key: "maple-ridge",
    source: "permits-lead-maple-ridge",
    city: "Maple Ridge",
    province: "British Columbia",
    layerUrl: "https://geoservices.mapleridge.ca/server/rest/services/DataCatalog/EconomicDevelopment/MapServer/0",
    fields: { id: "PermitNumber", issued: "IssueDate", value: "ConstructionValue", contractor: "ContractorName", workType: ["SubDescription", "WorkDescription"] },
    dateKind: "date",
    oidField: "OBJECTID",
    attribution: "Contains information licensed under the Open Government Licence – Maple Ridge.",
    licence: "Open Government Licence – Maple Ridge",
    licenceChecked: false,
    datasetUrl: "https://data-mapleridge.opendata.arcgis.com/",
    estimatedRows: 600,
    enabled: true,
  },
  {
    key: "airdrie",
    source: "permits-lead-airdrie",
    city: "Airdrie",
    province: "Alberta",
    layerUrl: "https://services1.arcgis.com/bctnJobT0aahg98G/arcgis/rest/services/Airdrie_BuildingAndTradePermits/FeatureServer/0",
    fields: { id: "PermitNumber", issued: "DateIssued", value: "ConstructionValue", contractor: "Contractor", workType: ["Workclass", "ApplicationType"] },
    dateKind: "string-iso",
    oidField: "OBJECTID",
    attribution: "Contains information licensed under the Open Government Licence – City of Airdrie.",
    licence: "Open Government Licence – City of Airdrie",
    licenceChecked: false,
    datasetUrl: "https://data-airdrie.opendata.arcgis.com/",
    estimatedRows: 4_500,
    enabled: true,
  },
  {
    key: "grande-prairie",
    source: "permits-lead-grande-prairie",
    city: "Grande Prairie",
    province: "Alberta",
    layerUrl: "https://services7.arcgis.com/2IF4itZw5lplW9PO/arcgis/rest/services/2026_Inspection_Permits/FeatureServer/0",
    fields: { id: "PermitNumber", issued: "DateIssued", value: "VALUATION", contractor: "CONTRACTOR_NAME", workType: ["PermitType", "PermitWorkItemType"] },
    dateKind: "date",
    oidField: "RecordID",
    attribution: "Contains information licensed under the Open Government Licence – City of Grande Prairie.",
    licence: "Open Government Licence – City of Grande Prairie",
    licenceChecked: false,
    datasetUrl: "https://opendata.cityofgp.com/",
    estimatedRows: 1_000,
    // Off Dec 7, 2026: the City withdrew this layer. Every query answers
    // "Invalid URL" (it last worked Oct 23), and no permit dataset is left on
    // its ArcGIS Online account, its own map server (services.gpgis.com) or
    // opendata.cityofgp.com. Turn back on if the City republishes it.
    enabled: false,
  },
  {
    key: "kitchener",
    source: "permits-lead-kitchener",
    city: "Kitchener",
    province: "Ontario",
    layerUrl: "https://services1.arcgis.com/qAo1OsXi67t7XgmS/arcgis/rest/services/Building_Permits/FeatureServer/0",
    fields: { id: "PERMITNO", issued: "ISSUE_DATE", value: "CONSTRUCTION_VALUE", contractor: "CONTRACTOR", workType: ["PERMIT_TYPE", "SUB_WORK_TYPE"] },
    dateKind: "date",
    oidField: "OBJECTID",
    attribution: "Contains information licensed under the Open Government Licence – The Corporation of the City of Kitchener.",
    licence: "Open Government Licence – City of Kitchener",
    licenceChecked: false,
    datasetUrl: "https://open-kitchenergis.opendata.arcgis.com/datasets/KitchenerGIS::building-permits",
    estimatedRows: 1_200,
    enabled: true,
  },
  {
    // Building Permits Since 2014. Licence CC BY 4.0 (credit names the publisher and licence).
    // 1,374 in 30 days; TotalCost is text. CompanyName ~96% filled, ~98% companies.
    key: "miami",
    source: "permits-lead-miami",
    city: "Miami",
    province: "Florida",
    layerUrl: "https://services1.arcgis.com/CvuPhqcTQpZPT9qY/arcgis/rest/services/Building_Permits_Since_2014/FeatureServer/0",
    fields: { id: "PermitNumber", issued: "IssuedDate", value: "TotalCost", contractor: "CompanyName", workType: ["PropertyType", "WorkItems", "ScopeofWork"] },
    dateKind: "date",
    oidField: "ObjectId",
    valueIsText: true,
    recentDays: US_RECENT_DAYS,
    maxRequests: 20,
    attribution: MIAMI_PERMITS_CREDIT,
    licence: "CC BY 4.0 (City of Miami, Department of Innovation and Technology)",
    licenceChecked: true,
    datasetUrl: "https://www.arcgis.com/home/item.html?id=1d6fc60b087c4bcaa22345f429a2ec5a",
    estimatedRows: 4_500,
    enabled: true,
  },
  {
    // Building Permits Issued By Miami-Dade County, 2 previous years to present (item
    // 6db5f56e886446df88313ca279e59120), updated about daily. Unincorporated county and
    // county-permitted work. No licence, an "as is" disclaimer only, shown in the credit.
    // About 21% of rows name the literal "OWNER" (owner-builder): the business filter drops them.
    // Names escape commas with a backslash. EstimatedValue is text. Dec 8: 12,520 rows >= $5K in 90 days.
    key: "miami-dade",
    source: "permits-lead-miami-dade",
    city: "Miami-Dade County",
    province: "Florida",
    layerUrl: "https://services.arcgis.com/8Pc9XBTAsYuxx9Ny/arcgis/rest/services/miamidade_permit_data/FeatureServer/0",
    fields: { id: "PermitNumber", issued: "PermitIssuedDate", value: "EstimatedValue", contractor: "ContractorName", workType: ["ResidentialCommercial", "ApplicationTypeDescription", "ProposedUseDescription"] },
    dateKind: "date",
    oidField: "ObjectId",
    valueIsText: true,
    recentDays: US_RECENT_DAYS,
    maxRequests: 20,
    // Dec 8 dry run: $3.05B and two $580M rows (one a landscaping firm) were typos.
    maxValue: 250_000_000,
    // A trade sub-permit (electrical, plumbing, a fence) carries its master project's whole value
    // ($114M on a fence firm), so only main permits are read: Dec 8, 6,380 main vs 4,090 sub in 90 days.
    extraWhere: "MasterPermitNumber = '0000000000'",
    contractorTidy: (n) => n.replace(/\\,/g, ",").trim(),
    attribution: MIAMI_DADE_PERMITS_CREDIT,
    licence: "Miami-Dade County: no licence, \"as is\" disclaimer (shown); Owner's decision, Dec 8, 2026",
    licenceChecked: true,
    datasetUrl: "https://www.arcgis.com/home/item.html?id=6db5f56e886446df88313ca279e59120",
    // Count Dec 8 (last 90 days, main permits, business contractor, $5K to $250M): 6,380.
    estimatedRows: 6_500,
    enabled: true,
  },
  {
    // Building Permits. Public domain (CC0). 812 in 30 days. The company is APPLICANT_BUS_NAME
    // (in practice the contractor); APPLICANT_FULL_NAME is a person and is never asked for.
    key: "columbus",
    source: "permits-lead-columbus",
    city: "Columbus",
    province: "Ohio",
    layerUrl: "https://services1.arcgis.com/9yy6msODkIBzkUXU/arcgis/rest/services/Building_Permits/FeatureServer/0",
    fields: { id: "B1_ALT_ID", issued: "ISSUED_DT", value: "G3_VALUE_TTL", contractor: "APPLICANT_BUS_NAME", workType: ["B1_PER_TYPE", "B1_PER_SUB_TYPE", "GENERAL_TYPE"] },
    dateKind: "date",
    oidField: "OBJECTID",
    recentDays: US_RECENT_DAYS,
    attribution: COLUMBUS_PERMITS_CREDIT,
    licence: "Public domain (CC0)",
    licenceChecked: true,
    datasetUrl: "https://www.arcgis.com/home/item.html?id=f7a785b863454d96a0fe3f5aa5368e7d",
    estimatedRows: 2_500,
    enabled: true,
  },
  {
    // CCS Permits. The City waived all copyright. 773 in 30 days. applicantName is the contractor
    // or owner who pulled the permit: the business-name rule drops the people. fullName is never asked for.
    key: "minneapolis",
    source: "permits-lead-minneapolis",
    city: "Minneapolis",
    province: "Minnesota",
    layerUrl: "https://services.arcgis.com/afSMGVsC7QlRK1kZ/ArcGIS/rest/services/CCS_Permits/FeatureServer/0",
    fields: { id: "permitNumber", issued: "issueDate", value: "permit_Value", contractor: "applicantName", workType: ["permitType", "workType", "occupancyType"] },
    dateKind: "date",
    oidField: "OBJECTID",
    recentDays: US_RECENT_DAYS,
    attribution: MINNEAPOLIS_PERMITS_CREDIT,
    licence: "Public domain (City of Minneapolis waived all copyright)",
    licenceChecked: true,
    datasetUrl: "https://www.arcgis.com/home/item.html?id=df4bfccbe60b42a6a93fb7bc1fd84cc0",
    estimatedRows: 2_400,
    enabled: true,
  },
  {
    // Building Permits (a table). Public domain under the City's Open Data Policy, section 3B.
    // 376 permits in 30 days over ~2.5 rows each (foldPermits keeps one lead per APNO).
    // APPLICANT is the company that pulled the permit; NAME / LEGALOWNER (owners) and CONTACTINFO are never asked for.
    key: "las-vegas",
    source: "permits-lead-las-vegas",
    city: "Las Vegas",
    province: "Nevada",
    layerUrl: "https://services1.arcgis.com/F1v0ufATbBQScMtY/arcgis/rest/services/OpenData_Building_Permits_/FeatureServer/0",
    fields: { id: "APNO", issued: "ISSDTTM", value: "DECLVLTN", contractor: "APPLICANT", workType: ["APTYPE", "WORKTYPE"] },
    dateKind: "date",
    oidField: "ObjectId",
    recentDays: US_RECENT_DAYS,
    attribution: LAS_VEGAS_PERMITS_CREDIT,
    licence: "Public domain (City of Las Vegas Open Data Policy, section 3B)",
    licenceChecked: true,
    datasetUrl: "https://files.lasvegasnevada.gov/open-data/CLVOpenDataPolicy.pdf",
    estimatedRows: 1_200,
    enabled: true,
  },
  {
    // Building Permits on ArcGIS Online (the City's own maps.raleighnc.gov disallows all robots: never use it).
    // Open Raleigh Data Policy: as-is, and the City may require us to stop: one flag turns it off.
    // 284 in 30 days. Contractor phone/email columns are never asked for.
    key: "raleigh",
    source: "permits-lead-raleigh",
    city: "Raleigh",
    province: "North Carolina",
    layerUrl: "https://services.arcgis.com/v400IkDOw1ad7Yad/arcgis/rest/services/Building_Permits/FeatureServer/0",
    fields: { id: "permitnum", issued: "issueddate", value: "estprojectcost", contractor: "contractorcompanyname", workType: ["permittypemapped", "workclassmapped", "permitclassmapped"] },
    dateKind: "date",
    oidField: "OBJECTID",
    recentDays: US_RECENT_DAYS,
    attribution: RALEIGH_PERMITS_CREDIT,
    licence: "Open Raleigh Data Policy (as-is; the City may require us to stop)",
    licenceChecked: true,
    datasetUrl: "https://www.arcgis.com/home/item.html?id=bdfad82b15344d37beb28d7f90b6c4be",
    estimatedRows: 900,
    enabled: true,
  },
];

export const arcgisCity = (key: string): ArcgisCity | undefined => ARCGIS_CITIES.find((c) => c.key === key);

/** The first issue date a run asks for: the 24-month window, or the last `recentDays`. */
function windowStart(c: ArcgisCity, today: string): string {
  const full = permitWindowStart(today);
  if (!c.recentDays) return full;
  const recent = new Date(Date.parse(`${today}T00:00:00Z`) - c.recentDays * 86_400_000).toISOString().slice(0, 10);
  return recent > full ? recent : full;
}

/** The WHERE clause: value >= min AND issued on/after the window start, in the layer's own date type. */
export function whereClause(c: ArcgisCity, today: string, minValue: number): string {
  const from = windowStart(c, today);
  const date =
    c.dateKind === "date"
      ? `${c.fields.issued} >= timestamp '${from} 00:00:00'`
      : c.dateKind === "string-compact"
        ? `${c.fields.issued} >= '${from.replace(/-/g, "")}'`
        : `${c.fields.issued} >= '${from}'`;
  const value = c.valueIsText ? `CAST(${c.fields.value} AS FLOAT)` : c.fields.value;
  const cap = c.maxValue ? ` AND ${value} <= ${c.maxValue}` : "";
  const where = `${value} >= ${minValue}${cap} AND ${date}`;
  return c.extraWhere ? `${where} AND (${c.extraWhere})` : where;
}

export function outFields(c: ArcgisCity): string {
  return [c.oidField, c.fields.id, c.fields.issued, c.fields.value, c.fields.contractor, ...c.fields.workType].join(",");
}

/** The /query URL for one page (or the count when `count`). */
export function queryUrl(c: ArcgisCity, today: string, minValue: number, o: { offset?: number; count?: boolean } = {}): string {
  const q = new URLSearchParams({ f: "json", where: whereClause(c, today, minValue) });
  if (o.count) {
    q.set("returnCountOnly", "true");
  } else {
    q.set("outFields", outFields(c));
    q.set("returnGeometry", "false");
    q.set("orderByFields", c.oidField);
    q.set("resultOffset", String(o.offset ?? 0));
    q.set("resultRecordCount", String(ARCGIS_PAGE));
  }
  return `${c.layerUrl}/query?${q}`;
}

type Attrs = Record<string, unknown>;

/** Features -> raw permits (the permit filter then decides what is kept). */
export function rawPermits(c: ArcgisCity, features: { attributes?: Attrs }[]): RawPermit[] {
  return features.map((f) => {
    const a = f.attributes ?? {};
    return {
      source: c.source,
      id: a[c.fields.id],
      city: c.city,
      province: c.province,
      issued: a[c.fields.issued],
      value: a[c.fields.value],
      contractor: c.contractorTidy && typeof a[c.fields.contractor] === "string" ? c.contractorTidy(a[c.fields.contractor] as string) : a[c.fields.contractor],
      workType: workType(...c.fields.workType.map((f2) => a[f2])),
    };
  });
}

export interface ArcgisResult extends PermitBatch {
  city: string;
  /** Server-side count of rows matching value + window (before the business-name filter). */
  serverCount: number | null;
  requests: number;
}

/** Fetch and filter one city. `limit` stops paging after that many raw rows (dry runs, tests). */
export async function collectArcgisCity(c: ArcgisCity, today: string, o: { minValue?: number; limit?: number } = {}): Promise<ArcgisResult> {
  const minValue = o.minValue ?? PERMIT_MIN_VALUE_CAD;
  const budget = new RequestBudget(c.maxRequests ?? ARCGIS_MAX_REQUESTS);
  const count = await openDataJson<{ count?: number; error?: { message?: string } }>(queryUrl(c, today, minValue, { count: true }), budget);
  if (count.error) throw new Error(`${c.key}: ${count.error.message ?? "query error"}`);
  const raws: RawPermit[] = [];
  for (let offset = 0; ; offset += ARCGIS_PAGE) {
    const page = await openDataJson<{ features?: { attributes?: Attrs }[]; exceededTransferLimit?: boolean; error?: { message?: string } }>(
      queryUrl(c, today, minValue, { offset }),
      budget,
    );
    if (page.error) throw new Error(`${c.key}: ${page.error.message ?? "query error"}`);
    const features = page.features ?? [];
    raws.push(...rawPermits(c, features));
    if (features.length < ARCGIS_PAGE && !page.exceededTransferLimit) break;
    if (o.limit && raws.length >= o.limit) break;
  }
  const batch = foldPermits(o.limit ? raws.slice(0, o.limit) : raws, today, minValue);
  return { ...batch, city: c.city, serverCount: count.count ?? null, requests: budget.used };
}
