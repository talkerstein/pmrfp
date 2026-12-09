import { describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));

import { aggregateSuppliers, buildIndex, isTorontoSupplierIndexable, torontoContractSlugsForSitemap, type TorontoRow } from "@/lib/data/toronto-awards";
import { isTorontoBuildingAward, torontoAwardTrades, torontoSupplierTrades } from "@/lib/tenders/toronto-trades";

/**
 * Dec 5, 2026 (Rishon's call): Google sees only the City of Toronto suppliers
 * that do building, maintenance or property-service work. Everyone else
 * (banks, payment companies, food, office supplies, software) keeps a page,
 * set to noindex and left out of the sitemap. Fictional names throughout.
 */

const row = (over: Partial<TorontoRow>): TorontoRow => ({
  supplier: "Fixture Co.",
  doc: "D1",
  type: "RFQ",
  category: "Goods and Services",
  amount: 300_000,
  date: "2025-03-01",
  division: "Corporate Real Estate Management",
  description: "",
  wards: 0,
  ...over,
});

describe("isTorontoBuildingAward", () => {
  it("says no to payment, banking, food, office and software work", () => {
    for (const description of [
      "Request for Proposals for the provision of payment card processing services for the City of Toronto.",
      "Provision of banking services for the City of Toronto.",
      "Supply and delivery of food products to City long-term care homes.",
      "Non-exclusive supply and delivery of office supplies and toner cartridges.",
      "Software licences, maintenance and support for the City's permit system.",
    ]) {
      expect(isTorontoBuildingAward({ category: "Goods and Services", description, supplier: "Northwind Holdings Inc." }), description).toBe(false);
    }
  });

  it("says no to consultants filed under Professional Services", () => {
    expect(isTorontoBuildingAward({ category: "Professional Services", description: "Engineering study of the Humber yard.", supplier: "Fixture Associates Ltd." })).toBe(false);
    expect(isTorontoBuildingAward({ category: "Professional Services", description: "", supplier: "Fixture Associates Ltd." })).toBe(false);
  });

  it("says yes to building and property-service work named in the text", () => {
    expect(isTorontoBuildingAward({ category: "Goods and Services", description: "Non-exclusive HVAC maintenance services at various City facilities." })).toBe(true);
    expect(isTorontoBuildingAward({ category: "Construction Services", description: "Request for Tenders for roof replacement at the Fixture Community Centre." })).toBe(true);
    // General contracting: the open-tender test knows it, the board's award test doesn't.
    expect(isTorontoBuildingAward({ category: "Construction Services", description: "General construction services for the Fixture Library renovation." })).toBe(true);
  });

  it("uses the City's own label when an award has no description (most before 2023)", () => {
    expect(isTorontoBuildingAward({ category: "Construction Services", description: "" })).toBe(true);
    expect(isTorontoBuildingAward({ category: "Goods & Services", description: "" })).toBe(false);
  });

  it("trusts a trade name whatever the City filed it under", () => {
    expect(isTorontoBuildingAward({ category: "Professional Services", description: "Request for Proposals for fire alarm inspection.", supplier: "Fixture Fire Protection Ltd." })).toBe(true);
    expect(isTorontoBuildingAward({ category: "Goods and Services", description: "Elevating devices maintenance and repair services.", supplier: "Fixture Elevator Corporation" })).toBe(true);
    expect(isTorontoBuildingAward({ category: "Goods and Services", description: "", supplier: "Fixture Electric Ltd." })).toBe(true);
  });

  it("accepts every award the board's own test accepts, so the contracts report and the pages agree", () => {
    let boardTook = 0;
    for (const description of [
      "Roof replacement at the Fixture Arena.",
      "Non-exclusive janitorial services at City-owned buildings.",
      "Supply and installation of fire alarm system upgrades at three shelters.",
      "Window replacement at the Fixture Civic Centre.",
      "Snow removal and de-icing services at City parking lots.",
    ]) {
      for (const category of ["Construction Services", "Goods and Services"]) {
        if (torontoAwardTrades({ category, description }).length) {
          boardTook++;
          expect(isTorontoBuildingAward({ category, description, supplier: "Northwind Holdings Inc." }), description).toBe(true);
        }
      }
    }
    expect(boardTook).toBeGreaterThanOrEqual(5);
  });
});

