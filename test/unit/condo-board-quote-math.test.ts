import { describe, expect, it } from "vitest";
import {
  BOARD_SCOPE,
  MAX_QUOTES,
  boardQuestions,
  compareQuotes,
  draftScope,
  readQuote,
  type QuoteInput,
} from "@/lib/condo-board/quote-math";

function q(over: Partial<QuoteInput> & { id: string }): QuoteInput {
  return {
    label: "",
    price: "",
    period: "",
    taxBasis: "unknown",
    termMonths: "",
    visitsPerWeek: "",
    oneTime: "",
    coverage: {},
    ...over,
  };
}

const allIncluded = Object.fromEntries(BOARD_SCOPE.map((s) => [s.key, "included" as const]));

describe("brief release test: monthly vs annual, before tax", () => {
  const a = q({ id: "a", label: "Quote A", price: "2,400", period: "month", taxBasis: "before_tax", coverage: { ...allIncluded } });
  const b = q({ id: "b", label: "Quote B", price: "30000", period: "year", taxBasis: "before_tax", coverage: { ...allIncluded } });

  it("annualizes CAD 2,400 a month to CAD 28,800 and keeps CAD 30,000 a year", () => {
    expect(readQuote(a).annual).toBe(28800);
    expect(readQuote(b).annual).toBe(30000);
  });

  it("same scope and same tax basis: a resolved CAD 1,200 difference", () => {
    const c = compareQuotes([a, b]);
    expect(c.comparable).toBe(true);
    expect(c.coverageDiffers).toBe(false);
    expect(c.differences).toEqual([{ id: "b", aboveLowest: 1200 }]);
    expect(c.resolved).toBe(true);
    expect(c.lowestId).toBe("a");
  });

  it("first excludes supplies, second includes them: CAD 1,200 is unresolved and nobody wins", () => {
    const c = compareQuotes([{ ...a, coverage: { ...allIncluded, consumables: "excluded" } }, b]);
    expect(c.comparable).toBe(true);
    expect(c.coverageDiffers).toBe(true);
    expect(c.differences).toEqual([{ id: "b", aboveLowest: 1200 }]);
    expect(c.resolved).toBe(false);
    expect(c.lowestId).toBeNull();
    expect(c.coverageDiffs.map((d) => d.key)).toEqual(["consumables"]);
  });

  it("a one-time CAD 500 charge is kept apart from the annual cost", () => {
    const r = readQuote({ ...a, oneTime: "500" });
    expect(r.annual).toBe(28800);
    expect(r.oneTime).toBe(500);
    const c = compareQuotes([{ ...a, oneTime: "500" }, b]);
    expect(c.differences).toEqual([{ id: "b", aboveLowest: 1200 }]);
  });

  it("an unknown tax treatment stays unknown and is never compared", () => {
    const r = readQuote({ ...a, taxBasis: "unknown" });
    expect(r.taxBasis).toBe("unknown");
    const c = compareQuotes([{ ...a, taxBasis: "unknown" }, b]);
    expect(c.comparable).toBe(false);
    expect(c.differences).toEqual([]);
    expect(c.lowestId).toBeNull();
    expect(c.notComparableReasons).toContain("tax_unknown");
  });

  it("different tax bases are not compared", () => {
    const c = compareQuotes([a, { ...b, taxBasis: "includes_tax" }]);
    expect(c.comparable).toBe(false);
    expect(c.notComparableReasons).toContain("tax_differs");
    expect(c.differences).toEqual([]);
  });
});

describe("one quote", () => {
  it("an anonymous quote with nothing ticked still gives a useful checklist: every item unclear", () => {
    const r = readQuote(q({ id: "a", price: "2400", period: "month" }));
    expect(Object.values(r.coverage).every((v) => v === "unclear")).toBe(true);
    expect(r.gaps).toHaveLength(BOARD_SCOPE.length);
    const questions = boardQuestions(r);
    expect(questions.length).toBeGreaterThanOrEqual(BOARD_SCOPE.length);
    expect(questions.some((x) => /tax/i.test(x))).toBe(true);
  });

  it("asks about extra charges and exclusions, not about what is included", () => {
    const r = readQuote(q({ id: "a", price: "2400", period: "month", taxBasis: "before_tax", termMonths: "12", visitsPerWeek: "5", coverage: { ...allIncluded, weekend: "extra", deep: "excluded" } }));
    expect(r.gaps).toEqual(["weekend", "deep"]);
    const questions = boardQuestions(r);
    expect(questions.some((x) => x.includes("Weekend"))).toBe(true);
    expect(questions.some((x) => x.includes("Lobby"))).toBe(false);
  });

  it("the draft scope lists the board's items and never the price or a vendor name", () => {
    const r = readQuote(q({ id: "a", label: "Sparkle Cleaning Inc.", price: "2400", period: "month", visitsPerWeek: "5", coverage: { ...allIncluded } }));
    const scope = draftScope(r);
    expect(scope).toMatch(/Lobby/);
    expect(scope).toMatch(/5 visits a week/);
    expect(scope).not.toMatch(/Sparkle/);
    expect(scope).not.toMatch(/2,?400/);
  });
});

