/**
 * A sitemap <lastmod> only when the page has a real date of its own (a
 * tender's posting date, a project's source update, a supplier's latest
 * award). Undefined otherwise, so the entry carries no <lastmod> at all.
 *
 * Why: Google uses lastmod only from sites where it is consistently accurate.
 * Stamping every page with the time of the request told Google that thousands
 * of pages changed on every fetch, which teaches it to ignore the field.
 *
 *   sitemapDate("2026-11-29")            -> 2026-11-29T12:00:00.000Z
 *   sitemapDate("2026-11-29T08:15:00Z")  -> that instant
 *   sitemapDate(null | "" | "junk")      -> undefined
 */
export function sitemapDate(value: string | null | undefined, now: number = Date.now()): Date | undefined {
  if (!value) return undefined;
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T12:00:00Z` : value);
  const t = d.getTime();
  // A date in the future is a data error, not a modification time.
  if (Number.isNaN(t) || t > now + 24 * 60 * 60 * 1000) return undefined;
  return d;
}