describe("names that are not a building trade (outside audit, Dec 8, 2026)", () => {
  // Real names read off pmrfp.com/toronto-contracts that day (public City of Toronto award records).
  const NOT_TRADES = [
    "852515 Ontario Limited O/A Action Collections & Receivables Management",
    "852515 Ontario Limited 0/A Action Collections & Receivables Management",
    "Credit Bureau of Canada Collections",
    "D&A Collections Corporation",
    "Stantec Consulting Ltd.",
    // Fictional, one per kind the rule names.
    "Northwind Bank of Canada",
    "Northwind Insurance Brokers Ltd.",
    "Fixture & Fixture LLP",
    "Northwind Staffing Solutions Inc.",
    "Fixture Credit Union Limited",
  ];

  it.each(NOT_TRADES)("%s is not a building supplier, whatever the City filed the award under", (supplier) => {
    // No description and "Construction Services" is the one case the City's label alone said yes.
    expect(isTorontoBuildingAward({ category: "Construction Services", description: "", supplier })).toBe(false);
    expect(isTorontoBuildingAward({ category: "Construction Services", description: "General construction services for the Fixture Library renovation.", supplier })).toBe(false);
  });

  it("loses no real building supplier: every name on /ontario and the list's first page, Dec 8, 2026", () => {
    for (const supplier of [
      "Limen Const. Ltd., Civil Division", "Sani Gear Inc.", "Ainsworth Inc.", "Butler Contracting Group Inc. C/O James Calverley",
      "Black and McDonald", "Forest Ridge Landscaping Inc.", "Furfari Paving Co. Ltd.", "Alberici Constructors Ltd.",
      "Bennett Construction Group Ltd.", "2489960 Ontario Inc.", "GFL Environmental Inc.", "Sanscon Construction Limited",
      "Fer-Pal Construction Ltd.", "North Tunnel Constructors ULC", "Guild Electric Limited", "Triumph Roofing & Sheet Metal Inc.",
      "Schindler Elevator Corporation", "JOE PACE & SONS CONTRACTING INC", "Miller Waste Collection Systems Inc.",
    ]) {
      expect(isTorontoBuildingAward({ category: "Construction Services", description: "", supplier }), supplier).toBe(true);
    }
    // A trade word in the name wins over "consultants".
    expect(isTorontoBuildingAward({ category: "Goods and Services", description: "", supplier: "Fixture Construction Consultants Inc." })).toBe(true);
  });

  it("debt and collection work is never read as a trade", () => {
    for (const description of [
      "Collection of unpaid false fire alarm fees and elevator licensing charges.",
      "Collection services for defaulted Provincial Offences Act fines at the electrical inspection office.",
      "Recovery of tax arrears and debts owed for snow removal and grass cutting done by the City.",
    ]) {
      expect(isTorontoBuildingAward({ category: "Goods and Services", description, supplier: "Northwind Holdings Inc." }), description).toBe(false);
    }
    // Waste collection is property service work and stays.
    expect(isTorontoBuildingAward({ category: "Goods and Services", description: "Waste collection services at City-owned buildings.", supplier: "Northwind Holdings Inc." })).toBe(true);
  });

  it("the recent awards shown on /ontario are building awards only", () => {
    const rows: TorontoRow[] = [
      row({ supplier: "Stantec Consulting Ltd.", doc: "R1", category: "Professional Services", description: "Engineering study of the Humber yard.", date: "2026-11-30", amount: 500_000 }),
      row({ supplier: "Prairie Research Associates PRA Inc.", doc: "R2", category: "Professional Services", description: "Program evaluation services.", date: "2026-11-29", amount: 400_000 }),
      row({ supplier: "Credit Bureau of Canada Collections", doc: "R3", category: "Construction Services", description: "", date: "2026-11-28", amount: 229_000 }),
      row({ supplier: "Forest Ridge Landscaping Inc.", doc: "R4", category: "Construction Services", description: "Park improvements at the Fixture Parkette.", date: "2026-11-27", amount: 300_000 }),
      row({ supplier: "Northwind Holdings Inc.", doc: "R5", category: "Construction Services", description: "Roof replacement at the Fixture Arena.", date: "2026-11-26", amount: 350_000 }),
    ];
    const recent = buildIndex(rows, aggregateSuppliers(rows)).recent.map((a) => a.supplier);
    expect(recent).toEqual(["Forest Ridge Landscaping Inc.", "Northwind Holdings Inc."]);
  });
});

