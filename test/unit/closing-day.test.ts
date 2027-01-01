import { describe, expect, it } from "vitest";
import { closingDayPassed, daysLeft, localDays } from "@/lib/data/closing-day";

const at = (iso: string) => localDays(new Date(iso));

describe("days left, where the job is", () => {
  it("is 0 on the closing day there, and -1 once that day is over", () => {
    const now = at("2027-01-01T05:30:00Z"); // 12:30 am in Toronto, 9:30 pm on December 31 in Vancouver
    expect(daysLeft("2026-12-31", "British Columbia", now)).toBe(0);
    expect(daysLeft("2026-12-31", "Ontario", now)).toBe(-1);
    expect(daysLeft("2026-12-31", null, now)).toBe(-1);
    expect(daysLeft("2027-01-02", "British Columbia", now)).toBe(2);
    expect(daysLeft(null, "Ontario", now)).toBeNull();
  });

  it("agrees with closingDayPassed on both sides of every midnight", () => {
    for (const iso of ["2027-01-01T03:29:00Z", "2027-01-01T03:30:00Z", "2027-01-01T04:59:00Z", "2027-01-01T05:00:00Z", "2027-01-01T07:59:00Z", "2027-01-01T08:00:00Z"]) {
      const now = at(iso);
      for (const p of ["Newfoundland and Labrador", "Ontario", "British Columbia", "Hawaii", null]) {
        expect((daysLeft("2026-12-31", p, now) ?? 0) < 0, `${iso} ${p}`).toBe(closingDayPassed("2026-12-31", p, now));
      }
    }
  });
});

describe("closing day, where the job is", () => {
  it("keeps a listing open until its own day ends (winter)", () => {
    // 00:00:18 UTC Jan 1 = 7 pm Dec 31 in Toronto, 5 pm in Vancouver, 8:30 pm in St. John's.
    const now = at("2027-01-01T00:00:18Z");
    for (const p of ["Quebec", "Ontario", "British Columbia", "Newfoundland and Labrador", "California", null]) {
      expect(closingDayPassed("2026-12-31", p, now), String(p)).toBe(false);
    }
  });

  it("closes each province at its own midnight, not everyone at once", () => {
    const now = at("2027-01-01T04:00:00Z"); // 12:30 am in St. John's, midnight in Halifax, 11 pm in Toronto
    expect(closingDayPassed("2026-12-31", "Newfoundland and Labrador", now)).toBe(true);
    expect(closingDayPassed("2026-12-31", "Nova Scotia", now)).toBe(true);
    expect(closingDayPassed("2026-12-31", "Ontario", now)).toBe(false);
    expect(closingDayPassed("2026-12-31", "BC", now)).toBe(false);
  });

  it("follows daylight saving: Toronto's midnight is 04:00 UTC in summer and 05:00 in winter", () => {
    expect(closingDayPassed("2026-07-15", "Ontario", at("2026-07-16T03:59:00Z"))).toBe(false);
    expect(closingDayPassed("2026-07-15", "Ontario", at("2026-07-16T04:00:00Z"))).toBe(true);
    expect(closingDayPassed("2026-12-15", "Ontario", at("2026-12-16T04:30:00Z"))).toBe(false);
    expect(closingDayPassed("2026-12-15", "Ontario", at("2026-12-16T05:00:00Z"))).toBe(true);
    // The night the clocks go back (Nov 1, 2026) still has one midnight.
    expect(closingDayPassed("2026-10-31", "Ontario", at("2026-11-01T03:59:00Z"))).toBe(false);
    expect(closingDayPassed("2026-10-31", "Ontario", at("2026-11-01T04:00:00Z"))).toBe(true);
  });

  // B.C. (UTC-7) and Alberta (UTC-6) stopped changing their clocks in 2026. Node learns it from its
  // own clock data, 2026c or later. GitHub and the server run the same Node version, so a skip there
  // would mean the server closes western jobs an hour late all winter.
  it.skipIf((process.versions.tz ?? "") < "2026c")("knows B.C. and Alberta keep one clock all year", () => {
    expect(closingDayPassed("2026-12-31", "British Columbia", at("2027-01-01T06:59:00Z"))).toBe(false);
    expect(closingDayPassed("2026-12-31", "British Columbia", at("2027-01-01T07:00:00Z"))).toBe(true);
    expect(closingDayPassed("2026-12-31", "Alberta", at("2027-01-01T05:59:00Z"))).toBe(false);
    expect(closingDayPassed("2026-12-31", "Alberta", at("2027-01-01T06:00:00Z"))).toBe(true);
  });

  it("uses U.S. state zones, by name or code", () => {
    const now = at("2027-01-01T06:30:00Z"); // 12:30 am in Texas, 10:30 pm in California
    expect(closingDayPassed("2026-12-31", "Texas", now)).toBe(true);
    expect(closingDayPassed("2026-12-31", "TX", now)).toBe(true);
    expect(closingDayPassed("2026-12-31", "California", now)).toBe(false);
  });

  it("treats no date as ongoing, and reads only the day from a longer value", () => {
    const now = at("2027-01-01T12:00:00Z");
    expect(closingDayPassed(null, "Ontario", now)).toBe(false);
    expect(closingDayPassed("2027-01-01T09:00:00-05:00", "Ontario", now)).toBe(false);
  });

  it("falls back to Toronto for a place it doesn't know", () => {
    expect(at("2027-01-01T04:30:00Z")("Atlantis")).toBe("2026-12-31");
  });
});
