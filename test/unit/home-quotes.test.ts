import { describe, expect, it } from "vitest";
import { homeQuotesEnabled, showHomeQuotes } from "@/lib/home-quotes/config";
import {
  EXAMPLE_AFTER_REPLY,
  EXAMPLE_QUOTES,
  JOBS,
  MAX_QUOTES,
  blankHomeQuote,
  compareHomeQuotes,
  contractorMessage,
  contractorQuestions,
  jobBrief,
  readHomeQuote,
  type HomeQuoteInput,
  type ItemInput,
} from "@/lib/home-quotes/quote-math";
import { homeStatement } from "@/lib/home-quotes/report-text";
import { QUOTE_STEPS, shapeUsage, stepPath } from "@/lib/home-quotes/steps";
import { parseBeacon } from "@/lib/tracking/beacon";
import { trackablePath } from "@/lib/tracking/privacy";

describe("usage counting", () => {
  it("sends each step as a page view the beacon accepts today, with no new event name", () => {
    for (const s of QUOTE_STEPS) {
      const path = stepPath(s.key);
      expect(path).toMatch(/^\/quote-check\/[a-z-]+$/);
      expect(trackablePath(path)).toBe(true);
      const r = parseBeacon(JSON.stringify({ v: 1, items: [{ t: "pv", p: path }] }));
      expect(r.ok && r.items).toEqual([{ t: "pv", path, ref: "" }]);
    }
  });

  it("shapes stored rows into the funnel, zeros included, and ignores other paths", () => {
    const rows = shapeUsage([
      { path: "/quote-check", views: 12 },
      { path: "/quote-check", views: 3 },
      { path: "/quote-check/result-compare", views: 4 },
      { path: "/quote-check/copied-note", views: 2 },
      { path: "/quote-check/unknown-step", views: 99 },
      { path: "/pricing", views: 50 },
    ]);
    expect(rows).toHaveLength(QUOTE_STEPS.length + 1);
    expect(rows[0]).toEqual({ key: "page", label: "Opened the page", views: 15 });
    expect(rows.find((r) => r.key === "result-compare")?.views).toBe(4);
    expect(rows.find((r) => r.key === "copied-note")?.views).toBe(2);
    expect(rows.find((r) => r.key === "start-brief")?.views).toBe(0);
    expect(rows.reduce((n, r) => n + r.views, 0)).toBe(21);
  });
});

const PROD = { NODE_ENV: "production" };
const bath = JOBS.bathroom;
const NAMES = { q1: "Quote A", q2: "Quote B", q3: "Quote C" };

const allIncluded = (): Record<string, ItemInput> => Object.fromEntries(bath.items.map((i) => [i.key, { state: "included" as const, amount: "" }]));
const quote = (id: string, price: string, over: Partial<HomeQuoteInput> = {}): HomeQuoteInput => ({ ...blankHomeQuote(id), price, taxBasis: "before_tax", items: allIncluded(), ...over });

describe("homeowner quote check switch", () => {
  it("is on in production unless PMRFP_HOME_QUOTES is set to an off value", () => {
    expect(homeQuotesEnabled(PROD)).toBe(true);
    expect(homeQuotesEnabled({ ...PROD, PMRFP_HOME_QUOTES: "1" })).toBe(true);
    expect(homeQuotesEnabled({ ...PROD, PMRFP_HOME_QUOTES: "" })).toBe(true);
    for (const off of ["0", "false", "off", "no", "disabled", " OFF "]) expect(homeQuotesEnabled({ ...PROD, PMRFP_HOME_QUOTES: off })).toBe(false);
  });

  it("lets admins in while it is off, and stays English only", () => {
    const OFF = { ...PROD, PMRFP_HOME_QUOTES: "off" };
    expect(showHomeQuotes({ isAdmin: false, lang: "en" }, PROD)).toBe(true);
    expect(showHomeQuotes({ isAdmin: false, lang: "en" }, OFF)).toBe(false);
    expect(showHomeQuotes({ isAdmin: true, lang: "en" }, OFF)).toBe(true);
    expect(showHomeQuotes({ isAdmin: true, lang: "fr" }, PROD)).toBe(false);
    expect(showHomeQuotes({ isAdmin: false, lang: "es" }, PROD)).toBe(false);
  });
});

