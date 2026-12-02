import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { foldText, suggest, type PickOption } from "@/lib/platform/suggest";
import platformCore from "@/i18n/messages/platformCore";

const opt = (label: string): PickOption => ({ slug: foldText(label).replace(/ /g, "-"), label });
const TRADES = ["Electrical", "Plumbing", "HVAC", "Roofing", "General Contracting", "Cleaning / Janitorial", "Snow Removal", "Security Systems",
  "Fire Safety", "Elevator Services", "Restoration", "Painting", "Pest Control", "Parking Lot Maintenance", "Property Maintenance",
  "Handyman / Maintenance", "Security Personnel", "Mold Remediation", "Waste Removal", "Parking & Valet Services"].map(opt);
const PLACES = ["Saint-Jérôme", "Laval", "Quebec", "Ontario", "Greater Toronto Area", "Montréal", "Newfoundland and Labrador"].map(opt);
const labels = (rows: PickOption[]) => rows.map((r) => r.label);

describe("foldText", () => {
  it("ignores case, accents and punctuation", () => {
    expect(foldText("Saint-Jérôme")).toBe("saint jerome");
    expect(foldText("  Cleaning / Janitorial ")).toBe("cleaning janitorial");
    expect(foldText("Parking & Valet Services")).toBe("parking valet services");
  });
});

describe("suggest", () => {
  it("suggests nothing until something is typed", () => {
    expect(suggest(TRADES, "")).toEqual([]);
    expect(suggest(TRADES, "   ")).toEqual([]);
    expect(suggest(TRADES, "/")).toEqual([]);
  });

  it("matches from the first letters, in any case", () => {
    // Two letters never match the middle of a word ("ro" in "Pest Control").
    expect(labels(suggest(TRADES, "ro"))).toEqual(["Roofing"]);
    expect(labels(suggest(TRADES, "ROOF"))).toEqual(["Roofing"]);
    expect(labels(suggest(TRADES, "hv"))).toEqual(["HVAC"]);
  });

  it("puts names that start with the text first, then a later word, then anywhere", () => {
    expect(labels(suggest(TRADES, "re"))).toEqual(["Restoration", "Snow Removal", "Mold Remediation", "Waste Removal"]);
    expect(labels(suggest(TRADES, "main"))).toEqual(["Parking Lot Maintenance", "Property Maintenance", "Handyman / Maintenance"]);
    // From three letters, the middle of a word counts too, last.
    expect(labels(suggest(TRADES, "rem"))).toEqual(["Snow Removal", "Mold Remediation", "Waste Removal"]);
    expect(labels(suggest(TRADES, "tenance"))).toEqual(["Parking Lot Maintenance", "Property Maintenance", "Handyman / Maintenance"]);
  });

  it("finds the second half of a slash or ampersand name", () => {
    expect(labels(suggest(TRADES, "jan"))).toEqual(["Cleaning / Janitorial"]);
    expect(labels(suggest(TRADES, "valet"))).toEqual(["Parking & Valet Services"]);
  });

  it("matches accented places typed without accents, and the other way round", () => {
    expect(labels(suggest(PLACES, "saint jer"))).toEqual(["Saint-Jérôme"]);
    expect(labels(suggest(PLACES, "montreal"))).toEqual(["Montréal"]);
    expect(labels(suggest(PLACES, "Québec"))).toEqual(["Quebec"]);
    expect(labels(suggest(PLACES, "toronto"))).toEqual(["Greater Toronto Area"]);
  });

  it("leaves out what is already picked", () => {
    expect(labels(suggest(TRADES, "sec", new Set(["security-systems"])))).toEqual(["Security Personnel"]);
  });

  it("caps the list at six, or the limit asked for", () => {
    const many = Array.from({ length: 20 }, (_, i) => opt(`Painting ${i}`));
    expect(suggest(many, "pa")).toHaveLength(6);
    expect(suggest(many, "pa", new Set(), 3)).toHaveLength(3);
  });

  it("returns nothing for text that matches no option", () => {
    expect(suggest(TRADES, "zzz")).toEqual([]);
  });
});

describe("picker copy and wiring", () => {
  it("has the search strings in English, French and Spanish", () => {
    for (const m of [platformCore.en, platformCore.fr, platformCore.es]) {
      const f = m.journey.find;
      for (const v of [f.trade, f.region, f.popular]) expect(v.length).toBeGreaterThan(2);
      expect(f.none).toContain("{q}");
      expect(f.remove).toContain("{name}");
    }
  });

  it("uses the search box for trades and areas, and keeps the pick limit", () => {
    const journey = readFileSync("src/components/platform/journey.tsx", "utf8");
    expect(journey.match(/<PickSearch/g)).toHaveLength(2);
    expect(journey).toContain("max={MAX_PICKS}");
    expect(journey).toContain("max={1}");
    // No hard-coded English in the picker itself.
    const picker = readFileSync("src/components/platform/pick-search.tsx", "utf8");
    expect(picker).not.toMatch(/>\s*(Popular|Remove|No match)/);
  });
});
