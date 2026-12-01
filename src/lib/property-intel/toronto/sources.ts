/**
 * PROPERTY INTEL: the four City of Toronto datasets the permit-history
 * lookup reads, pinned as they were verified live on 2026-11-29
 * (docs/intelligence/SOURCE_REGISTRY.yaml has the full record and
 * docs/intelligence/SOURCE_PROOFS/ the evidence).
 *
 * All four are CKAN datastore resources on
 * ckan0.cf.opendata.inter.prod-toronto.ca, whose robots.txt allows /api/.
 * package_show reports license_id "open-government-licence-toronto" for
 * each, refresh "Daily". datastore_search_sql is NOT available (403).
 *
 * `fields` is the schema we expect; the source check (health.ts) compares
 * the live schema with it and flags drift before anything is trusted.
 */
import { OGL_TORONTO } from "@/lib/open-data/attribution";

export const TORONTO_CKAN = "https://ckan0.cf.opendata.inter.prod-toronto.ca/api/3/action";
export const TORONTO_LICENCE = "Open Government Licence – Toronto";
export const TORONTO_LICENCE_URL = "https://open.toronto.ca/open-data-licence/";
export const TORONTO_ATTRIBUTION = OGL_TORONTO;

export type TorontoSourceId = "toronto-permits-active" | "toronto-permits-cleared" | "toronto-address-points" | "toronto-dev-applications";

export interface TorontoSource {
  id: TorontoSourceId;
  label: string;
  packageId: string;
  resourceId: string;
  datasetUrl: string;
  /** What a row is, and what its dates mean (never interchangeable). */
  semantics: string;
  /** Field ids we read, in the publisher's order (schema fingerprint). */
  fields: string[];
}

const PERMIT_FIELDS = [
  "_id", "PERMIT_NUM", "REVISION_NUM", "PERMIT_TYPE", "STRUCTURE_TYPE", "WORK", "STREET_NUM", "STREET_NAME", "STREET_TYPE",
  "STREET_DIRECTION", "POSTAL", "GEO_ID", "WARD_GRID", "APPLICATION_DATE", "ISSUED_DATE", "COMPLETED_DATE", "STATUS", "DESCRIPTION",
  "CURRENT_USE", "PROPOSED_USE", "DWELLING_UNITS_CREATED", "DWELLING_UNITS_LOST", "EST_CONST_COST", "ASSEMBLY", "INSTITUTIONAL",
  "RESIDENTIAL", "BUSINESS_AND_PERSONAL_SERVICES", "MERCANTILE", "INDUSTRIAL", "INTERIOR_ALTERATIONS", "DEMOLITION", "BUILDER_NAME",
];

