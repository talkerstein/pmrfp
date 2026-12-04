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

// French and Spanish cover the same pages.
const TRANSLATED: Partial<Record<Locale, RegExp[]>> = { fr: PAGES, es: PAGES };

/**
 * Whether `path` (English path, no prefix; query and hash ignored) has a real
 * translated page in `lang`. English is always true.
 */
export function isTranslatedPath(path: string, lang: Locale): boolean {
  if (lang === "en") return true;
  if (!ENABLED_LOCALES.includes(lang)) return false;
  const bare = (path.split(/[?#]/)[0] || "/").replace(/(.)\/+$/, "$1");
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

/** Whether `path`'s French and Spanish copies are for readers only (see ENGLISH_DATA). */
export function hasEnglishOnlyData(path: string): boolean {
  const bare = (path.split(/[?#]/)[0] || "/").replace(/(.)\/+$/, "$1");
  return ENGLISH_DATA.some((re) => re.test(bare));
}

/** Languages (besides English) Google should see as their own page: the sitemap's and hreflang's rule. */
export function indexedTranslationsOf(path: string): Locale[] {
  return hasEnglishOnlyData(path) ? [] : translationsOf(path);
}
