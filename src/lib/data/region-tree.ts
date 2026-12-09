/**
 * Regions form a tree (canada → ontario → greater-toronto-area → toronto;
 * united-states → us-texas). A trade serving a region serves everything
 * under it: "Ontario" covers Toronto tenders, "United States" covers Texas.
 * Alert matching used to be exact-id only, so a trade tagged "Ontario" never
 * heard about a Toronto RFP.
 */
export interface RegionNode {
  id: string;
  parent_id: string | null;
  /** Optional: lets nationalRegionIds find "canada" / "united-states" by name. */
  slug?: string | null;
}

/** The country-level regions. A listing filed there was posted for the whole country. */
export const NATIONAL_REGION_SLUGS: ReadonlySet<string> = new Set(["canada", "united-states"]);

/** Ids of the country-level regions (by slug, or by id when the row has no slug). */
export function nationalRegionIds(regions: readonly RegionNode[]): string[] {
  return regions.filter((r) => NATIONAL_REGION_SLUGS.has(r.slug ?? r.id)).map((r) => r.id);
}

/**
 * What a company serves for tender matching: the regions it picked, everything
 * under them, and the national regions. A federal tender filed for all of
 * Canada (36 Defence Construction source lists and a few CanadaBuys notices on
 * Dec 8) is open to a trade anywhere in Canada; the country check in
 * lib/alerts/match keeps a U.S.-wide listing from reaching a Canadian, and the
 * other way round. The free weekly digest already counted these.
 */
export function servedRegionIds(selected: Iterable<string>, regions: RegionNode[]): Set<string> {
  const out = expandRegionIds(selected, regions);
  for (const id of nationalRegionIds(regions)) out.add(id);
  return out;
}

/** The selected region ids plus every descendant. */
export function expandRegionIds(selected: Iterable<string>, regions: RegionNode[]): Set<string> {
  const children = new Map<string, string[]>();
  for (const r of regions) {
    if (!r.parent_id) continue;
    const list = children.get(r.parent_id);
    if (list) list.push(r.id);
    else children.set(r.parent_id, [r.id]);
  }
  const out = new Set<string>();
  const stack = [...selected];
  while (stack.length) {
    const id = stack.pop()!;
    if (out.has(id)) continue; // also guards against a cycle in bad data
    out.add(id);
    stack.push(...(children.get(id) ?? []));
  }
  return out;
}
