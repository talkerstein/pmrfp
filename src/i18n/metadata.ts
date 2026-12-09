import type { Metadata } from "next";
import { DEFAULT_LOCALE, ENABLED_LOCALES, localizePath, type Locale } from "./config";
import { hasSourceData, indexedTranslationsOf } from "./translated";

/**
 * canonical + hreflang for a translated page. `path` is the English path
 * ("/rfps"); each language points at its own URL and x-default at English.
 *
 *   alternates: alternatesFor(lang, "/rfps")
 *
 * Pages that are NOT translated yet keep `alternates: { canonical: "/path" }`
 * (English), so their /fr copies canonicalize to English instead of competing.
 *
 * Pages built from source data (translated.ts ENGLISH_DATA and SOURCE_DATA:
 * major projects, tenders, buyers, contract winners, directory profiles) are
 * judged copy by copy. A copy Google doesn't get (indexedTranslationsOf), such
 * as every Spanish copy, canonicalizes to English. The copies it does get (a
 * Quebec tender in French) point at each other with hreflang. The sitemap
 * lists the same copies.
 */
export function alternatesFor(lang: Locale, path: string): NonNullable<Metadata["alternates"]> {
  if (hasSourceData(path)) {
    const en = localizePath(path, DEFAULT_LOCALE);
    const langs = indexedTranslationsOf(path);
    if (!langs.length || (lang !== DEFAULT_LOCALE && !langs.includes(lang))) return { canonical: en };
    const hreflang: Record<string, string> = { [DEFAULT_LOCALE]: en };
    for (const l of langs) hreflang[l] = localizePath(path, l);
    hreflang["x-default"] = en;
    return { canonical: localizePath(path, lang), languages: hreflang };
  }
  const hreflang: Record<string, string> = {};
  for (const l of ENABLED_LOCALES) hreflang[l] = localizePath(path, l);
  hreflang["x-default"] = localizePath(path, DEFAULT_LOCALE);
  return { canonical: localizePath(path, lang), languages: hreflang };
}