describe("reading one quote", () => {
  it("leaves unanswered items unclear and lists them as gaps", () => {
    const r = readHomeQuote(bath, { ...blankHomeQuote("x"), price: "9,500" });
    expect(r.price).toBe(9500);
    expect(r.errors).toEqual([]);
    expect(r.gaps).toHaveLength(bath.items.length);
    expect(r.items.glass).toEqual({ state: "unclear", amount: null });
  });

  it("rejects a zero, negative or junk price and a junk item amount", () => {
    expect(readHomeQuote(bath, quote("x", "0")).errors).toEqual(["price_zero"]);
    expect(readHomeQuote(bath, quote("x", "-100")).errors).toEqual(["price_negative"]);
    expect(readHomeQuote(bath, quote("x", "about ten")).errors).toEqual(["price_invalid"]);
    const r = readHomeQuote(bath, quote("x", "100", { items: { ...allIncluded(), glass: { state: "excluded", amount: "lots" } } }));
    expect(r.errors).toEqual(["item_amount_invalid"]);
    expect(r.badAmountKeys).toEqual(["glass"]);
  });

  it("ignores an amount typed against an included item", () => {
    const r = readHomeQuote(bath, quote("x", "100", { items: { ...allIncluded(), glass: { state: "included", amount: "junk" } } }));
    expect(r.errors).toEqual([]);
    expect(r.items.glass.amount).toBeNull();
  });
});

describe("the bathroom example", () => {
  it("shows the $4,400 gap as quoted, and no scenario while answers are missing", () => {
    const c = compareHomeQuotes(bath, EXAMPLE_QUOTES);
    expect(c.comparable).toBe(true);
    expect(c.statedDifferences).toEqual([{ id: "q2", aboveLowest: 4400 }]);
    expect(c.itemDiffs.map((d) => d.key)).toEqual(["demolition", "tileSupply", "glass"]);
    expect(c.open).toEqual([{ id: "q1", keys: ["demolition", "tileSupply", "glass"] }]);
    expect(c.scenario).toBeNull();
    expect(c.likeForLike).toBe(false);
    expect(c.lowestId).toBeNull();
    const s = homeStatement(c, NAMES);
    expect(s).toContain("Quote B is $4,400 more than Quote A");
    expect(s).toContain("not a like-for-like price");
    expect(s).toContain("3 answers are still missing");
    expect(s).toContain("No quote is ranked");
  });

  it("shows the conditional $1,000 gap after the reply, and never adds B's allowance twice", () => {
    const c = compareHomeQuotes(bath, EXAMPLE_AFTER_REPLY);
    expect(c.open).toEqual([]);
    expect(c.scenario?.totals).toEqual([
      { id: "q1", total: 15800, added: 3400 },
      { id: "q2", total: 16800, added: 0 },
    ]);
    expect(c.scenario?.differences).toEqual([{ id: "q2", aboveLowest: 1000 }]);
    // The quoted prices and their gap are untouched.
    expect(c.quotes.map((q) => q.price)).toEqual([12400, 16800]);
    expect(c.statedDifferences).toEqual([{ id: "q2", aboveLowest: 4400 }]);
    expect(c.lowestId).toBeNull();
    const s = homeStatement(c, NAMES);
    expect(s).toContain("$4,400");
    expect(s).toContain("Quote A $15,800, Quote B $16,800");
    expect(s).toContain("Quote B is $1,000 more than Quote A");
    expect(s).toContain("depends on your figures");
  });

  it("can flip which quote is lower once the missing items are priced", () => {
    const after = [{ ...EXAMPLE_AFTER_REPLY[0], items: { ...EXAMPLE_AFTER_REPLY[0].items, glass: { state: "excluded" as const, amount: "3,000" } } }, EXAMPLE_AFTER_REPLY[1]];
    const c = compareHomeQuotes(bath, after);
    expect(c.scenario?.differences).toEqual([{ id: "q1", aboveLowest: 600 }]);
    expect(c.statedDifferences).toEqual([{ id: "q2", aboveLowest: 4400 }]);
  });
});

