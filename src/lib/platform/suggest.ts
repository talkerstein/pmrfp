/**
 * Type-to-search for the trade and area pickers: which options to suggest
 * for what the person has typed so far. Pure, so it is unit-tested.
 */
export interface PickOption {
  slug: string;
  label: string;
}

/** Lower-case, accents removed, punctuation as spaces: "Saint-Jérôme" and "saint jerome" compare equal. */
export function foldText(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * Up to `limit` options matching `query`, best first: names that start with it,
 * then names with a word that starts with it, then (from three letters) names that contain it.
 * Within a group the list keeps its own order. Options already picked are left out.
 */
export function suggest(options: readonly PickOption[], query: string, taken: ReadonlySet<string> = new Set(), limit = 6): PickOption[] {
  const q = foldText(query);
  if (!q) return [];
  const groups: PickOption[][] = [[], [], []];
  for (const o of options) {
    if (taken.has(o.slug)) continue;
    const name = foldText(o.label);
    if (name.startsWith(q)) groups[0].push(o);
    else if (name.includes(` ${q}`)) groups[1].push(o);
    // One or two letters in the middle of a word is noise ("ro" in "Pest Control").
    else if (q.length >= 3 && name.includes(q)) groups[2].push(o);
  }
  return groups.flat().slice(0, limit);
}
