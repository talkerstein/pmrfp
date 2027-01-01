/**
 * The source registry: every source PMRFP collects, has tested, or plans to
 * collect, with how, under what licence, and what it cannot tell us.
 *
 * Status words mean exactly this:
 *   integrated  real records passed the full pipeline in production (collector -> store -> project page)
 *   tested      the adapter runs end to end on real records here and in tests; production tables pending
 *   configured  adapter and field map written; not yet run on real records
 *   proposed    researched; adapter, licence check or both still to do
 *   manual      the publisher allows the data but not our robot; an admin uploads the files
 *   blocked     platform terms, robots rules or access wording rule it out; never fetched
 *
 * A source moves to "integrated" only by editing this file after a production
 * run shows real rows in intel_source_state (see deploy/vps/project-intelligence.sql).
 */
import { CANADIAN_CATALOGUE, type CatalogueRow } from "./catalogue.data";
import type { FieldRule, SourceDefinition, SourceStatus } from "../types";

const CKAN_ACTION = "https://ckan0.cf.opendata.inter.prod-toronto.ca/api/3/action";
const OGL_TORONTO = {
  name: "Open Government Licence – Toronto",
  url: "https://open.toronto.ca/open-data-licence/",
  evidence:
    "Dataset pages on open.toronto.ca list OGL-Toronto; commercial reuse with attribution. Same licence the tender board already relies on (src/lib/tenders/sources.ts).",
  attribution: "Contains information licensed under the Open Government Licence – Toronto.",
};

const BUYER_DROP: FieldRule[] = [
  { source: "Buyer Name", keep: null, reason: "City staff member's name: personal information, not needed to bid (same rule as the tender board)." },
  { source: "Buyer Email", keep: null, reason: "Often a named staff address; bidders use the portal route instead." },
  { source: "Buyer Phone Number", keep: null, reason: "Staff direct line: personal information." },
  { source: "_id", keep: null, reason: "Datastore row number; not stable across publisher reloads." },
];

export const TORONTO_SOLICITATIONS: SourceDefinition = {
  id: "toronto-bids-solicitations",
  name: "Toronto Bids Solicitations",
  publisher: "City of Toronto, Purchasing and Materials Management",
  jurisdiction: "City of Toronto",
  country: "CA",
  region: "ON",
  kind: "opportunity",
  platform: "CKAN datastore (open.toronto.ca)",
  method: "ckan_datastore",
  // Integrated 2026-12-03: first production run 819 rows seen, 814 projects (Dev, intel_source_state ok); a tender the City issued Dec 4 (6003485674) reached pmrfp.com/project-intel by the timer.
  status: "integrated",
  url: "https://open.toronto.ca/dataset/tobids-all-open-solicitations/",
  endpoint: `${CKAN_ACTION}/datastore_search?resource_id=f676f46c-de76-4e94-bba7-0a3951aa0603`,
  access: "Public API, no key. Polite User-Agent naming PMRFP; 2 requests/second at most.",
  licence: OGL_TORONTO,
  nativeId: "Document Number",
  expectedColumns: [
    "_id", "Document Number", "RFx (Solicitation) Type", "NOIP (Notice of Intended Procurement) Type", "Issue Date",
    "Submission Deadline", "High Level Category", "Solicitation Document Description", "Division", "Buyer Name",
    "Buyer Email", "Buyer Phone Number", "Wards",
  ],
  fields: [
    { source: "Document Number", keep: "reference" },
    { source: "RFx (Solicitation) Type", keep: "rfx_type" },
    { source: "NOIP (Notice of Intended Procurement) Type", keep: "notice_type" },
    { source: "Issue Date", keep: "issued_on" },
    { source: "Submission Deadline", keep: "closes_on" },
    { source: "High Level Category", keep: "category" },
    { source: "Solicitation Document Description", keep: "description" },
    { source: "Division", keep: "division" },
    { source: "Wards", keep: "wards" },
    ...BUYER_DROP,
  ],
  cadence: "Daily, 07:30 Toronto (publisher refreshes daily). Skipped when the resource version is unchanged.",
  pagination: "datastore_search, sort=_id, limit 500, offset checkpointed per resource version",
  checkpoint: "intel_source_state.checkpoint = {version, offset}",
  parserVersion: "toronto-sol/1",
  hostRate: 2,
  gaps: [
    "Deadline is a date only: the closing time of day is not in open data; confirm it on the City portal (Ariba).",
    "No budget or estimate field. PMRFP never fills one in.",
    "No bid documents, addenda or plan-taker lists; amendments show only as changed fields (usually the deadline).",
    "Rows leave the dataset when a solicitation closes; a missing row is recorded as missing, never as cancelled.",
    "Some descriptions lost curly quotes in the City's export (shown as a replacement character); repaired on display.",
  ],
};

