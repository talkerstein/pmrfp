import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { boardEventsEnabled, condoPilotEnabled, showCondoPilot } from "@/lib/condo-board/config";
import { fitsPilot, pilotMessage, pilotRequestSchema } from "@/lib/condo-board/pilot";
import { HANDOFF_TTL_MS, MAX_SCOPE, makeHandoff, readHandoff, writerTiming } from "@/lib/condo-board/handoff";
import { compareQuotes, readQuote, type QuoteInput } from "@/lib/condo-board/quote-math";
import { checkSummary, clarifyText, comparisonStatement } from "@/lib/condo-board/report-text";
import { parseBeacon } from "@/lib/tracking/beacon";
import { BOARD_EVENTS, CLIENT_EVENTS, SITE_EVENTS } from "@/lib/tracking/events";

const PROD = { NODE_ENV: "production" };

describe("condo pilot switches", () => {
  it("is on in production unless PMRFP_CONDO_PILOT is set to an off value", () => {
    expect(condoPilotEnabled(PROD)).toBe(true);
    expect(condoPilotEnabled({ ...PROD, PMRFP_CONDO_PILOT: "on" })).toBe(true);
    expect(condoPilotEnabled({ ...PROD, PMRFP_CONDO_PILOT: "" })).toBe(true);
    for (const off of ["0", "false", "off", "no", "disabled", " OFF "]) {
      expect(condoPilotEnabled({ ...PROD, PMRFP_CONDO_PILOT: off })).toBe(false);
    }
    expect(condoPilotEnabled({ NODE_ENV: "development" })).toBe(true);
  });

  it("shows visitors the English block, admins always, and never French or Spanish pages", () => {
    expect(showCondoPilot({ isAdmin: false, lang: "en" }, PROD)).toBe(true);
    expect(showCondoPilot({ isAdmin: false, lang: "en" }, { ...PROD, PMRFP_CONDO_PILOT: "off" })).toBe(false);
    expect(showCondoPilot({ isAdmin: true, lang: "en" }, { ...PROD, PMRFP_CONDO_PILOT: "off" })).toBe(true);
    expect(showCondoPilot({ isAdmin: true, lang: "fr" }, PROD)).toBe(false);
    expect(showCondoPilot({ isAdmin: false, lang: "es" }, { ...PROD, PMRFP_CONDO_PILOT: "1" })).toBe(false);
  });

  it("keeps board events off unless PMRFP_BOARD_EVENTS is set, even in development", () => {
    expect(boardEventsEnabled({ NODE_ENV: "development" })).toBe(false);
    expect(boardEventsEnabled({ PMRFP_BOARD_EVENTS: "true" })).toBe(true);
  });
});

describe("board events gate", () => {
  const body = JSON.stringify({ v: 1, items: [{ t: "ev", e: "board_start", p: "/for/condo-boards", x: { path: "check" } }] });

  it("drops board events while the switch is off (the live table would refuse them)", () => {
    const r = parseBeacon(body);
    expect(r.ok && r.items).toEqual([]);
  });

  it("keeps them once the switch is on", () => {
    const r = parseBeacon(body, { boardEvents: true });
    expect(r.ok && r.items.map((i) => (i.t === "ev" ? i.event : i.t))).toEqual(["board_start"]);
  });

  it("does not add board names to the existing event lists", () => {
    for (const e of BOARD_EVENTS) {
      expect((SITE_EVENTS as readonly string[]).includes(e)).toBe(false);
      expect((CLIENT_EVENTS as readonly string[]).includes(e)).toBe(false);
    }
  });

  it("strips an email address from event props", () => {
    const withEmail = JSON.stringify({ v: 1, items: [{ t: "ev", e: "report_used", p: "/for/condo-boards", x: { how: "copy", who: "jane@example.com" } }] });
    const r = parseBeacon(withEmail, { boardEvents: true });
    expect(r.ok && r.items[0]).toMatchObject({ props: { how: "copy" } });
    expect(JSON.stringify(r)).not.toContain("example.com");
  });
});

describe("walkthrough request", () => {
  const good = pilotRequestSchema.parse({ role: "board_director", municipality: "Toronto", trade: "cleaning", window: "60", next: "walkthrough", email: "director@example.com" });

  it("accepts a director with marketing off by default", () => {
    const r = pilotRequestSchema.parse(good);
    expect(r.marketing).toBe(false);
    expect(fitsPilot(r)).toBe(true);
  });

  it("rejects a bad email and a filled honeypot field", () => {
    expect(pilotRequestSchema.safeParse({ ...good, email: "not-an-email" }).success).toBe(false);
    expect(pilotRequestSchema.safeParse({ ...good, company_website: "spam.example" }).success).toBe(false);
  });

  it("flags requests outside the pilot without refusing them", () => {
    expect(fitsPilot({ ...good, municipality: "Outside the GTA" })).toBe(false);
    expect(fitsPilot({ ...good, trade: "security" })).toBe(false);
    expect(fitsPilot({ ...good, window: "later" })).toBe(false);
    expect(fitsPilot({ ...good, role: "owner_resident" })).toBe(false);
  });

  it("says role selection is not authority, and records the source", () => {
    const msg = pilotMessage(pilotRequestSchema.parse(good), { source: "facebook", campaign: "condo-pilot" });
    expect(msg).toMatch(/ops confirms the person, their authority and the building/);
    expect(msg).toMatch(/source facebook/);
    expect(msg).toMatch(/Marketing emails: no/);
  });
});

