import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { excelSerialToDate, readXlsxRows } from "@/lib/open-data/xlsx";

const fixture = () => new Uint8Array(readFileSync("test/unit/fixtures/open-data/regina-permits.xlsx"));

describe("readXlsxRows (first sheet of an .xlsx, no dependency)", () => {
  it("reads shared, inline and rich-text strings, numbers and blanks, by column letter", () => {
    const rows = readXlsxRows(fixture());
    expect(rows[0]).toEqual(["Permit Number", "Date Issued", "Estimated Cost of Construction", "Contact Type Description", "Name", "Location", "Permit Application Type", "Building Use", "Work Class"]);
    expect(rows).toHaveLength(12);
    expect(rows[1].slice(0, 5)).toEqual(["BP26-0001", "46328.5", "250000", "Contractor", "ACME BUILDERS LTD"]);
    expect(rows[1][7]).toBe("Commercial"); // inline string
    expect(rows[8][4]).toBe("SMITH & SONS CONSTRUCTION LTD"); // XML entity decoded
    expect(rows[9][4]).toBe("RICH TEXT CO INC"); // rich-text runs joined
    expect(rows[10][1]).toBe(""); // missing cell keeps its column
    expect(rows[10][2]).toBe("60000");
  });

  it("refuses something that is not a zip", () => {
    expect(() => readXlsxRows(new TextEncoder().encode("<html>not a spreadsheet</html>"))).toThrow(/not an xlsx/);
  });

  it("turns Excel day serials into dates (1900 system)", () => {
    expect(excelSerialToDate(46328.5)).toBe("2026-11-02");
    expect(excelSerialToDate(45444)).toBe("2024-06-01");
    expect(excelSerialToDate(Number.NaN)).toBeNull();
  });
});
