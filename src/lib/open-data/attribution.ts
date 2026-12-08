/**
 * OPEN DATA: the credit each licence requires, as literal strings with no
 * imports, so the local scripts can bundle them without dragging in the app.
 * test/unit/open-data.test.ts asserts these equal the strings the rest of
 * the site already uses (OGL_CANADA_ATTRIBUTION, TORONTO_ATTRIBUTION, ...).
 *
 * Wording is each licence's own "acknowledge the source" formula:
 *   OGL-Canada v2.0   "Contains information licensed under the Open Government Licence – Canada."
 *   OGL-Toronto       "Contains information licensed under the Open Government Licence – Toronto."
 *   OGL-Vancouver     "Contains information licensed under the Open Government Licence – Vancouver."
 *   OGL-Calgary       "Contains information licensed under the Open Government Licence – City of Calgary."
 *   OGL-Red Deer      "Contains information licensed under the Open Government Licence – The City of Red Deer."
 *                     (the statement data.reddeer.ca/about prescribes, read 2026-12-07)
 *   OGL-Regina        "Contains information licensed under the Open Government Licence – City of Regina."
 *                     (the statement regina.ca/.../open-government-licence prescribes, read 2026-12-07)
 * Municipal ArcGIS cities: see ARCGIS_CITIES (arcgis-permits.ts).
 */
export const OGL_CANADA = "Contains information licensed under the Open Government Licence – Canada.";
export const OGL_TORONTO = "Contains information licensed under the Open Government Licence – Toronto.";
export const OGL_VANCOUVER = "Contains information licensed under the Open Government Licence – Vancouver.";
export const OGL_CALGARY = "Contains information licensed under the Open Government Licence – City of Calgary.";
export const OGL_RED_DEER = "Contains information licensed under the Open Government Licence – The City of Red Deer.";
export const OGL_REGINA = "Contains information licensed under the Open Government Licence – City of Regina.";
// US cities (Dec 7, 2026). Licences read on each dataset's metadata (data.<city>/api/views/<id>.json).
/** data.seattle.gov 76t5-zqzr: licence "Public Domain", attribution "City of Seattle". */
export const SEATTLE_PERMITS_CREDIT = "Source: City of Seattle Open Data (data.seattle.gov), Building Permits, public domain.";
/** data.austintexas.gov 3syk-w9eu: licence "Public Domain U.S. Government" (usa.gov/government-works). */
export const AUSTIN_PERMITS_CREDIT = "Source: City of Austin, Texas Open Data (data.austintexas.gov), Issued Construction Permits, public domain.";
/**
 * data.cityofchicago.org ydr8-5enu: licence "See Terms of Use", the City's Data Terms of Use
 * (chicago.gov/city/en/narr/foia/data_disclaimer.html, read in a browser Dec 7, 2026). Reuse is
 * allowed; a site using the data must show the disclaimer below word for word, so it is part of
 * the credit and shows wherever Chicago permits do. The City may also ask us to stop at any time.
 */
export const CHICAGO_DISCLAIMER =
  "This site provides applications using data that has been modified for use from its original source, www.cityofchicago.org, the official website of the City of Chicago. The City of Chicago makes no claims as to the content, accuracy, timeliness, or completeness of any of the data provided at this site. The data provided at this site is subject to change at any time. It is understood that the data provided at this site is being used at one\u2019s own risk.";
export const CHICAGO_PERMITS_CREDIT = `Source: City of Chicago Data Portal (data.cityofchicago.org), Building Permits. ${CHICAGO_DISCLAIMER}`;
