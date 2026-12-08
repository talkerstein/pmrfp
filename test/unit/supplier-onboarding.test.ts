import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { toggleFamily, tradesForFamilies } from "@/components/forms/onboarding-steps";
import { PRODUCT_FAMILIES } from "@/lib/ads/taxonomy";
import { getDictionary } from "@/i18n/dictionaries";

const KNOWN = ["electrical", "lighting", "roofing", "waterproofing", "painting", "plumbing"];

describe("supplier set-up: what you sell picks the trades that buy it", () => {
  it("adds a product family's trades, only ones on the list", () => {
    expect(tradesForFamilies(["roofing_materials"], KNOWN).sort()).toEqual(["roofing", "waterproofing"]);
    // security-systems and building-automation are not on this list.
    expect(tradesForFamilies(["wire_cable"], KNOWN)).toEqual(["electrical"]);
    const r = toggleFamily([], ["plumbing"], "roofing_materials", KNOWN);
    expect(r.fams).toEqual(["roofing_materials"]);
    expect(r.cats.sort()).toEqual(["plumbing", "roofing", "waterproofing"]);
  });

  it("takes a family's trades back off, keeping ones another family or the supplier still needs", () => {
    const both = toggleFamily(["roofing_materials"], ["roofing", "waterproofing", "plumbing"], "paint_coatings", KNOWN);
    expect(both.cats.sort()).toEqual(["painting", "plumbing", "roofing", "waterproofing"]);
    // Roofing off: waterproofing stays (paint sells to it too), plumbing stays (picked by hand).
    const off = toggleFamily(both.fams, both.cats, "roofing_materials", KNOWN);
    expect(off.fams).toEqual(["paint_coatings"]);
    expect(off.cats.sort()).toEqual(["painting", "plumbing", "waterproofing"]);
  });

  it("has every product family named in English, French and Spanish", () => {
    for (const lang of ["en", "fr", "es"] as const) {
      const s = getDictionary(lang).auth.onboarding.steps.supplier;
      for (const f of PRODUCT_FAMILIES) expect(s.families[f.id as keyof typeof s.families], `${lang} ${f.id}`).toBeTruthy();
      expect(s.desc.seed).toContain("{items}");
      expect(s.buyers.picked).toContain("{n}");
      expect(s.cheers).toHaveLength(3);
    }
  });

  it("never asks a supplier what jobs they want", () => {
    const steps = readFileSync("src/components/forms/onboarding-steps.tsx", "utf8");
    expect(steps).toMatch(/isSupplier \? s\.supplier\.sell\.title : s\.trades\.title/);
    expect(steps).toMatch(/isSupplier \? s\.supplier\.sell\.sub : s\.trades\.sub/);
    expect(readFileSync("src/components/forms/onboarding-form.tsx", "utf8")).toMatch(/isSupplier=\{role === "supplier"\}/);
    const en = getDictionary("en").auth.onboarding.steps.supplier;
    expect(JSON.stringify(en)).not.toMatch(/jobs|bids|tenders|contracts/i);
  });

  it("drops the open-contract counts from a supplier's sign-up page", () => {
    const flow = readFileSync("src/components/home-v3/signup-flow.tsx", "utf8");
    expect(flow).toMatch(/isSupplier \? t\.supplierTrades : t\.yourTrades/);
    expect(flow).toMatch(/isSupplier \? shownTrades\.map\(\(\{ slug, name \}\) => \(\{ slug, name \}\)\) : shownTrades/);
    expect(flow).toMatch(/isSupplier \? t\.supplierTradesNote : t\.tradesNote/);
    for (const lang of ["en", "fr", "es"] as const) {
      const t = getDictionary(lang).v3Pages.signup;
      expect(t.supplierTrades && t.supplierTradesNote && t.supplierRegions && t.subSupplier).toBeTruthy();
    }
  });
});