export const TORONTO_SOURCES: Record<TorontoSourceId, TorontoSource> = {
  "toronto-permits-active": {
    id: "toronto-permits-active",
    label: "City of Toronto: Building Permits – Active Permits",
    packageId: "building-permits-active-permits",
    resourceId: "6d0229af-bc54-46de-9c2b-26759b01dd05",
    datasetUrl: "https://open.toronto.ca/dataset/building-permits-active-permits/",
    semantics:
      "Permits the City still has open (application through inspection). One row per permit number + revision. APPLICATION_DATE = applied, ISSUED_DATE = issued, COMPLETED_DATE = closed/cleared; any may be blank.",
    fields: PERMIT_FIELDS,
  },
  "toronto-permits-cleared": {
    id: "toronto-permits-cleared",
    label: "City of Toronto: Building Permits – Cleared Permits since 2017",
    packageId: "building-permits-cleared-permits",
    resourceId: "a96c0ba4-3026-402b-b09d-5b1268b8f810",
    datasetUrl: "https://open.toronto.ca/dataset/building-permits-cleared-permits/",
    semantics:
      "Permits the City cleared (closed, cancelled, refused, superseded, dormant, approved alternative solutions) from 2017 on. Permits cleared 2000-2016 are a separate CSV, not in the datastore, so not checked by the live lookup.",
    fields: PERMIT_FIELDS,
  },
  "toronto-address-points": {
    id: "toronto-address-points",
    label: "City of Toronto: Address Points (Municipal) – Toronto One Address Repository",
    packageId: "address-points-municipal-toronto-one-address-repository",
    resourceId: "0b3756af-9caf-4f0f-ac28-9c6617adede4",
    datasetUrl: "https://open.toronto.ca/dataset/address-points-municipal-toronto-one-address-repository/",
    semantics:
      "The City's official civic addresses. ADDRESS_POINT_ID is the GEO_ID that permits carry. One address can have several points (land and structure).",
    fields: [
      "_id", "ADDRESS_POINT_ID", "ADDRESS_ID", "ADDRESS_STRING_ID", "LINEAR_NAME_ID", "CENTRELINE_ID", "MAINT_STAGE", "ADDRESS_NUMBER",
      "LINEAR_NAME_FULL", "LO_NUM", "LO_NUM_SUF", "HI_NUM", "HI_NUM_SUF", "LINEAR_NAME", "LINEAR_NAME_TYPE", "LINEAR_NAME_DIR",
      "LINEAR_NAME_DESC", "CENTRELINE_SIDE", "CENTRELINE_MEASURE", "CENTRELINE_OFFSET", "GENERAL_USE_CODE", "GENERAL_USE", "CLASS_FAMILY",
      "CLASS_FAMILY_DESC", "ADDRESS_CLASS", "ADDRESS_CLASS_DESC", "ADDRESS_POINT_ID_LINK", "ADDRESS_ID_LINK", "PLACE_NAME", "PLACE_NAME_ALL",
      "ADDRESS_STATUS", "OBJECTID", "MUNICIPALITY", "MUNICIPALITY_NAME", "WARD", "WARD_NAME", "ADDRESS_FULL", "geometry",
    ],
  },
  "toronto-dev-applications": {
    id: "toronto-dev-applications",
    label: "City of Toronto: Development Applications",
    packageId: "development-applications",
    resourceId: "8907d8ed-c515-4ce9-b674-9f8c6eefcf0d",
    datasetUrl: "https://open.toronto.ca/dataset/development-applications/",
    semantics:
      "Planning applications (rezoning, site plan, subdivision, minor variance, consent...). DATE_SUBMITTED = received by the City. A planning status is not a building-permit status. No GEO_ID: matched on the street address only.",
    fields: [
      "_id", "APPLICATION_TYPE", "APPLICATION#", "STREET_NUM", "STREET_NAME", "STREET_TYPE", "STREET_DIRECTION", "POSTAL", "DATE_SUBMITTED",
      "STATUS", "X", "Y", "DESCRIPTION", "REFERENCE_FILE#", "FOLDERRSN", "WARD_NUMBER", "WARD_NAME", "COMMUNITY_MEETING_DATE",
      "COMMUNITY_MEETING_TIME", "COMMUNITY_MEETING_LOCATION", "APPLICATION_URL", "CONTACT_NAME", "CONTACT_PHONE", "CONTACT_EMAIL", "PARENT_FOLDER_NUMBER",
    ],
  },
};

/**
 * A link to the City's own copy of one evidence row ("toronto-permits-active:3276"),
 * so anyone can check a line of the report against the source. Null for an id we cannot map.
 */
export function evidenceUrl(evidenceId: string): string | null {
  const m = evidenceId.match(/^(toronto-[a-z-]+):(\d+)$/);
  const src = m ? TORONTO_SOURCES[m[1] as TorontoSourceId] : undefined;
  if (!m || !src) return null;
  const p = new URLSearchParams({ resource_id: src.resourceId, filters: JSON.stringify({ _id: Number(m[2]) }) });
  return `${TORONTO_CKAN}/datastore_search?${p.toString()}`;
}

/** The permit fields the lookup requests (BUILDER_NAME passes businessOnly() before display). */
export const PERMIT_READ_FIELDS = [
  "_id", "PERMIT_NUM", "REVISION_NUM", "PERMIT_TYPE", "STRUCTURE_TYPE", "WORK", "STREET_NUM", "STREET_NAME", "STREET_TYPE", "STREET_DIRECTION",
  "GEO_ID", "APPLICATION_DATE", "ISSUED_DATE", "COMPLETED_DATE", "STATUS", "DESCRIPTION", "CURRENT_USE", "PROPOSED_USE",
  "DWELLING_UNITS_CREATED", "DWELLING_UNITS_LOST", "EST_CONST_COST", "BUILDER_NAME",
];

/** Address-point fields the lookup requests. */
export const POINT_READ_FIELDS = [
  "_id", "ADDRESS_POINT_ID", "ADDRESS_NUMBER", "LO_NUM", "LO_NUM_SUF", "HI_NUM", "LINEAR_NAME", "LINEAR_NAME_TYPE", "LINEAR_NAME_DIR",
  "LINEAR_NAME_FULL", "ADDRESS_FULL", "ADDRESS_CLASS_DESC", "MUNICIPALITY_NAME", "WARD_NAME", "geometry",
];

/**
 * Development-application fields the lookup requests. CONTACT_NAME / _PHONE /
 * _EMAIL (the City planner) are deliberately NOT requested: the lookup links
 * to the City's own application page instead.
 */
export const APPLICATION_READ_FIELDS = [
  "_id", "APPLICATION_TYPE", "APPLICATION#", "STREET_NUM", "STREET_NAME", "STREET_TYPE", "STREET_DIRECTION", "DATE_SUBMITTED", "STATUS",
  "DESCRIPTION", "APPLICATION_URL", "WARD_NAME",
];
