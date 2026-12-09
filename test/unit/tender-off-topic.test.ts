import { describe, expect, it } from "vitest";
import { classifyTender, type TenderRow } from "@/lib/tenders/canadabuys";
import { classifySam, type SamRow } from "@/lib/tenders/sam";
import { classifyLocalTitle } from "@/lib/tenders/local-html";
import { specificTrades } from "@/lib/tenders/shared";

/**
 * Off-topic tenders on the board (outside audit, Dec 8, 2026). Every title here
 * was read off pmrfp.com that day: river dredging, a dam, a trail bridge and
 * railcar parts sat next to roofing and HVAC work, tagged with a building trade.
 * The rule: waterway, rail and road work is not a building trade's bid, unless
 * the title itself names a trade ("Pearl Harbor roof repair" stays).
 */

const TODAY = "2026-12-08";

function sam(over: Partial<SamRow>): SamRow {
  return {
    NoticeId: "35b61ba2ddfe4e9cb9a84116122c3016",
    Title: "Z--Roof Replacement, Building 12",
    "Sol#": "W912DY26R0042",
    "Department/Ind.Agency": "DEPT OF DEFENSE",
    "Sub-Tier": "DEPT OF THE ARMY",
    Office: "W076 ENDIST HUNTSVILLE",
    PostedDate: "2026-12-01 10:00:00",
    Type: "Solicitation",
    ResponseDeadLine: "2027-01-15T14:00:00-05:00",
    ClassificationCode: "Z1AA",
    PopCity: "Huntsville",
    PopState: "AL",
    Active: "Yes",
    Link: "https://sam.gov/workspace/contract/opp/35b61ba2ddfe4e9cb9a84116122c3016/view",
    Description: "See the solicitation.",
    ...over,
  };
}

function cb(over: Partial<Record<string, string>>): TenderRow {
  return {
    "title-titre-eng": "Test",
    "referenceNumber-numeroReference": "cb-123-45678",
    "tenderClosingDate-appelOffresDateCloture": "2027-01-15T14:00:00",
    "procurementCategory-categorieApprovisionnement": "*CNST",
    "noticeType-avisType-eng": "Request for Proposal",
    "gsinDescription-nibsDescription-eng": "",
    "unspscDescription-eng": "",
    "regionsOfDelivery-regionsLivraison-eng": "*Ontario (except NCR)",
    "contractingEntityName-nomEntitContractante-eng": "Public Works and Government Services Canada",
    "noticeURL-URLavis-eng": "https://canadabuys.canada.ca/en/tender-opportunities/tender-notice/cb-123-45678",
    "tenderDescription-descriptionAppelOffres-eng": "Provide the services described.",
    ...over,
  } as TenderRow;
}