describe("input checks", () => {
  it("empty price: no number, no error (not entered yet)", () => {
    const r = readQuote(q({ id: "a" }));
    expect(r.price).toBeNull();
    expect(r.annual).toBeNull();
    expect(r.errors).toEqual([]);
  });

  it("decimals and thousands separators", () => {
    expect(readQuote(q({ id: "a", price: "2,400.50", period: "month" })).annual).toBe(28806);
    expect(readQuote(q({ id: "a", price: "$1,234.56", period: "year" })).annual).toBe(1234.56);
  });

  it("negative numbers are refused", () => {
    expect(readQuote(q({ id: "a", price: "-2400", period: "month" })).errors).toContain("price_negative");
    expect(readQuote(q({ id: "a", price: "2400", oneTime: "-500" })).errors).toContain("one_time_negative");
    expect(readQuote(q({ id: "a", price: "-2400", period: "month" })).annual).toBeNull();
  });

  it("a zero price is refused; a zero one-time charge means none", () => {
    expect(readQuote(q({ id: "a", price: "0", period: "month" })).errors).toContain("price_zero");
    const r = readQuote(q({ id: "a", price: "2400", period: "month", oneTime: "0" }));
    expect(r.errors).toEqual([]);
    expect(r.oneTime).toBe(0);
  });

  it("junk text is refused", () => {
    expect(readQuote(q({ id: "a", price: "about two grand" })).errors).toContain("price_invalid");
    expect(readQuote(q({ id: "a", price: "2400", visitsPerWeek: "lots" })).errors).toContain("visits_invalid");
  });

  it("a price without a period is kept but not annualized", () => {
    const r = readQuote(q({ id: "a", price: "2400", taxBasis: "before_tax" }));
    expect(r.price).toBe(2400);
    expect(r.annual).toBeNull();
    const c = compareQuotes([r.input, q({ id: "b", price: "30000", period: "year", taxBasis: "before_tax" })]);
    expect(c.comparable).toBe(false);
    expect(c.notComparableReasons).toContain("period_missing");
  });

  it("partial terms are flagged and the term's value is shown", () => {
    const r = readQuote(q({ id: "a", price: "2400", period: "month", termMonths: "6" }));
    expect(r.partialTerm).toBe(true);
    expect(r.termValue).toBe(14400);
    expect(readQuote(q({ id: "a", price: "2400", period: "month", termMonths: "0" })).errors).toContain("term_invalid");
    expect(readQuote(q({ id: "a", price: "2400", period: "month", termMonths: "12.5" })).errors).toContain("term_invalid");
    expect(readQuote(q({ id: "a", price: "30000", period: "year", termMonths: "24" })).termValue).toBe(60000);
  });

  it("duplicate vendors are flagged", () => {
    const c = compareQuotes([
      q({ id: "a", label: "Acme Cleaning Inc.", price: "2400", period: "month", taxBasis: "before_tax" }),
      q({ id: "b", label: "acme cleaning", price: "2500", period: "month", taxBasis: "before_tax" }),
    ]);
    expect(c.duplicateIds).toEqual(["b"]);
  });

  it("a quote with an error is left out of the comparison", () => {
    const c = compareQuotes([
      q({ id: "a", price: "2400", period: "month", taxBasis: "before_tax", coverage: { ...allIncluded } }),
      q({ id: "b", price: "-1", period: "month", taxBasis: "before_tax", coverage: { ...allIncluded } }),
    ]);
    expect(c.comparable).toBe(false);
    expect(c.notComparableReasons).toContain("fewer_than_two");
  });
});

describe("six quotes", () => {
  it("compares up to six and refuses a seventh", () => {
    const six = Array.from({ length: 6 }, (_, i) => q({ id: `q${i}`, label: `Quote ${i + 1}`, price: String(2000 + i * 100), period: "month", taxBasis: "before_tax", coverage: { ...allIncluded } }));
    const c = compareQuotes(six);
    expect(c.quotes).toHaveLength(6);
    expect(c.lowestId).toBe("q0");
    expect(c.differences.map((d) => d.aboveLowest)).toEqual([1200, 2400, 3600, 4800, 6000]);
    expect(() => compareQuotes([...six, q({ id: "q6" })])).toThrow();
    expect(MAX_QUOTES).toBe(6);
  });
});
