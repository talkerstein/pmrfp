import { describe, expect, it } from "vitest";
import { alternatesFor } from "@/i18n/metadata";
import { indexedTranslationsOf, translationsOf } from "@/i18n/translated";

/**
 * Dec 5, 2026 (Rishon's call): on pages built from one record (a tender, a
 * buyer, a contract winner, a directory profile) only the page around the
 * record is translated. A language copy counts for Google only when the
 * record itself is in that language: French for Quebec tenders (SEAO) and
 * Quebec buyers. Every Spanish copy, and every other French copy, stays
 * readable from the language switcher but canonicalizes to English, carries
 * no hreflang and stays out of the sitemap.
 */

// Slug shapes as the importers write them (see lib/tenders/sources.ts).
const SEAO_OPEN = "/rfps/remplacement-d-equipements-electriques-et-de-la-generatrice-d-urgence-qc-26-001";
const SEAO_PAST = "/rfps/deneigement-des-toitures-divers-immeubles-de-la-ville-de-rou-qca-44548277";
const FEDERAL = "/rfps/rfsa-general-contractor-and-specialty-trades-services-cb-ws4128712580-doc4128852077";
// A title word "qc" left of the real marker: still a federal tender.
const FEDERAL_IN_QUEBEC = "/rfps/roof-repairs-mont-joli-qc-cb-cw2466670";
const TORONTO = "/rfps/roof-replacement-at-a-fire-hall-tor-5830241025";

describe("which language copies of a data page Google gets", () => {
  it("keeps French, and only French, for Quebec tenders and Quebec buyers", () => {
    for (const path of [SEAO_OPEN, SEAO_PAST, "/buyers/quebec/ville-de-fixture"]) {
      expect(translationsOf(path), path).toEqual(["fr", "es"]);
      expect(indexedTranslationsOf(path), path).toEqual(["fr"]);
    }
  });

  it("drops both copies everywhere else", () => {
    for (const path of [FEDERAL, FEDERAL_IN_QUEBEC, TORONTO, "/buyers/ontario/city-of-fixture", "/contract-winners/fixture-roofing-ltd", "/directory/fixture-roofing-ltd"]) {
      expect(translationsOf(path), path).toEqual(["fr", "es"]);
      expect(indexedTranslationsOf(path), path).toEqual([]);
    }
  });

  it("leaves list and hub pages alone: their text is translated", () => {
    for (const path of ["/rfps", "/contract-winners", "/pricing"]) {
      expect(indexedTranslationsOf(path), path).toEqual(["fr", "es"]);
    }
  });

  // Dec 10, 2026: Spanish directory and buyer pages, hubs included, are kept out
  // of Google (translated.ts KEPT_OUT); the French hubs stay.
  it("keeps the directory and buyer hubs in French only", () => {
    for (const path of ["/directory", "/buyers", "/buyers/quebec", "/buyers/ontario"]) {
      expect(translationsOf(path), path).toEqual(["fr", "es"]);
      expect(indexedTranslationsOf(path), path).toEqual(["fr"]);
    }
  });
});

describe("canonical and hreflang on data pages", () => {
  it("points every copy of an English-data page at English, with no hreflang", () => {
    for (const path of [FEDERAL, "/contract-winners/fixture-roofing-ltd"]) {
      for (const lang of ["en", "fr", "es"] as const) {
        expect(alternatesFor(lang, path), `${lang} ${path}`).toEqual({ canonical: path });
      }
    }
    // Directory profiles and buyer pages: English and French as before; the
    // Spanish copy is kept out of Google, so it names itself (it is noindex).
    for (const path of ["/directory/fixture-roofing-ltd", "/buyers/ontario/city-of-fixture"]) {
      for (const lang of ["en", "fr"] as const) {
        expect(alternatesFor(lang, path), `${lang} ${path}`).toEqual({ canonical: path });
      }
      expect(alternatesFor("es", path), `es ${path}`).toEqual({ canonical: `/es${path}` });
    }
  });

  it("pairs English and French on a Quebec tender; the Spanish copy points at English", () => {
    const languages = { en: SEAO_OPEN, fr: `/fr${SEAO_OPEN}`, "x-default": SEAO_OPEN };
    expect(alternatesFor("en", SEAO_OPEN)).toEqual({ canonical: SEAO_OPEN, languages });
    expect(alternatesFor("fr", SEAO_OPEN)).toEqual({ canonical: `/fr${SEAO_OPEN}`, languages });
    expect(alternatesFor("es", SEAO_OPEN)).toEqual({ canonical: SEAO_OPEN });
  });

  it("keeps every language on translated pages that aren't data pages", () => {
    const alt = alternatesFor("es", "/rfps");
    expect(alt.canonical).toBe("/es/rfps");
    expect(Object.keys(alt.languages ?? {}).sort()).toEqual(["en", "es", "fr", "x-default"]);
  });
});
