import { describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));

import {
  aggregateSuppliers,
  buildIndex,
  parseAmount,
  parseCsv,
  rowsFromCsv,
  rowsFromPublicSolicitations,
  supplierKey,
  tidySupplierName,
} from "@/lib/data/toronto-awards";

it("reads winning businesses and split awards from the City API", () => {
  const winning = {
    id: "city-record-1",
    Status: "Awarded",
    Solicitation_Document_Number: "3685082826",
    Posting_Title: "Citywide IT services",
    Client_Division: ["Technology Services"],
    Awarded_Suppliers: [
      { Successful_Bidder: "Compugen Inc.", Award_Amount: "$308,602.00 CAD", Date_Awarded: "2023-02-03" },
      { Successful_Bidder: "Another Systems Ltd", Award_Amount: 100_000, Date_Awarded: "", AwardedDate: "2023-02-04T13:00:00" },
      { Successful_Bidder: "Mr. John Smith", Award_Amount: 300 },
    ],
  };
  const rows = rowsFromPublicSolicitations([winning, { ...winning, id: "city-record-2", Status: "Cancelled" }]);
  expect(rows).toMatchObject([
    { doc: "3685082826", supplier: "Compugen Inc.", amount: 308_602, date: "2023-02-03", division: "Technology Services" },
    { doc: "3685082826", supplier: "Another Systems Ltd", amount: 100_000, date: "2023-02-04" },
  ]);
  // An IT supplier keeps its page but stays out of Google: building suppliers only.
  expect(aggregateSuppliers(rows).find(supplier => supplier.slug === "compugen-inc")?.indexable).toBe(false);
});

const HEADER =
  "_id,Document Number,RFx (Solicitation) Type,High Level Category,Successful Supplier,Award,Award Authority Obtained Date,Division,Buyer Name,Buyer Email,Buyer Phone Number,Solicitation Document Description,Supplier Address,Wards";

describe("parseCsv", () => {
  it("handles quotes, escaped quotes, embedded commas/newlines and CRLF", () => {
    const rows = parseCsv('a,b,c\r\n1,"x, y","say ""hi""\nthere"\r\n2,,\n');
    expect(rows).toEqual([
      ["a", "b", "c"],
      ["1", "x, y", 'say "hi"\nthere'],
      ["2", "", ""],
    ]);
  });
  it("strips a BOM and ignores a trailing blank line", () => {
    expect(parseCsv("﻿a,b\n1,2\n\n")).toEqual([["a", "b"], ["1", "2"]]);
  });
});

describe("parseAmount", () => {
  it("parses thousands separators and rejects blanks", () => {
    expect(parseAmount("771,931.57")).toBe(771931.57);
    expect(parseAmount("$1,000")).toBe(1000);
    expect(parseAmount("")).toBeNull();
    expect(parseAmount("n/a")).toBeNull();
    expect(parseAmount("0")).toBeNull();
  });
});

describe("supplier name normalisation", () => {
  it("merges legal-suffix and case variants", () => {
    expect(supplierKey("GUILD ELECTRIC LTD.")).toBe(supplierKey("Guild Electric Limited"));
    expect(supplierKey("Furfari Paving Co. Ltd.")).toBe(supplierKey("FURFARI PAVING CO LTD"));
    expect(supplierKey("Black and McDonald Ltd")).toBe(supplierKey("BLACK & MCDONALD LIMITED"));
    expect(supplierKey("The Hydro Group Inc.")).toBe(supplierKey("Hydro Group Inc"));
    expect(supplierKey("Sanscon Construction")).not.toBe(supplierKey("Sanscon Paving"));
  });
  it("title-cases SHOUTING names but keeps acronyms and mixed case", () => {
    expect(tidySupplierName("SANSCON CONSTRUCTION LIMITED")).toBe("Sanscon Construction Limited");
    expect(tidySupplierName("PAVE-TAR CONSTRUCTION LTD.")).toBe("Pave-Tar Construction Ltd.");
    expect(tidySupplierName("GFL ENVIRONMENTAL INC")).toBe("GFL Environmental Inc.");
    expect(tidySupplierName("BLACK & MCDONALD LTD.")).toBe("Black & McDonald Ltd.");
    expect(tidySupplierName("Compugen Inc.")).toBe("Compugen Inc.");
  });
});

