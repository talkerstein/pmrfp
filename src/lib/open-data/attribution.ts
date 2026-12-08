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