describe("classifySam: off-topic federal work stays off the board", () => {
  // Live on pmrfp.com/rfps?country=us on Dec 8, 2026, each under a building PSC code.
  const OFF_TOPIC: [title: string, psc: string][] = [
    ["Z--2027-2029 Maintenance Dredging, Anchorage Harbor, Alaska", "Z1KF"],
    ["Mississippi River, Baton Rouge to Gulf of Mexico, Southwest Pass Hopper Dredge Contract Nos. 8-2025 (OM25008)", "Z1KF"],
    ["Port Fourchon Navigation Channel, Maintenance Dredging FY26, Lafourche Parish, LA", "Z1KF"],
    ["Barataria Bay Waterway, Maintenance Dredging, Bar Channel", "Z2KF"],
    ["Humbolt Pacific Crest Trail Bridge Replacement", "Z2LB"],
    ["GAOA Tony Grove Dam Spillway Capacity & Seismic Mitigation, Uinta/Wasatch/Cache National Forest", "Y1KA"],
    ["Custer Gallatin National Forest Ashland and Sioux Road Maintenance", "Z1LB"],
    // The audit's wording for the rest (the rows had left the board by the time it was read).
    ["Coast Guard harbour dredging", "Z1KF"],
    ["Cave and Tunnel Rehabilitation, Mark Twain National Forest", "Z2PZ"],
    ["Abandoned Mine Closures, Coronado National Forest", "Z2PZ"],
    ["Repair Jetty and Levee, Sabine Pass", "Z2KF"],
    ["Z--Overhaul of rail cars and locomotive shop track", "Z1PZ"],
    ["USCGC Cutter Dockside Repairs", "Z1PZ"],
    ["Dry-dock repairs to the vessel MV Sentinel", "Z1PZ"],
  ];

  it.each(OFF_TOPIC)("drops %s", (Title, ClassificationCode) => {
    expect(classifySam(sam({ Title, ClassificationCode }), TODAY)).toEqual([]);
  });

  it("keeps building work at a place that only sounds like water, rail or road", () => {
    // All but the first three were live on the board Dec 8, 2026.
    expect(classifySam(sam({ Title: "Roof Replacement, Building 55, Joint Base Pearl Harbor-Hickam" }), TODAY)).toEqual(["roofing"]);
    expect(classifySam(sam({ Title: "Hoover Dam Visitor Center HVAC Replacement" }), TODAY)).toEqual(["hvac"]);
    expect(classifySam(sam({ Title: "Repair sewer line, Building 2101" }), TODAY)).toEqual(["plumbing"]);
    expect(classifySam(sam({ Title: "Tower Roof Replacement with Guardrails for USDA NAL Beltsville, MD" }), TODAY)).toEqual(["roofing"]);
    expect(classifySam(sam({ Title: "GAOA BRF Roofing Project Bitterroot National Forest" }), TODAY)).toEqual(["roofing"]);
    expect(classifySam(sam({ Title: "Research Triangle Park Forestry Sciences Laboratory HVAC Repair" }), TODAY)).toEqual(["hvac"]);
    expect(classifySam(sam({ Title: "Boise National Forest Lowman Office Accessibility Upgrades", ClassificationCode: "Z2AA" }), TODAY)).toEqual(["general-contracting"]);
    expect(classifySam(sam({ Title: "NTX VAMC Utility Tunnel Pump Room", ClassificationCode: "Z2DA" }), TODAY)).toEqual(["general-contracting"]);
    expect(classifySam(sam({ Title: "Construction - Pool Guardrail Replacement Project - Newport, RI", ClassificationCode: "Z2JZ" }), TODAY)).toEqual(["general-contracting"]);
  });

  it("still falls back to the PSC code when a title names nothing", () => {
    expect(classifySam(sam({ Title: "W912DY-26-R-0042", ClassificationCode: "J041" }), TODAY)).toEqual(["hvac"]);
    expect(classifySam(sam({ Title: "GAOA Powell Duplex Improvements, Nez Perce - Clearwater National Forest", ClassificationCode: "Z2FA" }), TODAY)).toEqual(["general-contracting"]);
  });
});

