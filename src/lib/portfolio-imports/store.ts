import { IMPORTED_PORTFOLIOS } from "@/data/portfolio-imports";
import type { ImportedEntry, ImportedImage, ImportedPortfolio, WorkItem } from "./types";

/** Public path of one imported entry (under its company's profile). */
export function workPath(orgSlug: string, entrySlug: string): string {
  return `/directory/${orgSlug}/work/${entrySlug}`;
}

export function portfolioFor(orgSlug: string, all: readonly ImportedPortfolio[] = IMPORTED_PORTFOLIOS): ImportedPortfolio | null {
  return all.find((p) => p.slug === orgSlug) ?? null;
}

export function entryFor(orgSlug: string, entrySlug: string, all: readonly ImportedPortfolio[] = IMPORTED_PORTFOLIOS): ImportedEntry | null {
  return portfolioFor(orgSlug, all)?.entries.find((e) => e.slug === entrySlug) ?? null;
}

export function coverOf(entry: ImportedEntry): ImportedImage {
  return entry.images.find((i) => i.id === entry.cover) ?? entry.images[0];
}

/**
 * Every imported entry of the companies in `liveSlugs` (the listings that are
 * live and approved right now), newest import first. Entries of a company that
 * is not listed are never returned, so an import cannot put an unlisted or
 * suspended business on a public page.
 */
export function listWork(liveSlugs: Iterable<string>, all: readonly ImportedPortfolio[] = IMPORTED_PORTFOLIOS): WorkItem[] {
  const live = new Set(liveSlugs);
  const out: WorkItem[] = [];
  for (const p of all) if (live.has(p.slug)) for (const entry of p.entries) out.push({ orgSlug: p.slug, entry });
  // Projects before service examples at the same import time; then by title so the order is stable.
  return out.sort(
    (a, b) =>
      b.entry.importedAt.localeCompare(a.entry.importedAt) ||
      Number(b.entry.kind === "project") - Number(a.entry.kind === "project") ||
      a.entry.title.localeCompare(b.entry.title),
  );
}

/** One entry per company in turn, so a strip of "recent work" is not all one company. */
export function spreadAcrossCompanies(items: readonly WorkItem[], limit: number): WorkItem[] {
  const queues = new Map<string, WorkItem[]>();
  for (const item of items) queues.set(item.orgSlug, [...(queues.get(item.orgSlug) ?? []), item]);
  const out: WorkItem[] = [];
  while (out.length < limit) {
    let took = false;
    for (const queue of queues.values()) {
      const next = queue.shift();
      if (next) { out.push(next); took = true; if (out.length === limit) break; }
    }
    if (!took) break;
  }
  return out;
}

/** Entry counts and up to three cover thumbnails per company (directory cards). */
export function workSummary(all: readonly ImportedPortfolio[] = IMPORTED_PORTFOLIOS): Map<string, { count: number; thumbs: { src: string; alt: string }[] }> {
  return new Map(
    all.filter((p) => p.entries.length > 0).map((p) => [
      p.slug,
      { count: p.entries.length, thumbs: p.entries.slice(0, 3).map((e) => ({ src: coverOf(e).thumb, alt: coverOf(e).alt })) },
    ]),
  );
}

/** Other entries worth showing next to one: same company first is NOT wanted here, so the two lists are separate. */
export function relatedWork(item: WorkItem, pool: readonly WorkItem[], limit = 3): { sameCompany: WorkItem[]; otherCompanies: WorkItem[] } {
  const others = pool.filter((x) => !(x.orgSlug === item.orgSlug && x.entry.slug === item.entry.slug));
  const sameCompany = others.filter((x) => x.orgSlug === item.orgSlug);
  // Same service first, then the rest of that company's work.
  sameCompany.sort((a, b) => Number(b.entry.service === item.entry.service) - Number(a.entry.service === item.entry.service));
  const otherCompanies = item.entry.tradeSlug
    ? others.filter((x) => x.orgSlug !== item.orgSlug && x.entry.tradeSlug === item.entry.tradeSlug)
    : [];
  return { sameCompany: sameCompany.slice(0, limit), otherCompanies: otherCompanies.slice(0, limit) };
}

/** Parses ?similar=<org-slug>/<entry-slug> (the "I need something like this" link). */
export function parseSimilar(raw: string | undefined, all: readonly ImportedPortfolio[] = IMPORTED_PORTFOLIOS): WorkItem | null {
  const m = /^([a-z0-9-]{1,80})\/([a-z0-9-]{1,80})$/.exec(raw ?? "");
  if (!m) return null;
  const entry = entryFor(m[1], m[2], all);
  return entry ? { orgSlug: m[1], entry } : null;
}

/** Before/after pairs in gallery order, and the photos that are not part of a pair. */
export function splitBeforeAfter(images: readonly ImportedImage[]): { pairs: { before: ImportedImage; after: ImportedImage }[]; rest: ImportedImage[] } {
  const befores = images.filter((i) => i.role === "before");
  const afters = images.filter((i) => i.role === "after");
  const n = Math.min(befores.length, afters.length);
  const pairs = Array.from({ length: n }, (_, i) => ({ before: befores[i], after: afters[i] }));
  const paired = new Set(pairs.flatMap((p) => [p.before.id, p.after.id]));
  return { pairs, rest: images.filter((i) => !paired.has(i.id)) };
}
