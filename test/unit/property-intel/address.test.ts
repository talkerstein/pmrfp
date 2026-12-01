import { describe, expect, it } from "vitest";
import { addressPointNumber, parseAddress, permitStreetNums, pointNumbers, type ParsedAddress } from "@/lib/property-intel/address";

const ok = (raw: string): ParsedAddress => {
  const r = parseAddress(raw);
  if (!r.ok) throw new Error(`expected ${raw} to parse, got ${r.reason}`);
  return r.address;
};

describe("parseAddress: golden cases from the City's own address forms", () => {
  it("reads the competitor example", () => {
    const a = ok("5 Stratheden Rd");
    expect(a).toMatchObject({ civic: 5, streetName: "STRATHEDEN", streetType: "RD", direction: null, unit: null, display: "5 Stratheden Rd" });
  });

  it("keeps East and West apart", () => {
    expect(ok("100 King Street West").direction).toBe("W");
    expect(ok("100 King St E").direction).toBe("E");
    expect(ok("100 King St").direction).toBeNull();
  });

  it("keeps a civic suffix: 12A is not 12", () => {
    const a = ok("12A Balsam Ave");
    expect(a.civic).toBe(12);
    expect(a.civicSuffix).toBe("A");
    expect(addressPointNumber(a)).toBe("12A");
    expect(permitStreetNums(a)).toEqual(["12A", "12 A"]);
  });

  it("reads a close same-side pair as a civic range, the City's multi-address form", () => {
    const a = ok("104-110 Queen St E");
    expect(a).toMatchObject({ civic: 104, rangeTo: 110, unit: null });
    expect(permitStreetNums(a)).toContain("104-110");
    expect(a.notes).toContainEqual({ code: "range", from: 104, to: 110 });
  });

  it("reads unit-dash-civic the Canada Post way", () => {
    const a = ok("1205-100 Harbour St");
    expect(a).toMatchObject({ civic: 100, unit: "1205", rangeTo: null });
    expect(a.notes).toContainEqual({ code: "unit-civic", unit: "1205", civic: 100 });
  });

  it("takes a written unit out without losing it", () => {
    const a = ok("Unit 101, 100 King St W, Toronto, ON M5X 1A9");
    expect(a).toMatchObject({ civic: 100, unit: "101", streetName: "KING", streetType: "ST", direction: "W" });
  });

  it("does not eat a street called Avenue", () => {
    const a = ok("1 Avenue Rd");
    expect(a).toMatchObject({ streetName: "AVENUE", streetType: "RD" });
  });

  it("handles St. Clair (the dot) and a two-word name", () => {
    const a = ok("2 St. Clair Ave. W.");
    expect(a).toMatchObject({ civic: 2, streetName: "ST CLAIR", streetType: "AVE", direction: "W" });
  });

  it("keeps a former municipality as a hint, never as part of the street", () => {
    const a = ok("5 Stratheden Rd, North York, ON");
    expect(a.streetName).toBe("STRATHEDEN");
    expect(a.placeHint).toBe("North York");
    const b = ok("5 Stratheden Rd Toronto");
    expect(b.streetName).toBe("STRATHEDEN");
  });

  it("never reads a street that starts like a unit word as a unit (cycle 2: Steeles)", () => {
    expect(ok("5951 Steeles Ave E")).toMatchObject({ civic: 5951, streetName: "STEELES", streetType: "AVE", direction: "E", unit: null });
    expect(ok("10 Stephen Dr").streetName).toBe("STEPHEN");
    expect(ok("12 Phoebe St").streetName).toBe("PHOEBE");
    expect(ok("8 Apted Ave").streetName).toBe("APTED");
    expect(ok("3 Unitarian Pl").streetName).toBe("UNITARIAN");
    expect(ok("Unit 2, 5631 Steeles Avenue East, Toronto, ON")).toMatchObject({ unit: "2", civic: 5631, streetName: "STEELES", direction: "E" });
    expect(ok("Ste 400, 100 King St W")).toMatchObject({ unit: "400", civic: 100, streetName: "KING" });
    expect(ok("PH2 - 1 Bloor St E")).toMatchObject({ unit: "PH2", civic: 1, streetName: "BLOOR" });
    expect(ok("#1205 100 Harbour St")).toMatchObject({ unit: "1205", civic: 100, streetName: "HARBOUR" });
  });

  it("keeps a complex's dash form for the permit lookup (cycle 2: 1-87 Bredonhill Crt)", () => {
    const a = ok("1-87 Bredonhill Court");
    expect(a).toMatchObject({ civic: 87, unit: "1", civicRaw: "1-87" });
    expect(permitStreetNums(a)).toEqual(["87", "1-87"]);
  });

  it("asks the City's address points for the dash form too (cycle 3)", () => {
    expect(pointNumbers(ok("1-87 Bredonhill Court"))).toEqual(["87", "1-87"]);
    expect(pointNumbers(ok("104-110 Queen St E"))).toEqual(["104", "104-110"]);
    expect(pointNumbers(ok("12A Balsam Ave"))).toEqual(["12A"]);
    expect(pointNumbers(ok("5 Stratheden Rd"))).toEqual(["5"]);
  });

  it("refuses what is not an address", () => {
    expect(parseAddress("")).toEqual({ ok: false, reason: "empty" });
    expect(parseAddress("King Street West")).toEqual({ ok: false, reason: "no-civic-number" });
    expect(parseAddress("x".repeat(200))).toEqual({ ok: false, reason: "too-long" });
  });
});