describe("handoff to the RFP writer", () => {
  it("maps the start window to the writer's timing", () => {
    expect(writerTiming("30")).toBe("1-month");
    expect(writerTiming("60")).toBe("1-3-months");
    expect(writerTiming("90")).toBe("1-3-months");
    expect(writerTiming("later")).toBe("3-6-months");
    expect(writerTiming("junk")).toBe("1-3-months");
  });

  it("caps the scope at the writer's limit and expires after 30 minutes", () => {
    const now = 1_000_000_000_000;
    const h = makeHandoff({ scope: "x".repeat(MAX_SCOPE + 50), city: "Toronto", window: "30" }, now);
    expect(h.scope).toHaveLength(MAX_SCOPE);
    expect(readHandoff(JSON.stringify(h), now + 1000)).toMatchObject({ city: "Toronto", timing: "1-month", tradeSlug: "cleaning-janitorial" });
    expect(readHandoff(JSON.stringify(h), now + HANDOFF_TTL_MS + 1)).toBeNull();
  });

  it("ignores junk and a handoff from the future", () => {
    expect(readHandoff("not json")).toBeNull();
    expect(readHandoff(JSON.stringify({ v: 2, scope: "a", savedAt: Date.now() }))).toBeNull();
    const now = Date.now();
    expect(readHandoff(JSON.stringify(makeHandoff({ scope: "a", city: "", window: "90" }, now + 10 * 60_000)), now)).toBeNull();
  });
});

function q(id: string, over: Partial<QuoteInput> = {}): QuoteInput {
  const all = { lobby: "included", elevators: "included", corridors: "included", garbage: "included", consumables: "included", weekend: "included", deep: "included", extraCalls: "included" } as const;
  return { id, label: "", price: "", period: "", taxBasis: "before_tax", termMonths: "12", visitsPerWeek: "5", oneTime: "", coverage: { ...all }, ...over };
}

describe("what the board reads", () => {
  const names = { a: "Vendor A", b: "Vendor B" };

  it("calls a difference unresolved when the scope differs: no lowest, no ranking, no percentage", () => {
    const c = compareQuotes([
      q("a", { price: "2400", period: "month", coverage: { ...q("a").coverage, consumables: "excluded" } }),
      q("b", { price: "30000", period: "year" }),
    ]);
    const s = comparisonStatement(c, names);
    expect(s).toMatch(/unresolved difference of \$1,200 a year/);
    expect(s).toMatch(/Supplies and consumables/);
    expect(s).not.toMatch(/lowest|cheapest|%|percent|better|best/i);
    expect(s).not.toContain("Vendor A");
  });

  it("names the lowest only when scope and tax basis match", () => {
    const c = compareQuotes([q("a", { price: "2400", period: "month" }), q("b", { price: "30000", period: "year" })]);
    const s = comparisonStatement(c, names);
    expect(s).toMatch(/Vendor A has the lowest annual cost; Vendor B costs \$1,200 more a year/);
    expect(s).toMatch(/not automatically the board's choice/);
    expect(s).not.toMatch(/%/);
  });

  it("shows no cash difference while a tax basis is unknown", () => {
    const c = compareQuotes([q("a", { price: "2400", period: "month", taxBasis: "unknown" }), q("b", { price: "30000", period: "year" })]);
    const s = comparisonStatement(c, names);
    expect(s).toMatch(/^No cash difference shown yet/);
    expect(s).not.toMatch(/\$/);
  });

  it("writes one clarifying note with no vendor names or prices", () => {
    const c = compareQuotes([
      q("a", { label: "Acme Cleaning", price: "2400", period: "month", coverage: { ...q("a").coverage, weekend: "unclear" } }),
      q("b", { label: "Brite Co", price: "30000", period: "year", taxBasis: "unknown" }),
    ]);
    const note = clarifyText(c);
    expect(note).toMatch(/Weekend coverage: is it included in your price/);
    expect(note).toMatch(/HST/);
    expect(note).not.toMatch(/Acme|Brite|2,?400|30,?000|\$/);
  });

  it("sums up one quote for the manager without the vendor's name", () => {
    const r = readQuote(q("one", { label: "Acme Cleaning", price: "2400", period: "month", oneTime: "500" }));
    const text = checkSummary(r, ["Is the price fixed?"], "Common-area cleaning for a condominium building.");
    expect(text).toMatch(/Recurring cost: \$28,800 a year, before HST/);
    expect(text).toMatch(/One-time charges, kept apart: \$500/);
    expect(text).not.toMatch(/Acme/);
  });
});

describe("third-party analytics never record board quotes", () => {
  const read = (...p: string[]) => readFileSync(join(process.cwd(), "src", ...p), "utf8");

  it("masks the whole pilot block from Clarity", () => {
    const page = read("app", "[lang]", "(v3)", "for", "[vertical]", "page.tsx");
    const section = page.match(/<section aria-label="Condo board quote check"[^>]*>/)?.[0] ?? "";
    expect(section).toContain('data-clarity-mask="True"');
  });

  it("masks the print-only report, which renders outside the block", () => {
    const wrapper = read("components", "condo-board", "print-root.tsx");
    const root = wrapper.match(/<div className="board-print-root"[^>]*>/)?.[0] ?? "";
    expect(root).toContain('data-clarity-mask="True"');
    // Both printed sheets go through that wrapper, never a portal of their own.
    for (const file of ["board-report.tsx", "one-quote-record.tsx"]) {
      const sheet = read("components", "condo-board", file);
      expect(sheet).toContain("<PrintRoot>");
      expect(sheet).not.toContain("createPortal");
    }
  });
});
