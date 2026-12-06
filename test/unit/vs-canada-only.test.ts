import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { countryOf } from "@/lib/visitor-geo";

/**
 * Regression for /vs/merx and /vs/biddingo saying "704 public building tenders
 * open on PMRFP right now" (Dec 6, 2026) while Canada had at most 416 open.
 * The filter kept out U.S. federal (SAM) tenders only, so New York City
 * tenders were counted. These competitors sell Canadian tender access, and
 * Canada and the U.S. are never added together on a page.
 */
describe("competitor pages count Canadian tenders only", () => {
  const page = readFileSync("src/app/[lang]/(marketing)/vs/[competitor]/page.tsx", "utf8");

  it("reads the board for Canada, not for every country", () => {
    expect(page).toMatch(/listRfps\(\{ country: "CA" \}\)/);
    expect(page).not.toMatch(/listRfps\(\)/);
  });

  it("does not rely on excluding one U.S. source", () => {
    expect(page).not.toMatch(/key !== "sam"/);
  });

  it("a New York City tender is a U.S. row, so the Canada read leaves it out", () => {
    expect(countryOf({ province: "New York" })).toBe("US");
    expect(countryOf({ province: "Quebec" })).toBe("CA");
  });
});
