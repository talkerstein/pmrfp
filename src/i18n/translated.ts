import { publicTenderSource } from "@/lib/tenders/sources";
import { ENABLED_LOCALES, type Locale } from "./config";

/**
 * THE list of English paths whose page copy is translated (the page sets
 * hreflang with alternatesFor). One list feeds both the language switcher
 * (links to the same page in French/Spanish) and the sitemap (pairs each
 * listed page with its /fr and /es versions), so the two can't disagree.
 * Everything else links to the language's home in the switcher and is listed
 * in English only (its /fr copy canonicalizes to English).
 *
 * Being here does NOT put a page in the sitemap: the sitemap still decides
 * what is indexable (noindex pages such as sign-in, sign-up or thin project
 * pages stay out). Add a pattern here when a page's translation ships.
 */
const PAGES: RegExp[] = [
  /^\/$/,
  /^\/rfps(\/[^/]+)?$/,
  /^\/directory(\/[^/]+)?$/,
  /^\/directory\/[^/]+\/work\/[^/]+$/,
  /^\/suppliers$/,
  /^\/pricing$/,
  /^\/for-trades$/,
  /^\/for-property-managers$/,
  /^\/for-agencies$/,
  /^\/for-public-buyers$/,
  /^\/become-a-supplier$/,
  /^\/rfp-writer$/,
  /^\/jobs(\/[^/]+)?$/,
  /^\/talent(\/[^/]+)?$/,
  /^\/marketplace(\/rules|\/category\/[^/]+(\/[^/]+)?|\/[^/]+)?$/,
  /^\/(about|contact|terms|privacy|disclaimer|refer|refer-a-trade|refer-a-project|get-found|services-for-trades)$/,
  /^\/(advertise|widgets|badge|reports\/public-building-contracts)$/,
  /^\/contract-winners(\/[^/]+)?$/,
  /^\/gc-hub$/,
  /^\/benchmarks(\/[^/]+\/[^/]+)?$/,
  /^\/insights(\/[^/]+\/[^/]+)?$/,
  /^\/trades(\/[^/]+){0,2}$/,
  /^\/(regions|for|vs)(\/[^/]+)?$/,
  /^\/(rfp-templates|cost-guides)(\/[^/]+)?$/,
  /^\/resources(\/(grow|how-to-post-a-quality-rfp|how-to-write-a-commercial-property-maintenance-rfp|contractor-directories))?$/,
  /^\/projects$/,
  // Forum index and category pages (UI translated; member threads stay English).
  /^\/forum(\/[a-z-]+)?$/,
  /^\/(founding-500|reputation|weekly-email|gc-packages\/new)$/,
  /^\/major-projects(\/[^/]+)?$/,
  /^\/buyers(\/[a-z-]+(\/[^/]+)?)?$/,
  /^\/reports\/contract-winners(\/[^/]+)?$/,
  /^\/trusted\/[^/]+$/,
  /^\/permit-history$/,
  // Sign-in/sign-up flows: translated, but noindex, so never in the sitemap.
  /^\/(sign-in|sign-up|forgot-password|reset-password|check-email|onboarding)$/,
  // Platform redesign preview: translated, noindex and behind PMRFP_PLATFORM_PREVIEW, so never in the sitemap.
  /^\/platform(\/.*)?$/,
];