describe("aggregateSuppliers", () => {
  const csv = [
    HEADER,
    '1,100,RFQ,Construction Services,GUILD ELECTRIC LTD.,"120,000.00",2024-05-01,Transportation Services,Jane Buyer,j@toronto.ca,416,"Traffic signal maintenance",,Ward 1 Etobicoke North',
    '2,101,RFT,Construction Services,Guild Electric Limited,80000,2025-02-03,Toronto Water,Jane Buyer,j@toronto.ca,416,"Pumping station electrical",,',
    "3,102,RFQ,Goods & Services,Tiny Supplies Inc.,900,2023-01-01,Parks,,,,Pens,,",
    "4,103,RFQ,Goods and Services,John Smith,5000,2023-01-01,Parks,,,,Consulting,,",
    "5,104,RFP,Professional Services,Big Consult Corp,400000,2022-06-30,City Planning,,,,Study,,",
  ].join("\n");
  const rows = rowsFromCsv(csv);
  const suppliers = aggregateSuppliers(rows);

  it("drops buyer contact fields and parses rows", () => {
    expect(rows).toHaveLength(5);
    expect(JSON.stringify(rows)).not.toContain("j@toronto.ca");
    expect(rows[0].wards).toBe(1);
    expect(rows[2].category).toBe("Goods and Services");
  });

  it("merges duplicates, totals and orders by value", () => {
    const guild = suppliers.find((s) => s.slug === "guild-electric-limited");
    expect(guild).toBeTruthy();
    expect(guild!.count).toBe(2);
    expect(guild!.total).toBe(200000);
    expect(guild!.latest).toBe("2025-02-03");
    expect(guild!.first).toBe("2024-05-01");
    expect(guild!.divisions.map((d) => d.name).sort()).toEqual(["Toronto Water", "Transportation Services"]);
    expect(suppliers[0].slug).toBe("big-consult-corp");
  });

  it("skips personal names and gates thin and non-building suppliers out of the index", () => {
    expect(suppliers.some((s) => /john/i.test(s.name))).toBe(false);
    expect(suppliers.find((s) => s.name === "Tiny Supplies Inc.")!.indexable).toBe(false);
    // A $400,000 professional-services study: big enough, but not building work.
    expect(suppliers.find((s) => s.name === "Big Consult Corp")!.indexable).toBe(false);
    expect(suppliers.find((s) => s.slug === "guild-electric-limited")!.indexable).toBe(true);
  });

  it("builds a compact index with recent awards linked to supplier slugs", () => {
    const idx = buildIndex(rows, suppliers);
    // John Smith's $5,000 is in no total, as he is in no list.
    expect(idx.rows).toBe(4);
    expect(idx.total).toBe(suppliers.reduce((sum, s) => sum + s.total, 0));
    expect(idx.divisions.find((d) => d.name === "Parks")).toEqual({ name: "Parks", count: 1, total: 900 });
    expect(idx.recent[0].slug).toBe("guild-electric-limited");
    expect(idx.suppliers[0]).not.toHaveProperty("awards");
  });
});

/**
 * Dec 2, 2026: the supplier page for Triumph Roofing listed 13 award rows for
 * 9 awards ($25.9M shown, $14.1M real). The City's CSV puts a document's whole
 * winner list on every row and repeats the row once per winner, so a tender
 * with three winners reached each of them three times. Fixture rows below
 * are shaped like the City's real rows for those documents.
 */
