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

// US phase 2 (Dec 8, 2026). Licences read on each dataset's metadata or the city's open-data policy.
/** item 1d6fc60b087c4bcaa22345f429a2ec5a: CC BY 4.0, attribution City of Miami, Department of Innovation and Technology. */
export const MIAMI_PERMITS_CREDIT = "Source: City of Miami, Department of Innovation and Technology, Building Permits Since 2014, licensed under CC BY 4.0 (creativecommons.org/licenses/by/4.0).";
/** item f7a785b863454d96a0fe3f5aa5368e7d: dedicated to the public domain (CC0). */
export const COLUMBUS_PERMITS_CREDIT = "Source: City of Columbus, Ohio Open Data, Building Permits, public domain (CC0).";
/** item df4bfccbe60b42a6a93fb7bc1fd84cc0: the City waived all copyright and related rights. */
export const MINNEAPOLIS_PERMITS_CREDIT = "Source: City of Minneapolis Open Data, CCS Permits, public domain (rights waived by the City).";
/** City of Las Vegas Open Data Policy section 3B: portal datasets are placed into the public domain. */
export const LAS_VEGAS_PERMITS_CREDIT = "Source: City of Las Vegas Open Data, Building Permits, public domain.";
/** item bdfad82b15344d37beb28d7f90b6c4be, Open Raleigh Data Policy: as-is, and the City may ask any user to stop using the data. */
export const RALEIGH_PERMITS_CREDIT = "Source: City of Raleigh Open Data, Building Permits, under the Open Raleigh Data Policy.";
/** data.cincinnati-oh.gov uhjb-xac9: licence "Public Domain", attribution City of Cincinnati. */
export const CINCINNATI_PERMITS_CREDIT = "Source: City of Cincinnati Open Data (data.cincinnati-oh.gov), Building Permits, public domain.";
/** data.brla.gov 7fq7-8j7r: licence "Public Domain", attribution Permits and Inspections. */
export const BATON_ROUGE_PERMITS_CREDIT = "Source: City of Baton Rouge and Parish of East Baton Rouge Open Data (data.brla.gov), Building Permits, public domain.";
/**
 * data.cityofnewyork.us rbx6-tga4: attribution "Department of Buildings (DOB)", no licence set. NYC's
 * open-data law (Admin Code 23-502) and the portal FAQ put no restriction on use; nyc.gov's site
 * terms reserve rights in site content. Rishon's call, Dec 8 2026: "NYC OK".
 */
export const NEW_YORK_PERMITS_CREDIT = "Source: NYC Open Data (data.cityofnewyork.us), NYC Department of Buildings, DOB NOW: Build \u2013 Approved Permits.";
/**
 * arcgis.com item 6db5f56e886446df88313ca279e59120: no licence, a disclaimer only (sentences quoted
 * word for word below, so they show wherever these permits do). Rishon, Dec 8 2026: "Miami dade perfect".
 */
export const MIAMI_DADE_DISCLAIMER =
  'Miami-Dade County provides this data for use "as is". Information found here should not be used for making financial or any other commitments. Miami-Dade County provides this information with the understanding that it is not guaranteed to be accurate, correct or complete and conclusions drawn from such information are the sole responsibility of the user.';
export const MIAMI_DADE_PERMITS_CREDIT = `Source: Miami-Dade County Open Data, Building Permits Issued By Miami-Dade County. ${MIAMI_DADE_DISCLAIMER}`;