describe("Toronto supplier pages: building suppliers only in Google", () => {
  const rows: TorontoRow[] = [
    row({ supplier: "Northwind Card Services Inc.", doc: "P1", description: "Provision of payment card processing services for the City of Toronto.", amount: 900_000 }),
    row({ supplier: "Northwind Card Services Inc.", doc: "P2", description: "Provision of payment card processing services for Toronto Parking.", amount: 700_000 }),
    row({ supplier: "Fixture Mechanical Ltd.", doc: "M1", category: "Construction Services", description: "Replacement of rooftop HVAC units at the Fixture Civic Centre.", amount: 400_000 }),
  ];
  const suppliers = aggregateSuppliers(rows);
  const payments = suppliers.find((s) => s.slug === "northwind-card-services-inc")!;
  const mechanical = suppliers.find((s) => s.slug === "fixture-mechanical-ltd")!;

  it("keeps the other supplier's page (viewable) but out of Google and the sitemap", () => {
    expect(payments).toBeTruthy();
    expect(payments.count).toBe(2);
    expect(isTorontoSupplierIndexable(payments)).toBe(false);
    expect(isTorontoSupplierIndexable(mechanical)).toBe(true);
    expect(torontoContractSlugsForSitemap(buildIndex(rows, suppliers), 100).map((s) => s.slug)).toEqual(["fixture-mechanical-ltd"]);
  });

  it("still needs 2+ building awards, or one of $250,000+", () => {
    const small = aggregateSuppliers([row({ supplier: "Fixture Painting Ltd.", category: "Construction Services", description: "Interior painting at a City shelter.", amount: 40_000 })]);
    expect(small[0].indexable).toBe(false);
  });
});

describe("torontoSupplierTrades (the supplier page's free alert box)", () => {
  it("names the trades the awards name, most frequent first, at most 3", () => {
    const trades = torontoSupplierTrades("Northwind Holdings Inc.", [
      { category: "Construction Services", description: "Roof replacement at the Fixture Arena." },
      { category: "Goods and Services", description: "Non-exclusive HVAC maintenance services at various City facilities." },
      { category: "Construction Services", description: "Roof replacement at the Fixture Library." },
      { category: "Goods and Services", description: "" },
    ]);
    expect(trades[0]).toBe("roofing");
    expect(trades).toContain("hvac");
    expect(trades.length).toBeLessThanOrEqual(3);
  });

  it("reads the company name first: most City awards before 2023 have no description", () => {
    expect(torontoSupplierTrades("Fixture Electric Ltd.", [{ category: "Construction Services", description: "" }])).toEqual(["electrical"]);
    expect(torontoSupplierTrades("Fixture Paving Ltd.", [])).toEqual(["concrete-and-asphalt"]);
    expect(torontoSupplierTrades("Fixture Elevator Corporation", [])).toEqual(["elevator-services"]);
  });

  it("puts general contracting after every specific trade", () => {
    expect(torontoSupplierTrades("Fixture Construction Ltd.", [
      { category: "Construction Services", description: "Roof replacement at the Fixture Arena." },
    ])).toEqual(["roofing", "general-contracting"]);
  });

  it("is empty for a supplier whose name and awards name no trade (the box then covers all of Ontario)", () => {
    expect(torontoSupplierTrades("Northwind Bank of Canada", [
      { category: "Goods and Services", description: "Provision of banking services for the City of Toronto." },
      { category: "Professional Services", description: "" },
    ])).toEqual([]);
  });
});