describe("awards the City's CSV repeats", () => {
  const CURRENT_HEADER =
    "_id,Document Number,RFx (Solicitation) Type,High Level Category,Award,Award Authority Obtained Date,Division,Buyer Name,Buyer Email,Buyer Phone Number,Solicitation Document Description,Supplier Address,Wards";
  const quote = (s: string) => `"${s.replace(/"/g, '""')}"`;
  const cell = (winners: object[]) => quote(JSON.stringify(JSON.stringify(winners)));
  const w = (name: string, amount: string, date: string) => ({
    Award_Amount: amount, AwardedDate: null, Cancellation_Date: null, Date_Awarded: date, Initial_Contract_Val: null,
    Successful_Bidder: name, city: "", country: "", postalCode: "", province: "", street: "",
  });
  /** One CSV row per winner, each carrying the full list, dated with that winner's own date (as the City's file does). */
  const doc = (id: number, docNo: string, division: string, winners: ReturnType<typeof w>[], description = "") =>
    winners.map(
      (x, i) =>
        `${id + i},${docNo},RFT,Construction Services,${cell(winners)},${x.Date_Awarded},${quote(division)},Buyer,b@toronto.ca,416,${quote(description)},,`,
    );

  const csv = [
    CURRENT_HEADER,
    ...doc(4393, "3903185060", "Facilities Design & Construction", [
      w("Applewood Roofing & Sheet Metal Ltd.", "2059463.00", "2019-02-05"),
      w("Applewood Roofing & Sheet Metal Ltd.", "991593.00", "2019-02-05"),
      w("Triumph Roofing & Sheet Metal Inc.", "3643970.00", "2019-02-05"),
    ]),
    ...doc(5854, "Notice2352019", "Facilities Design & Construction", [
      w("Brook Restoration Ltd.", "329800.00", "2020-01-20"),
      w("Triumph Roofing & Sheet Metal Inc.", "2204722.00", "2020-01-20"),
    ]),
    ...doc(5114, "1292019000", "Facilities Design & Construction", [w("Triumph Roofing & Sheet Metal Inc", "260386.00", "2019-07-10")]),
    // A roster with three suppliers qualified on different days: each keeps its own date.
    ...doc(22, "4509693485", "Parks, Forestry & Recreation", [
      w("Anacond Contracting Inc.", "$0.00", "2024-11-06"),
      w("Canada Construction Limited", "0.00", "2024-11-07"),
      w("South Central Inc. o/a SCI", "0.00", "2024-12-10"),
    ], "This RFSQ is an invitation by the City to qualify a minimum of suppliers"),
    // The same award entered twice in one list (second spelling, later date): one award, one amount.
    ...doc(51, "4746117483", "Transportation Services", [
      w("Martinway Contracting Ltd.", "$1,317,169.92 CAD", "2025-02-05"),
      w("MARTINWAY CONTRACTING LTD", "1317169.92", "2025-03-13"),
    ]),
  ].join("\n");
  const rows = rowsFromCsv(csv);
  const suppliers = aggregateSuppliers(rows);
  const bySlug = (slug: string) => suppliers.find((s) => s.slug === slug)!;

  it("lists each of Triumph Roofing's awards once, with only stated amounts in the total", () => {
    const triumph = bySlug("triumph-roofing-sheet-metal-inc");
    expect(triumph.awards.map((a) => [a.doc, a.amount])).toEqual([
      ["Notice2352019", 2_204_722],
      ["1292019000", 260_386],
      ["3903185060", 3_643_970],
    ]);
    expect(triumph.count).toBe(3);
    expect(triumph.total).toBe(3_643_970 + 2_204_722 + 260_386);
    expect(triumph.divisions).toEqual([{ name: "Facilities Design & Construction", count: 3, total: 6_109_078 }]);
  });

  it("keeps a supplier's different line amounts on one award without adding them into a new figure", () => {
    const applewood = bySlug("applewood-roofing-sheet-metal-ltd");
    expect(applewood.count).toBe(1);
    expect(applewood.awards).toHaveLength(1);
    expect(applewood.awards[0]).toMatchObject({ doc: "3903185060", amount: null, lines: [2_059_463, 991_593] });
    expect(applewood.total).toBe(2_059_463 + 991_593);
  });

  it("counts value, largest amount and divisions over every award, not only the listed ones", () => {
    const base = { type: "RFQ", category: "", description: "Roof repair", wards: 0, supplier: "Long Record Roofing Ltd." };
    // 30 awards in 10 divisions, newest first. Only the two oldest state a value, and they fall outside the 25 listed.
    const many = Array.from({ length: 30 }, (_, i) => ({
      ...base, doc: `D-${i}`, division: `Division ${i % 10}`, amount: i === 28 ? 100_000 : i === 29 ? 900_000 : null,
      date: `2026-${String(12 - Math.floor(i / 3)).padStart(2, "0")}-01`,
    }));
    const [s] = aggregateSuppliers(many);
    expect(s).toMatchObject({ count: 30, total: 1_000_000, valuedCount: 2, valuedTotal: 1_000_000, largest: 900_000, divisionCount: 10 });
    expect(s.awards).toHaveLength(25);
    expect(s.awards.some((a) => a.lines.length)).toBe(false);
    expect(s.divisions).toHaveLength(8);
    // The index stays compact.
    const [summary] = buildIndex(many, [s]).suppliers;
    for (const key of ["valuedCount", "valuedTotal", "largest", "divisionCount", "divisions", "awards"]) expect(summary).not.toHaveProperty(key);
  });

  it("states no largest amount when the City gives none", () => {
    expect(bySlug("anacond-contracting-inc")).toMatchObject({ valuedCount: 0, largest: null });
    // Two line amounts on one award: the larger line, not a sum the record doesn't give, and nothing to average.
    expect(bySlug("applewood-roofing-sheet-metal-ltd")).toMatchObject({ valuedCount: 0, valuedTotal: 0, largest: 2_059_463 });
  });

  it("gives each winner on a shared document its own award date", () => {
    expect(bySlug("anacond-contracting-inc").awards.map((a) => a.date)).toEqual(["2024-11-06"]);
    expect(bySlug("canada-construction-limited").awards.map((a) => a.date)).toEqual(["2024-11-07"]);
    expect(bySlug("south-central-inc-o-a-sci").awards.map((a) => a.date)).toEqual(["2024-12-10"]);
  });

  it("collapses an award the City entered twice to one award on its first date", () => {
    const martinway = bySlug("martinway-contracting-ltd");
    expect(martinway.count).toBe(1);
    expect(martinway.awards[0]).toMatchObject({ amount: 1_317_169.92, lines: [1_317_169.92], date: "2025-02-05" });
    expect(martinway.total).toBe(1_317_170);
  });

  it("counts awards, not repeated rows, on the index", () => {
    const idx = buildIndex(rows, suppliers);
    // 3903185060: Applewood + Triumph · Notice2352019: Brook + Triumph · 1292019000: Triumph
    // 4509693485: 3 suppliers · 4746117483: Martinway once
    expect(idx.rows).toBe(9);
    expect(idx.total).toBe(Math.round(2_059_463 + 991_593 + 3_643_970 + 329_800 + 2_204_722 + 260_386 + 1_317_169.92));
    const keys = idx.recent.map((a) => `${a.doc}|${a.slug}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("groups the same award from the City API and archive rows too", () => {
    const line = { doc: "D-1", type: "RFQ", category: "", date: "2026-01-02", division: "Parks", description: "Fence repair", wards: 0 };
    const merged = aggregateSuppliers([
      { ...line, supplier: "Fence Co Ltd", amount: 5_000 },
      { ...line, supplier: "FENCE CO LIMITED", amount: 5_000.4 },
      { ...line, supplier: "Fence Co Ltd", amount: null, description: "" },
    ]);
    expect(merged).toHaveLength(1);
    expect(merged[0]).toMatchObject({ count: 1, total: 5_000 });
    expect(merged[0].awards[0]).toMatchObject({ amount: 5_000, lines: [5_000], description: "Fence repair" });
  });
});
