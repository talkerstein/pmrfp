import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { frenchProvinceWhere, shownTenderSummary } from "@/lib/tenders/summary-lang";
import { buyerFromSummary } from "@/lib/seo/rfp-meta";

/**
 * Quebec (SEAO) tenders are most of the Canadian board. On their French pages
 * (Dec 6, 2026) the free description read "Public tender from … posted on SEAO.
 * Documents are in French." in English, and the plain-language line put a
 * Montreal school board's job "à Québec" (Quebec City) instead of "au Québec".
 */
const STORED = "Public tender from Centre de services scolaire de Montréal / BDA (Montréal), posted on SEAO. Documents are in French.";

describe("SEAO summary in the reader's language", () => {
  it("French", () => {
    expect(shownTenderSummary(STORED, "fr")).toEqual({
      text: "Appel d'offres public publié sur SEAO. Acheteur : Centre de services scolaire de Montréal / BDA (Montréal). Les documents sont en français.",
      ours: true,
    });
  });

  it("Spanish", () => {
    expect(shownTenderSummary(STORED, "es").text).toBe(
      "Licitación pública publicada en SEAO. Comprador: Centre de services scolaire de Montréal / BDA (Montréal). Los documentos están en francés.",
    );
  });

  it("English keeps the stored sentence", () => {
    expect(shownTenderSummary(STORED, "en")).toEqual({ text: STORED, ours: true });
  });

  it("a buyer with no city, and a buyer whose own name has brackets", () => {
    expect(shownTenderSummary("Public tender from Hydro-Québec, posted on SEAO. Documents are in French.", "fr").text).toBe(
      "Appel d'offres public publié sur SEAO. Acheteur : Hydro-Québec. Les documents sont en français.",
    );
    expect(shownTenderSummary("Public tender from Ville de Laval (Service de l'ingénierie) (Laval), posted on SEAO. Documents are in French.", "fr").text).toBe(
      "Appel d'offres public publié sur SEAO. Acheteur : Ville de Laval (Service de l'ingénierie) (Laval). Les documents sont en français.",
    );
  });

  it("any other summary is shown as stored and stays the notice's own text", () => {
    const pm = "Roof replacement on a 40-unit condo, scope attached.";
    expect(shownTenderSummary(pm, "fr")).toEqual({ text: pm, ours: false });
    const toronto = "Public tender from the City of Toronto (Doc123), Ontario: Snow removal. Closes Dec 9, 2026.";
    expect(shownTenderSummary(toronto, "fr")).toEqual({ text: toronto, ours: false });
  });

  it("the stored sentence is untouched, so the buyer is still read from it", () => {
    expect(buyerFromSummary(STORED)).toBe("Centre de services scolaire de Montréal / BDA");
  });

  it("the tender page and the tender card both show the translated text", () => {
    const page = readFileSync("src/app/[lang]/(v3)/rfps/[slug]/page.tsx", "utf8");
    expect(page).toMatch(/shownTenderSummary\(teaser\.summary, lang\)/);
    expect(page).not.toMatch(/<p lang=\{noticeLang\}>\{teaser\.summary\}<\/p>/);
    const card = readFileSync("src/components/public/rfp-card.tsx", "utf8");
    expect(card).toMatch(/shownTenderSummary\(rfp\.summary, lang\)\.text/);
  });
});

describe("French place for a province on its own", () => {
  it("takes the province's own preposition", () => {
    expect(frenchProvinceWhere("fr", "Quebec")).toBe(" au Québec");
    expect(frenchProvinceWhere("fr", "Ontario")).toBe(" en Ontario");
    expect(frenchProvinceWhere("fr", "New Brunswick")).toBe(" au Nouveau-Brunswick");
  });

  it("leaves cities, U.S. states and other languages to the template", () => {
    expect(frenchProvinceWhere("fr", null)).toBeNull();
    expect(frenchProvinceWhere("fr", "New York")).toBeNull();
    expect(frenchProvinceWhere("en", "Quebec")).toBeNull();
    expect(frenchProvinceWhere("es", "Quebec")).toBeNull();
  });

  it("the tender page uses it only when there is no city", () => {
    const page = readFileSync("src/app/[lang]/(v3)/rfps/[slug]/page.tsx", "utf8");
    expect(page).toMatch(/const placeProvince = teaser\.city \? null : canonicalProvince\(/);
    expect(page).toMatch(/frenchProvinceWhere\(lang, placeProvince\) \?\? fill\(d\.summary\.where, \{ place \}\)/);
  });
});
