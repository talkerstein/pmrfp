import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SUPPLIER_FAMILIES, familiesFor, toggleFamily, tradesForFamilies } from "@/lib/onboarding/supplier-families";
import { PRODUCT_FAMILIES } from "@/lib/ads/taxonomy";
import { getDictionary } from "@/i18n/dictionaries";

const KNOWN = ["electrical", "lighting", "roofing", "waterproofing", "painting", "plumbing"];

describe("supplier set-up: what you sell picks the trades that buy it", () => {
  it("adds a product family's trades, only ones on the list", () => {
    expect(tradesForFamilies(["roofing_materials"], KNOWN).sort()).toEqual(["roofing", "waterproofing"]);
    // security-systems and building-automation are not on this list.
    expect(tradesForFamilies(["wire_cable"], KNOWN)).toEqual(["electrical"]);
    const r = toggleFamily([], ["plumbing"], "roofing_materials", KNOWN, ["plumbing"]);
    expect(r.fams).toEqual(["roofing_materials"]);
    expect(r.cats.sort()).toEqual(["plumbing", "roofing", "waterproofing"]);
  });

  it("takes a family's trades back off, keeping ones another family or the supplier still needs", () => {
    const both = toggleFamily(["roofing_materials"], ["roofing", "waterproofing", "plumbing"], "paint_coatings", KNOWN, ["plumbing"]);
    expect(both.cats.sort()).toEqual(["painting", "plumbing", "roofing", "waterproofing"]);
    // Roofing off: waterproofing stays (paint sells to it too), plumbing stays (picked by hand).
    const off = toggleFamily(both.fams, both.cats, "roofing_materials", KNOWN, ["plumbing"]);
    expect(off.fams).toEqual(["paint_coatings"]);
    expect(off.cats.sort()).toEqual(["painting", "plumbing", "waterproofing"]);
  });

  it("has every product family named in English, French and Spanish", () => {
    for (const lang of ["en", "fr", "es"] as const) {
      const s = getDictionary(lang).auth.onboarding.steps.supplier;
      for (const f of SUPPLIER_FAMILIES) expect(s.families[f.id as keyof typeof s.families], `${lang} ${f.id}`).toBeTruthy();
      expect(s.desc.seed).toContain("{items}");
      expect(s.buyers.picked).toContain("{n}");
      expect(s.cheers).toHaveLength(3);
    }
  });

  it("covers suppliers who don't sell building materials: those choices pick every trade", () => {
    // The ads' product families are all still there, untouched.
    for (const f of PRODUCT_FAMILIES) expect(SUPPLIER_FAMILIES.find((x) => x.id === f.id)?.trades).toEqual(f.trades);
    const services = familiesFor(KNOWN).filter((f) => f.group === "services").map((f) => f.id);
    expect(services).toEqual(expect.arrayContaining(["payments_pos", "marketing_web", "insurance_bonding", "equipment_rental"]));
    expect(tradesForFamilies(["payments_pos"], KNOWN).sort()).toEqual([...KNOWN].sort());
    // A materials family with no trade on the list is not offered.
    expect(familiesFor(["plumbing"]).some((f) => f.id === "roofing_materials")).toBe(false);
  });

  it("never removes a trade the supplier tapped themselves when a choice comes off", () => {
    const on = toggleFamily([], ["plumbing"], "payments_pos", KNOWN, ["plumbing"]);
    expect(on.cats.sort()).toEqual([...KNOWN].sort());
    const off = toggleFamily(on.fams, on.cats, "payments_pos", KNOWN, ["plumbing"]);
    expect(off).toEqual({ fams: [], cats: ["plumbing"] });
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

  it("offers a supplier a free listing at sign-up, not a Trade Pro pick", () => {
    const flow = readFileSync("src/components/home-v3/signup-flow.tsx", "utf8");
    // A supplier without a paid-plan link never carries the Trade Pro pick to checkout.
    expect(flow).toContain("const supplierFree = isSupplier && !p.intent;");
    expect(flow).toContain('plan === "pro" && !supplierFree');
    // The two-plan picker is for trades only; the supplier pane links to ads and keeps Trade Pro one link away.
    expect(flow).toContain("{isSeller && !p.intent && !supplierFree && !trial && (");
    expect(flow).toContain('href={L("/advertise")}');
    expect(flow).toContain('href={L("/pricing")}');
    for (const lang of ["en", "fr", "es"] as const) {
      const s = getDictionary(lang).v3Pages.signup.supplierPlan;
      expect(s.points).toHaveLength(3);
      for (const k of ["head", "sub", "adTitle", "adBody", "adLink", "proNote", "proLink", "cont", "sum"] as const) expect(s[k], `${lang} ${k}`).toBeTruthy();
      // No bid or RFP promises in what a supplier gets, and no traffic claim for the ad spots.
      expect(s.points.join(" ")).not.toMatch(/RFP|bids?\b|appels d'offres|licitaciones/i);
      expect(`${s.adTitle} ${s.adBody}`).not.toMatch(/\d/);
    }
  });
});
