import { CA_PROVINCES, isUsState } from "@/lib/geo";

/**
 * How real records are put in order on the new home. Pure and client-safe.
 * Added Dec 21, 2026, after the first look at the page on the live database.
 */

/** Fewer days than this and most visitors can't get a bid in, so it doesn't lead the board. */
export const LEAD_DAYS = 5;

/**
 * The board opens on work a visitor still has time to bid on. Tenders closing
 * sooner, and a repeat of one already listed, follow in the order they came.
 * Nothing is dropped.
 */
export function biddableFirst<T extends { title: string; place: string; days: number | null }>(items: readonly T[]): T[] {
  const seen = new Set<string>();
  const first: T[] = [];
  const rest: T[] = [];
  for (const it of items) {
    const key = `${it.title}|${it.place}|${it.days}`;
    const lead = !seen.has(key) && (it.days === null || it.days >= LEAD_DAYS);
    seen.add(key);
    (lead ? first : rest).push(it);
  }
  return [...first, ...rest];
}

/** Provinces or states A to Z, then cities and areas A to Z. */
export function provincesFirst<T extends { name: string }>(regions: readonly T[]): T[] {
  const isProvince = (name: string) => (CA_PROVINCES as readonly string[]).includes(name) || isUsState(name);
  return [...regions].sort((a, b) => Number(isProvince(b.name)) - Number(isProvince(a.name)) || a.name.localeCompare(b.name));
}

/**
 * Where a business works, as the visitor's country sees it: the whole country
 * if it says so, else its areas in this country. Areas in the other country
 * are left off (the two are never mixed), unless they are all there is.
 */
export function areasIn(areas: readonly string[], here: ReadonlySet<string>, wholeCountry: string): string[] {
  if (areas.includes(wholeCountry)) return [wholeCountry];
  const local = areas.filter((a) => here.has(a));
  return local.length ? local : [...areas];
}