describe("classifyTender (CanadaBuys): civil and marine work stays off the board", () => {
  it("drops dredging, dams and harbour work even when a commodity code names a trade", () => {
    // "Coast Guard harbour dredging tagged Property Maintenance": the tag came from the code.
    expect(classifyTender(cb({
      "title-titre-eng": "Canadian Coast Guard - Harbour Dredging, Port Burwell",
      "procurementCategory-categorieApprovisionnement": "*SRV",
      "unspscDescription-eng": "*Facilities maintenance and repair services",
    }), TODAY)).toEqual([]);
    // Live on pmrfp.com/ontario, Dec 8, 2026.
    expect(classifyTender(cb({
      "title-titre-eng": "EQ754-270295 Nassau Mills Dam at Lock 22 Replacement",
      "unspscDescription-eng": "*Building construction and support and maintenance and repair services",
    }), TODAY)).toEqual([]);
    expect(classifyTender(cb({ "title-titre-eng": "Culvert replacement and road reconstruction, Highway 7", "unspscDescription-eng": "*Building maintenance" }), TODAY)).toEqual([]);
    expect(classifyTender(cb({ "title-titre-eng": "Request for Information - Building Maintenance Services", "procurementCategory-categorieApprovisionnement": "*SRV" }), TODAY)).toEqual([]);
  });

  it("keeps a named trade at an airport, harbour or marine site", () => {
    const srv = { "procurementCategory-categorieApprovisionnement": "*SRV" };
    expect(classifyTender(cb({ ...srv, "title-titre-eng": "Snow removal services - Greenwood Airfield" }), TODAY)).toEqual(["snow-removal"]);
    expect(classifyTender(cb({ ...srv, "title-titre-eng": "Janitorial services, Small Craft Harbours office, Yarmouth" }), TODAY)).toEqual(["cleaning-janitorial"]);
    expect(classifyTender(cb({ "title-titre-eng": "HVAC replacement - Marine Communications and Traffic Services Centre" }), TODAY)).toEqual(["hvac"]);
    // Live Dec 8, 2026: both stay.
    expect(classifyTender(cb({ "title-titre-eng": "EQ754-270900 Westlake Hall Sanitary and Stormwater Drains Replacement - Kingston Ontario", "unspscDescription-eng": "*Plumbing construction services" }), TODAY)).toContain("plumbing");
    expect(classifyTender(cb({ ...srv, "title-titre-eng": "EJ196-251407_Overhead Doors Maintenance_Shirley's Bay" }), TODAY)).toEqual(["garage-doors"]);
  });
});

describe("classifyLocalTitle: railcar parts are not HVAC", () => {
  it("drops the Ontario Northland railcar tender (live on /ontario Dec 8, 2026, tagged HVAC for 'Duct')", () => {
    expect(classifyLocalTitle("Fabrication of Stainless Steel Backliners and Duct Covers for Railcar Refurbishment", "2027-01-15", TODAY)).toEqual([]);
    expect(classifyLocalTitle("Rail Car Seat Reupholstery", "2027-01-15", TODAY)).toEqual([]);
  });

  it("keeps real duct work", () => {
    expect(classifyLocalTitle("Fume Hood Duct Replacement at the Science Building", "2027-01-15", TODAY)).toEqual(["hvac"]);
  });
});

describe("notices that are not yet a bid", () => {
  it("drops an advance notice or request for information even when it names a trade", () => {
    const srv = { "procurementCategory-categorieApprovisionnement": "*SRV" };
    // Both live on the board Dec 8, 2026.
    expect(classifyTender(cb({ ...srv, "title-titre-eng": "APN_ITM and Minor Repair Services of HVAC and Chiller Mechanical Systems" }), TODAY)).toEqual([]);
    expect(classifyTender(cb({ ...srv, "title-titre-eng": "Digital Marketplace RFI 2.0", "unspscDescription-eng": "*Building maintenance" }), TODAY)).toEqual([]);
    // The same work as a real bid stays.
    expect(classifyTender(cb({ ...srv, "title-titre-eng": "ITM and Minor Repair Services of HVAC and Chiller Mechanical Systems" }), TODAY)).toContain("hvac");
  });

  it("does not read ordinary words as an advance notice", () => {
    const srv = { "procurementCategory-categorieApprovisionnement": "*SRV" };
    expect(classifyTender(cb({ ...srv, "title-titre-eng": "Roof replacement - Napanee armoury" }), TODAY)).toEqual(["roofing"]);
  });
});

describe("specificTrades", () => {
  it("names the trades a title states outright, never the catch-alls", () => {
    expect(specificTrades("roof replacement and building rehabilitation")).toEqual(["roofing"]);
    expect(specificTrades("tunnel rehabilitation")).toEqual([]);
    expect(specificTrades("facility maintenance")).toEqual([]);
  });
});
