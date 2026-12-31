import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { OneQuoteRecordTool } from "@/components/condo-board/one-quote-record";
import { isTranslatedPath } from "@/i18n/translated";
import { BLANK, CHECKS, askedSummary, blankAsked, gaps, quoteCount, recordText, type Asked, type OneQuoteRecord } from "@/lib/condo-board/one-quote";

const row = (id: number, p: Partial<Asked>): Asked => ({ ...blankAsked(id), ...p });
const EMPTY: OneQuoteRecord = { building: "", job: "", asked: [blankAsked(1), blankAsked(2)], reasons: [], reasonNote: "", checks: [] };
const FULL: OneQuoteRecord = {
  building: "Building A",
  job: "Garage door spring",
  asked: [
    row(1, { company: "Company A", date: "2027-01-04", answer: "quoted", note: "$1,900 plus tax" }),
    row(2, { company: "Company B", answer: "declined", note: "Too far" }),
    row(3, { company: "Company C", answer: "no_reply" }),
    blankAsked(4),
  ],
  reasons: ["no_others"],
  reasonNote: "",
  checks: CHECKS.map((c) => c.v),
};

describe("one-quote record", () => {
  it("counts only the rows the board filled in", () => {
    expect(askedSummary(EMPTY.asked)).toBe("No companies listed yet.");
    expect(askedSummary(FULL.asked)).toBe("We asked 3 companies: 1 gave a quote, 1 said no, 1 did not reply.");
    expect(askedSummary([row(1, { company: "Company A" })])).toBe("We asked 1 company: 1 with no answer recorded.");
    expect(quoteCount(FULL.asked)).toBe(1);
  });

  it("has nothing left to do when the record is complete", () => {
    expect(gaps(FULL)).toEqual([]);
  });

  it("names what is missing", () => {
    expect(gaps(EMPTY)).toHaveLength(4);
    expect(gaps({ ...FULL, checks: [] })).toEqual(["Check that your bylaws and purchasing policy allow one quote."]);
    expect(gaps({ ...FULL, asked: [row(1, { company: "Company A", answer: "quoted" })], reasons: ["urgent"] })).toEqual(["Add the price quoted."]);
  });

  it("catches \"nobody else quoted\" when no one else is on the list", () => {
    const g = gaps({ ...FULL, asked: [FULL.asked[0]] });
    expect(g).toHaveLength(1);
    expect(g[0]).toContain("none is on the list");
  });

  it("copies what was typed and leaves blanks visible", () => {
    const t = recordText(FULL);
    expect(t).toContain("- Company A | asked 2027-01-04 | Gave a quote | $1,900 plus tax");
    expect(t).toContain("- Company C | No reply");
    expect(t).not.toContain(BLANK);
    expect(recordText(EMPTY)).toContain(`Job: ${BLANK}`);
    expect(recordText({ ...FULL, checks: ["scope"] })).toContain("- [ ] Our bylaws");
  });
});

describe("one-quote page", () => {
  const read = (p: string) => readFileSync(join(__dirname, "../../src", p), "utf8");

  it("keeps the board's answers out of Clarity recordings, on screen and in print", () => {
    expect(renderToStaticMarkup(<OneQuoteRecordTool compareHref="/bid-comparison" />)).toMatch(/^<div data-clarity-mask="True"/);
    expect(read("components/condo-board/print-root.tsx")).toContain('className="board-print-root" data-clarity-mask="True"');
  });

  it("never sends or stores what the board types", () => {
    const src = read("components/condo-board/one-quote-record.tsx") + read("lib/condo-board/one-quote.ts");
    expect(src).not.toMatch(/fetch\(|sendBeacon|track\(|localStorage|sessionStorage|"use server"/);
  });

  it("is in the sitemap in English only, and its copies point at the English page", () => {
    expect(read("app/sitemap.ts")).toContain('"/resources/only-one-quote"');
    expect(isTranslatedPath("/resources/only-one-quote", "fr")).toBe(false);
    expect(read("app/[lang]/(v3)/resources/only-one-quote/page.tsx")).toContain("alternates: { canonical: PATH }");
  });
});
