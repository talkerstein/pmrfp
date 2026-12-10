import { getVendorCard } from "@/lib/data/directory";
import { SITE } from "@/lib/site";
import { fmt } from "@/i18n/format";
import { parseSimilar, workPath } from "./store";
import type { ImportedPortfolio } from "./types";

/**
 * RFP form defaults for "I need something like this" on an imported work
 * entry: a title, a summary that points at the example, and its trade. Null
 * when the reference is unknown or the company is no longer listed, so a
 * stale or hand-typed link just opens a blank form.
 */
export async function similarWorkDefaults(
  raw: string | undefined,
  categorySlugs: readonly string[],
  t: { title: string; summary: string },
  o: { vendorName?: (slug: string) => Promise<string | null>; all?: readonly ImportedPortfolio[] } = {},
): Promise<{ title: string; summary: string; categories?: string[] } | null> {
  const item = parseSimilar(raw, o.all);
  if (!item) return null;
  const name = await (o.vendorName ?? (async (slug: string) => (await getVendorCard(slug))?.name ?? null))(item.orgSlug);
  if (!name) return null;
  const url = `${SITE.url.replace(/\/$/, "")}${workPath(item.orgSlug, item.entry.slug)}`;
  const trade = item.entry.tradeSlug && categorySlugs.includes(item.entry.tradeSlug) ? item.entry.tradeSlug : null;
  return {
    title: fmt(t.title, { service: item.entry.service }).slice(0, 120),
    summary: fmt(t.summary, { name, title: item.entry.title, url }),
    ...(trade ? { categories: [trade] } : {}),
  };
}