/** `path` without query, hash or trailing slash. */
const bareOf = (path: string) => (path.split(/[?#]/)[0] || "/").replace(/(.)\/+$/, "$1");

// French and Spanish cover the same pages.
const TRANSLATED: Partial<Record<Locale, RegExp[]>> = { fr: PAGES, es: PAGES };

/**
 * Whether `path` (English path, no prefix; query and hash ignored) has a real
 * translated page in `lang`. English is always true.
 */
export function isTranslatedPath(path: string, lang: Locale): boolean {
  if (lang === "en") return true;
  if (!ENABLED_LOCALES.includes(lang)) return false;
  const bare = bareOf(path);
  return (TRANSLATED[lang] ?? []).some((re) => re.test(bare));
}

/** Languages (besides English) this path is translated into: the switcher's rule. */
export function translationsOf(path: string): Locale[] {
  return ENABLED_LOCALES.filter((l) => l !== "en" && isTranslatedPath(path, l));
}

/**
 * Translated pages whose main text is source data that stays in English (a
 * major project's own name and description). The /fr and /es copies stay
 * readable from the language switcher, but for search they are copies of the
 * English page, not pages of their own: they canonicalize to English, carry
 * no hreflang (alternatesFor) and stay out of the sitemap. Thousands of
 * near-identical copies told Google the site is thin. Take a pattern out of
 * here when its data is translated too.
 */
const ENGLISH_DATA: RegExp[] = [/^\/major-projects\/[^/]+$/];

/**
 * Pages built from one record's source data: a tender, a buyer, a contract
 * winner, a directory profile. Only the page around the record is translated;
 * the record (title, scope, names, the company's own description) stays in
 * the language it was written in. A copy counts for Google only when the
 * record is in that language: French for Quebec tenders (SEAO) and Quebec
 * buyers. Every other French or Spanish copy is for readers only, like
 * ENGLISH_DATA (decided Dec 5, 2026).
 */
const SOURCE_DATA: RegExp[] = [
  /^\/rfps\/[^/]+$/,
  /^\/buyers\/[a-z-]+\/[^/]+$/,
  /^\/contract-winners\/[^/]+$/,
  /^\/directory\/[^/]+$/,
  // An imported work entry is written in English from the company's own site.
  /^\/directory\/[^/]+\/work\/[^/]+$/,
  // A monthly market page (trade × province/state) is built from tender and award
  // notices. Only Quebec's are in French; every Spanish copy and every other French
  // copy (e.g. /fr/insights/electrical/us-massachusetts) is a copy of the English page.
  /^\/insights\/[^/]+\/[^/]+$/,
];

/**
 * Language copies kept out of Google altogether. They stay readable from the
 * language switcher, but carry noindex, follow and a canonical to themselves,
 * get no hreflang and stay out of the sitemap (metadata.ts searchRobots and
 * alternatesFor).
 *
 * Spanish directory and buyer pages (hubs included): Google showed them to
 * English and French searchers in Canada (Search Console, Sep 6 to Dec 5 2026:
 * 749 impressions, 4 clicks), because it does not honour a canonical that
 * points to another language. Decided Dec 10, 2026.
 */
const KEPT_OUT: Partial<Record<Locale, RegExp[]>> = {
  es: [/^\/directory(\/.*)?$/, /^\/buyers(\/.*)?$/],
};

/** Whether the `lang` copy of `path` (English path, no prefix) is kept out of Google. English never is. */
export function isKeptOutOfSearch(path: string, lang: Locale): boolean {
  if (lang === "en") return false;
  const bare = bareOf(path);
  return (KEPT_OUT[lang] ?? []).some((re) => re.test(bare));
}

/** Records written in French: Quebec tenders and past contracts from SEAO, Quebec buyer pages and Quebec market pages. */
function hasFrenchSource(bare: string): boolean {
  if (/^\/buyers\/quebec\/[^/]+$/.test(bare)) return true;
  if (/^\/insights\/[^/]+\/quebec$/.test(bare)) return true;
  const tender = /^\/rfps\/([^/]+)$/.exec(bare);
  return Boolean(tender && publicTenderSource(tender[1]).key === "seao");
}

/**
 * Whether `path`'s language copies are judged one by one for search (see
 * ENGLISH_DATA and SOURCE_DATA): a copy Google doesn't get canonicalizes to
 * English, and only the copies it does get carry hreflang.
 */
export function hasSourceData(path: string): boolean {
  const bare = bareOf(path);
  return ENGLISH_DATA.some((re) => re.test(bare)) || SOURCE_DATA.some((re) => re.test(bare));
}

/** Languages (besides English) Google should see as their own page: the sitemap's and hreflang's rule. */
export function indexedTranslationsOf(path: string): Locale[] {
  const bare = bareOf(path);
  if (ENGLISH_DATA.some((re) => re.test(bare))) return [];
  const langs = translationsOf(path).filter((l) => !isKeptOutOfSearch(bare, l));
  if (!SOURCE_DATA.some((re) => re.test(bare))) return langs;
  return langs.filter((l) => l === "fr" && hasFrenchSource(bare));
}