export const TORONTO_AWARDS: SourceDefinition = {
  id: "toronto-bids-awards",
  name: "Toronto Bids Awarded Contracts",
  publisher: "City of Toronto, Purchasing and Materials Management",
  jurisdiction: "City of Toronto",
  country: "CA",
  region: "ON",
  kind: "award",
  platform: "CKAN datastore (open.toronto.ca)",
  method: "ckan_datastore",
  // Integrated 2026-12-03: first production run 6,552 rows seen, 6,515 new (Dev, intel_source_state ok); re-read Dec 4 after the City's Dec 4 update.
  status: "integrated",
  url: "https://open.toronto.ca/dataset/tobids-awarded-contracts/",
  endpoint: `${CKAN_ACTION}/datastore_search?resource_id=e211f003-5909-4bea-bd96-d75899d8e612`,
  access: "Public API, no key. Same host policy as the solicitations.",
  licence: OGL_TORONTO,
  nativeId: "Document Number",
  expectedColumns: [
    "_id", "Document Number", "RFx (Solicitation) Type", "High Level Category", "Award", "Award Authority Obtained Date",
    "Division", "Buyer Name", "Buyer Email", "Buyer Phone Number", "Solicitation Document Description", "Supplier Address",
    "Wards",
  ],
  fields: [
    { source: "Document Number", keep: "reference" },
    { source: "RFx (Solicitation) Type", keep: "rfx_type" },
    { source: "High Level Category", keep: "category" },
    { source: "Award", keep: "winners" },
    { source: "Award Authority Obtained Date", keep: "authority_on" },
    { source: "Division", keep: "division" },
    { source: "Solicitation Document Description", keep: "description" },
    { source: "Wards", keep: "wards" },
    { source: "Supplier Address", keep: null, reason: "Street address of the supplier; city and province are kept from the Award cell." },
    ...BUYER_DROP,
  ],
  cadence: "Daily, 07:45 Toronto. Skipped when the resource version is unchanged.",
  pagination: "datastore_search, sort=_id, limit 500, offset checkpointed per resource version",
  checkpoint: "intel_source_state.checkpoint = {version, offset}",
  parserVersion: "toronto-award/1",
  hostRate: 2,
  gaps: [
    "Two value bases: older rows give Award_Amount, newer rows give Initial_Contract_Val (the opening contract value, before options). They are never added together or mixed without saying which.",
    "Some rows carry no value at all, and a few carry a phone number in the value column (dropped as not a value).",
    "Winners that look like a private person are not shown (same rule as the contract-winner pages).",
    "No list of other bidders, bid prices or scores. PMRFP never infers them.",
  ],
};

export const TORONTO_PERMITS_LIVE: SourceDefinition = {
  id: "toronto-permits-live",
  name: "Toronto building permits (active and cleared), by address",
  publisher: "City of Toronto, Toronto Building",
  jurisdiction: "City of Toronto",
  country: "CA",
  region: "ON",
  kind: "permit",
  platform: "CKAN datastore (open.toronto.ca)",
  method: "live_lookup",
  status: "tested",
  url: "https://open.toronto.ca/dataset/building-permits-active-permits/",
  endpoint: "datastore_search by address (src/lib/property-intel/lookup.ts)",
  access: "Live, address-scoped calls with a call budget; nothing copied in bulk.",
  licence: OGL_TORONTO,
  cadence: "On demand when a project page or answer needs a site's permits; 6-hour cache.",
  parserVersion: "property-intel",
  hostRate: 4,
  gaps: [
    "Only works when the solicitation names a street address.",
    "A permit at the same address is a suggested link, never a confirmed one: an address can host many unrelated jobs.",
    "Applicant and owner names are never shown (businesses only rule, docs/intelligence/DECISIONS.md).",
  ],
  catalogueId: "SRC-205",
  priority: "P0",
};

export const TORONTO_PLANNING_LIVE: SourceDefinition = {
  ...TORONTO_PERMITS_LIVE,
  id: "toronto-planning-live",
  name: "Toronto development applications, by address",
  publisher: "City of Toronto, City Planning",
  kind: "planning_application",
  url: "https://open.toronto.ca/dataset/development-applications/",
  gaps: [
    "Only works when the solicitation names a street address.",
    "Planning status can lag the Application Information Centre by days.",
    "Suggested link only, for the same reason as permits.",
  ],
  catalogueId: "SRC-206",
};

/* ------------------------------------------------------------ the catalogue */

const PLATFORM_TERMS =
  "Platform terms bar reuse, or robots / 'access only' wording; ruled out Oct 6, 2026 (docs/data-refresh/COST-AND-LICENCES.md).";
const BIDS_AND_TENDERS_HOST =
  "Hosted on the bids&tenders platform, whose terms bar reuse; Ontario municipalities on bid platforms were rejected Nov 30 (docs/data-refresh/TENDER-SOURCES-2026-11-30.md). Route: the issuer's own open data or written permission plus a non-platform feed.";

