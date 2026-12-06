import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { competitorsFor } from "@/lib/seo/competitors.fr";

// Guards the facts re-checked against each competitor's own pages on 2026-12-06.
const LANGS = ["en", "fr", "es"] as const;

function text(lang: (typeof LANGS)[number], slug: string) {
  return JSON.stringify(competitorsFor(lang).find((c) => c.slug === slug));
}

describe("competitor claims (checked 2026-12-06)", () => {
  it.each(LANGS)("Biddingo is shown at $250/yr and never as cheaper or $499 (%s)", (lang) => {
    const t = text(lang, "biddingo");
    expect(t).toContain("250");
    expect(t).not.toContain("499");
    expect(t).not.toMatch(/cheaper|moins cher|más económico/i);
  });

  it.each(LANGS)("BidNet shows its US plan prices, not the old range (%s)", (lang) => {
    const t = text(lang, "bidnet-direct");
    expect(t).toContain("1,999".replace(",", lang === "fr" ? " " : ","));
    expect(t).not.toMatch(/500.{1,6}1.?500/);
  });

  it.each(LANGS)("PlanHub shows the $1,999 Premier price, not $1,199 (%s)", (lang) => {
    const t = text(lang, "planhub");
    expect(t).not.toMatch(/1.?199/);
    expect(t).toMatch(/1.?999/);
  });

  it.each(LANGS)("Dodge says 700,000+, not 750,000 (%s)", (lang) => {
    const t = text(lang, "dodge");
    expect(t).not.toMatch(/750.?000/);
    expect(t).toMatch(/700.?000/);
  });

  it.each(LANGS)("BuildingConnected is not called invitation-only (%s)", (lang) => {
    const t = text(lang, "buildingconnected");
    expect(t).toContain("Plan Room");
    expect(t).not.toMatch(/invitation-only|Sur invitation seulement|Solo por invitaci/i);
  });

  it.each(LANGS)("does not imply a supply of property-manager RFPs (%s)", (lang) => {
    const all = JSON.stringify(competitorsFor(lang));
    expect(all).not.toMatch(/open RFPs from property managers|RFP abiertas de administradores|appels d'offres ouverts des gestionnaires|real RFPs|RFP reales|vrais appels d'offres|RFP comerciales reales/i);
  });

  it.each(LANGS)("no 'no vendor directory' claim about BidNet or Biddingo (%s)", (lang) => {
    for (const slug of ["bidnet-direct", "biddingo"]) {
      const c = competitorsFor(lang).find((x) => x.slug === slug)!;
      const dir = c.rows.find((r) => /directory|répertoire|directorio/i.test(r.feature))!;
      expect(dir.them).not.toMatch(/^(No|Non)$/);
    }
  });

  it("never pairs CanadaBuys with a daily or every-morning claim in /vs, home or SEO copy", () => {
    const files = [
      "src/lib/seo/competitors.ts",
      "src/lib/seo/competitors.fr.ts",
      "src/lib/seo/competitors.es.ts",
      "src/i18n/messages/home.ts",
      "src/i18n/messages/seo.ts",
    ];
    const daily = /every morning|each morning|daily|chaque matin|quotidien|cada mañana|diari|chaque jour|a diario/i;
    for (const f of files) {
      for (const line of readFileSync(f, "utf8").split(/\r?\n/)) {
        if (/canadabuys|achatscanada/i.test(line)) expect(line, f).not.toMatch(daily);
      }
    }
  });
});
