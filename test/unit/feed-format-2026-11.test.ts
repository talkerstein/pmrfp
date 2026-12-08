/**
 * Source format changes found by the live feed probe on 2026-11-29:
 * - The City of Toronto awards CSV dropped its "Successful Supplier" column;
 *   winners now sit as double-encoded JSON in the "Award" cell.
 * - SEAO's dataset page can sit behind a bot challenge; re-reading the saved
 *   October file list must not archive newer listings.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));

import { parseAwardCell, rowsFromCsv } from "@/lib/data/toronto-awards";
import { parseToronto } from "@/lib/contract-history/sources/municipal";
import { parseCsv } from "@/lib/tenders/csv";
import { assertSeaoListFresh, SEAO_SAVED_MAX_AGE_DAYS } from "@/lib/tenders/seao";
import { classifyTorontoAward, torontoAwardToRfpInsert, withAwardWinners } from "@/lib/tenders/toronto";

const HEADER = "_id,Document Number,RFx (Solicitation) Type,High Level Category,Award,Award Authority Obtained Date,Division,Buyer Name,Buyer Email,Buyer Phone Number,Solicitation Document Description,Supplier Address,Wards";
const quote = (s: string) => `"${s.replace(/"/g, '""')}"`;
/** The City's encoding: the winner list as JSON, then that JSON as a JSON string. */
const awardCell = (winners: object[]) => quote(JSON.stringify(JSON.stringify(winners)));
const winner = (name: string, amount: string | null, initial: string | null = null, date: string | null = null) => ({
  Award_Amount: amount, AwardedDate: date, Cancellation_Date: null, Date_Awarded: null, Initial_Contract_Val: initial,
  Successful_Bidder: name, city: "TORONTO", country: "CANADA", postalCode: "M1M 1M1", province: "ON", street: "1 MAIN ST",
});
const CSV = [
  HEADER,
  `1,9001,RFT,Construction Services,${awardCell([winner("ORIN CONTRACTORS CORP.", null, "11618750.00")])},2025-12-18,Parks,Jane Buyer,j@toronto.ca,416,${quote("Roof replacement at the Scarborough Civic Centre including new roofing membrane, flashing and insulation")},,Ward 24`,
  `2,9002,RFQ,Construction Services,${awardCell([winner("Small Roofing Ltd", "120,000.00"), winner("Big Roofing Inc", "900,000.00"), winner("Mr. John Smith", "5000")])},2026-03-02,Facilities,,,,${quote("Roof repairs and roofing maintenance at various City facilities")},,`,
  `3,9003,RFQ,Goods and Services,${awardCell([winner("Mr. Jane Doe", "800")])},2026-04-01,Parks,,,,${quote("Roof repairs at a parks washroom building")},,`,
].join("\n");

describe("Toronto awards CSV, current format", () => {
  it("reads winners from the Award cell, falling back to the initial contract value", () => {
    expect(parseAwardCell("450,000.00")).toBeNull();
    expect(parseAwardCell("")).toBeNull();
    expect(parseAwardCell(JSON.stringify(JSON.stringify([winner("A Co", null, "99.50", "2026-01-02")])))).toEqual([
      { supplier: "A Co", amount: "99.50", date: "2026-01-02" },
    ]);
    const rows = rowsFromCsv(CSV);
    expect(rows.map((r) => [r.doc, r.supplier, r.amount])).toEqual([
      ["9001", "ORIN CONTRACTORS CORP.", 11618750],
      ["9002", "Small Roofing Ltd", 120000],
      ["9002", "Big Roofing Inc", 900000],
      ["9002", "Mr. John Smith", 5000],
      ["9003", "Mr. Jane Doe", 800],
    ]);
    expect(JSON.stringify(rows)).not.toContain("j@toronto.ca");
  });

  it("gives the tender board single-winner business contracts only, like the Bids API fallback", () => {
    const rows = withAwardWinners(parseCsv(CSV));
    expect(rows.map((r) => [r["Successful Supplier"], r.Award])).toEqual([
      ["ORIN CONTRACTORS CORP.", "11618750"],
      [undefined, ""],
      [undefined, ""],
    ]);
    const today = "2026-11-29";
    const kept = rows.filter((r) => classifyTorontoAward(r, today).length);
    expect(kept).toHaveLength(1);
    expect(torontoAwardToRfpInsert(kept[0], today)?.summary).toContain("to ORIN CONTRACTORS CORP. — $11,618,750 CAD");
    expect(JSON.stringify(kept)).not.toContain("John Smith");
  });

  it("feeds award history again (it read nothing from the new format before)", () => {
    const batch = parseToronto(CSV, { since: "2025-11-29", asOf: "2026-11-29" });
    expect(batch.awards.length).toBeGreaterThanOrEqual(2);
    expect(batch.awards.map((a) => a.winner_business_name)).toContain("ORIN CONTRACTORS CORP.");
  });
});

describe("SEAO file list", () => {
  const today = "2026-11-29";
  it("holds archiving during short catalogue lag and refuses older files", () => {
    expect(() => assertSeaoListFresh({ livePage: true, newest: "20261005" }, today)).not.toThrow();
    expect(assertSeaoListFresh({ livePage: false, newest: "20261113" }, today)).toMatch(/kept listings missing/);
    expect(() => assertSeaoListFresh({ livePage: false, newest: "20261108" }, today)).toThrow(/nothing was refreshed or archived/);
    expect(() => assertSeaoListFresh({ livePage: false, newest: null }, today)).toThrow();
    const fresh = new Date(Date.parse(`${today}T00:00:00Z`) - (SEAO_SAVED_MAX_AGE_DAYS - 1) * 86_400_000).toISOString().slice(0, 10).replace(/-/g, "");
    expect(assertSeaoListFresh({ livePage: false, newest: fresh }, today)).toBeNull();
  });
});