/** Repo evidence that decides a catalogue row's status. Anything not listed stays "proposed". */
const OVERRIDES: Record<string, { status: SourceStatus; note: string; replacedBy?: string }> = {
  "SRC-001": {
    status: "manual",
    note: "OGL-Canada data, but canadabuys.canada.ca robots.txt allows only Googlebot and bingbot (re-checked 2026-10-16, src/lib/tenders/canadabuys-access.ts). Owner's decision of Dec 7, 2026: one daily download of the open-tender file when CANADABUYS_DIRECT_FETCH=open. Without it, files are uploaded at /admin/canadabuys.",
  },
  "SRC-002": { status: "manual", note: "Same host and robots rule as CanadaBuys tender notices. The Dec 7, 2026 decision does not cover this file; it would arrive through the admin upload once wired to project intelligence." },
  "SRC-003": { status: "manual", note: "Same host and robots rule as CanadaBuys tender notices. The Dec 7, 2026 decision does not cover this file." },
  "SRC-011": { status: "blocked", note: PLATFORM_TERMS },
  "SRC-012": { status: "blocked", note: PLATFORM_TERMS },
  "SRC-019": { status: "blocked", note: PLATFORM_TERMS },
  "SRC-169": { status: "blocked", note: PLATFORM_TERMS },
  "SRC-170": { status: "blocked", note: PLATFORM_TERMS },
  "SRC-171": { status: "blocked", note: PLATFORM_TERMS },
  "SRC-172": { status: "blocked", note: PLATFORM_TERMS },
  "SRC-017": { status: "proposed", note: "Nova Scotia awards already feed the tender board (Socrata). Next: an adapter into project intelligence." },
  "SRC-021": { status: "proposed", note: "SEAO notices already feed the tender board (CC BY 4.0 weekly files). Next adapter after Toronto." },
  "SRC-024": { status: "proposed", note: "SEAO open data (CC BY 4.0) is already downloaded weekly for the board; highest-value next adapter (awards + amendments in one feed)." },
  "SRC-026": { status: "integrated", note: "Collected through the City's open-data API instead of the notice pages.", replacedBy: "toronto-bids-solicitations" },
  "SRC-205": { status: "tested", note: "Looked up live by address.", replacedBy: "toronto-permits-live" },
  "SRC-206": { status: "tested", note: "Looked up live by address.", replacedBy: "toronto-planning-live" },
};
for (const id of ["SRC-027", "SRC-028", "SRC-029", "SRC-030", "SRC-031", "SRC-034", "SRC-035", "SRC-036", "SRC-037", "SRC-038", "SRC-039", "SRC-044", "SRC-045"]) {
  OVERRIDES[id] = { status: "blocked", note: BIDS_AND_TENDERS_HOST };
}

const REGION_CODES = new Set(["AB", "BC", "MB", "NB", "NL", "NS", "NT", "NU", "ON", "PE", "QC", "SK", "YT"]);

function fromCatalogue(row: CatalogueRow): SourceDefinition | null {
  const o = OVERRIDES[row.catalogueId];
  if (o?.replacedBy) return null;
  const kind = /award/i.test(row.recordType)
    ? "award"
    : /permit/i.test(row.name)
      ? "permit"
      : /development|planning|application/i.test(row.name)
        ? "planning_application"
        : /signal|pipeline|market/i.test(row.recordType + row.name)
          ? "project_signal"
          : "opportunity";
  return {
    id: `catalogue-${row.catalogueId.toLowerCase()}`,
    name: row.name,
    publisher: row.name,
    jurisdiction: row.region,
    country: "CA",
    region: REGION_CODES.has(row.region) ? row.region : "CA",
    kind,
    platform: row.group,
    method: /socrata|api|ckan|arcgis|opendatasoft|csv|xml|json/i.test(row.route)
      ? "json_api"
      : /licensed feed|tenant/i.test(row.route)
        ? "licensed_feed"
        : "notice_page",
    status: o?.status ?? "proposed",
    url: row.url,
    access: row.access,
    licence: {
      name: "Not yet checked",
      url: row.url,
      evidence: "Research catalogue: 'Check current terms, licence, robots and permitted republication before production'.",
    },
    cadence: row.cadence,
    gaps: [row.verification],
    note: o?.note ?? `Researched route: ${row.route}. Licence, robots and field rights still to check.`,
    catalogueId: row.catalogueId,
    priority: row.priority,
  };
}

export const COLLECTED_SOURCES: SourceDefinition[] = [TORONTO_SOLICITATIONS, TORONTO_AWARDS];
export const LIVE_SOURCES: SourceDefinition[] = [TORONTO_PERMITS_LIVE, TORONTO_PLANNING_LIVE];

export const SOURCE_REGISTRY: SourceDefinition[] = [
  ...COLLECTED_SOURCES,
  ...LIVE_SOURCES,
  ...CANADIAN_CATALOGUE.map(fromCatalogue).filter((s): s is SourceDefinition => s !== null),
];

export function sourceById(id: string): SourceDefinition | undefined {
  return SOURCE_REGISTRY.find((s) => s.id === id);
}

export function registryCounts(): Record<SourceStatus, number> {
  const counts: Record<SourceStatus, number> = { integrated: 0, tested: 0, configured: 0, proposed: 0, manual: 0, blocked: 0 };
  for (const s of SOURCE_REGISTRY) counts[s.status]++;
  return counts;
}