describe("comparison rules", () => {
  it("shows no difference when tax is not stated or the bases differ", () => {
    const unknown = compareHomeQuotes(bath, [quote("q1", "100"), quote("q2", "200", { taxBasis: "unknown" })]);
    expect(unknown.comparable).toBe(false);
    expect(unknown.notComparableReasons).toEqual(["tax_unknown"]);
    expect(unknown.statedDifferences).toEqual([]);
    expect(homeStatement(unknown, NAMES)).toContain("No price difference shown yet");
    const mixed = compareHomeQuotes(bath, [quote("q1", "100"), quote("q2", "200", { taxBasis: "includes_tax" })]);
    expect(mixed.notComparableReasons).toEqual(["tax_differs"]);
    expect(mixed.scenario).toBeNull();
  });

  it("names the lowest only when every item matches, and never on a tie", () => {
    const same = compareHomeQuotes(bath, [quote("q1", "9,000"), quote("q2", "9,500")]);
    expect(same.likeForLike).toBe(true);
    expect(same.lowestId).toBe("q1");
    expect(homeStatement(same, NAMES)).toContain("not automatically the right choice");
    const tie = compareHomeQuotes(bath, [quote("q1", "9,000"), quote("q2", "9,000")]);
    expect(tie.lowestId).toBeNull();
    expect(homeStatement(tie, NAMES)).toContain("come to the same amount");
  });

  it("does not add figures for items the quotes agree on", () => {
    const items = { ...allIncluded(), glass: { state: "excluded" as const, amount: "1,400" } };
    const c = compareHomeQuotes(bath, [quote("q1", "9,000", { items }), quote("q2", "9,500", { items })]);
    expect(c.itemDiffs).toEqual([]);
    expect(c.scenario).toBeNull();
    expect(c.likeForLike).toBe(true);
  });

  it("leaves a quote with errors out of the comparison", () => {
    const c = compareHomeQuotes(bath, [quote("q1", "9,000"), quote("q2", "nope"), quote("q3", "9,900")]);
    expect(c.usableIds).toEqual(["q1", "q3"]);
    expect(c.statedDifferences).toEqual([{ id: "q3", aboveLowest: 900 }]);
  });

  it("flags a repeated contractor name, and refuses more than six quotes", () => {
    const c = compareHomeQuotes(bath, [quote("q1", "9,000", { label: "Acme Reno Inc." }), quote("q2", "9,500", { label: "ACME Reno" })]);
    expect(c.duplicateIds).toEqual(["q2"]);
    expect(() => compareHomeQuotes(bath, Array.from({ length: MAX_QUOTES + 1 }, (_, i) => quote(`q${i}`, "1")))).toThrow();
  });
});

describe("what goes to a contractor", () => {
  it("asks each contractor only about their own quote", () => {
    const [a, b] = compareHomeQuotes(bath, EXAMPLE_QUOTES).quotes;
    const toA = contractorMessage(bath, a);
    expect(toA).toContain("Demolition and disposal: is it included in your price?");
    expect(toA).toContain("Shower glass: your quote leaves it out. What would it cost to add?");
    expect(toA).toContain("Tile supply: you've asked me to supply it.");
    // Nothing about the other quote: not its name, price, allowance or the gap.
    for (const leak of ["Quote B", "16,800", "2,000", "4,400", "allowance"]) expect(toA).not.toContain(leak);

    const toB = contractorMessage(bath, b);
    expect(toB).toContain("Tile supply: the allowance is $2,000.");
    expect(toB).toContain("how many working days");
    for (const leak of ["Quote A", "12,400", "4,400", "Shower glass"]) expect(toB).not.toContain(leak);
  });

  it("stops asking once an item is answered", () => {
    const a = compareHomeQuotes(bath, EXAMPLE_AFTER_REPLY).quotes[0];
    const qs = contractorQuestions(bath, a).join("\n");
    expect(qs).not.toContain("Demolition");
    expect(qs).not.toContain("Shower glass");
  });

  it("writes a brief with the work and who supplies what, and no price", () => {
    const text = jobBrief(JOBS.painting, { ceilings: "optional", paintSupply: "owner" }, { area: "Vaughan", timing: "within 1 to 3 months" });
    expect(text).toContain("Request for a quote: interior painting job in Vaughan.");
    expect(text).toContain("Price separately, as options:\n- Ceilings");
    expect(text).toContain("I will supply these myself. Tell me what to buy and by when:\n- Paint supply");
    expect(text).toContain("Include in your price:\n- Walls\n- Trim, doors and baseboards");
    expect(text).not.toMatch(/\$\d/);
  });
});
