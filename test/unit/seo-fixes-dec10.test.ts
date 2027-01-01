import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { alternatesFor, searchRobots } from "@/i18n/metadata";
import { indexedTranslationsOf, isKeptOutOfSearch, translationsOf } from "@/i18n/translated";

/**
 * Dec 10, 2026 ("build seo", from the Dec 7 Search Console read):
 * - Spanish directory and buyer pages (hubs included) are kept out of Google.
 *   Google showed them to English and French searchers in Canada (749
 *   impressions, 4 clicks) and ignored their canonical to English. They stay
 *   readable from the language switcher.
 * - /toronto-contracts is titled the way people search ("awarded contracts").
 */

const src = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

const KEPT_OUT = [
  "/directory",
  "/directory/fixture-roofing-ltd",
  "/directory/fixture-roofing-ltd/work/roof-replacement",
  "/buyers",
  "/buyers/ontario",
  "/buyers/quebec",
  "/buyers/ontario/city-of-fixture",
  "/buyers/quebec/ville-de-fixture",
];

describe("Spanish directory and buyer pages are kept out of Google", () => {
  it("covers every Spanish directory and buyer page, and nothing in English or French", () => {
    for (const path of KEPT_OUT) {
      expect(isKeptOutOfSearch(path, "es"), path).toBe(true);
      expect(isKeptOutOfSearch(path, "fr"), path).toBe(false);
      expect(isKeptOutOfSearch(path, "en"), path).toBe(false);
      // Still a translated page: the language switcher keeps offering Spanish.
      expect(translationsOf(path), path).toContain("es");
    }
    // A query or trailing slash doesn't slip past it.
    expect(isKeptOutOfSearch("/directory?category=roofing", "es")).toBe(true);
    expect(isKeptOutOfSearch("/buyers/ontario/", "es")).toBe(true);
  });

  it("leaves other Spanish pages alone", () => {
    for (const path of ["/", "/rfps", "/pricing", "/contract-winners", "/directory-of-nothing", "/buyersguide"]) {
      expect(isKeptOutOfSearch(path, "es"), path).toBe(false);
    }
    expect(indexedTranslationsOf("/rfps")).toEqual(["fr", "es"]);
  });

  it("is never in the sitemap or another page's hreflang", () => {
    for (const path of KEPT_OUT) expect(indexedTranslationsOf(path), path).not.toContain("es");
    for (const lang of ["en", "fr"] as const) {
      const alt = alternatesFor(lang, "/directory");
      expect(alt.canonical).toBe(lang === "en" ? "/directory" : "/fr/directory");
      expect(alt.languages).toEqual({ en: "/directory", fr: "/fr/directory", "x-default": "/directory" });
    }
    expect(alternatesFor("en", "/buyers/ontario").languages).toEqual({ en: "/buyers/ontario", fr: "/fr/buyers/ontario", "x-default": "/buyers/ontario" });
  });

  it("names itself as canonical with no hreflang: a noindex page pointing elsewhere sends two signals", () => {
    for (const path of KEPT_OUT) expect(alternatesFor("es", path), path).toEqual({ canonical: `/es${path}` });
  });

  it("is noindex, follow; other pages keep their own rule", () => {
    const out = { robots: { index: false, follow: true } };
    for (const path of KEPT_OUT) expect(searchRobots("es", path), path).toEqual(out);
    expect(searchRobots("en", "/directory")).toEqual({});
    expect(searchRobots("fr", "/buyers/ontario")).toEqual({});
    expect(searchRobots("es", "/rfps")).toEqual({});
    // A page's own "not worth indexing" still wins in every language.
    expect(searchRobots("en", "/directory", false)).toEqual(out);
    expect(searchRobots("fr", "/directory/fixture-roofing-ltd", false)).toEqual(out);
  });

  it("is applied by all six directory and buyer pages", () => {
    const pages: [file: string, call: RegExp][] = [
      ["src/app/[lang]/(v3)/directory/page.tsx", /\.\.\.searchRobots\(l, "\/directory", !filtered\)/],
      ["src/app/[lang]/(v3)/directory/[slug]/page.tsx", /\.\.\.searchRobots\(l, path, indexable\)/],
      ["src/app/[lang]/(v3)/directory/[slug]/work/[entry]/page.tsx", /\.\.\.searchRobots\(l, path\)/],
      ["src/app/[lang]/(v3)/buyers/page.tsx", /\.\.\.searchRobots\(l, BUYERS_PATH\)/],
      ["src/app/[lang]/(v3)/buyers/[province]/page.tsx", /\.\.\.searchRobots\(l, provincePath\(slug\)\)/],
      ["src/app/[lang]/(v3)/buyers/[province]/[slug]/page.tsx", /const robots = searchRobots\(l, p\.path, indexable\)/],
    ];
    for (const [file, call] of pages) {
      const text = src(file);
      expect(text, file).toMatch(call);
      // No page sets its own noindex beside the shared rule any more (one rule, one place).
      expect(text, file).not.toMatch(/\? \{\} : \{ robots: \{ index: false, follow: true \} \}/);
    }
    // The work page's canonical follows alternatesFor, so its Spanish copy names itself.
    expect(src("src/app/[lang]/(v3)/directory/[slug]/work/[entry]/page.tsx")).toMatch(/canonical: `\$\{base\}\$\{String\(alternatesFor\(l, path\)\.canonical\)\}`/);
  });
});

describe("/toronto-contracts title", () => {
  it("uses the searchers' words", () => {
    const page = src("src/app/[lang]/(v3)/toronto-contracts/page.tsx");
    expect(page).toMatch(/title: "City of Toronto awarded contracts: who wins"/);
    // "Published", never "Every": awards to individuals are not listed, and both places say so.
    expect(page).toMatch(/description:\s*"Published City of Toronto awarded contracts/);
    expect(page).not.toMatch(/Every City of Toronto/);
    expect(page.match(/Awards to individuals are left out of the list\./g)).toHaveLength(2);
    expect(page).toMatch(/eyebrow="City of Toronto awarded contracts"/);
  });
});
