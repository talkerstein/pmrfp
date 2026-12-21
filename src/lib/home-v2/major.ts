import { unstable_cache } from "next/cache";
import { MAJOR_PROJECTS_TAG } from "@/lib/supabase/public-cache";
import { getMajorProjects } from "@/lib/major-projects/data";
import { collapseLinked, sortProjects } from "@/lib/major-projects/filters";
import type { MajorProjectCategory, MajorProjectStatus } from "@/lib/major-projects/model";

export interface MajorSummary {
  /** Live projects, one per project (the same project in two sources counts once). */
  count: number;
  /** Sum of the stated values, in Canadian dollars. */
  value: number;
  top: { slug: string; name: string; city: string | null; province: string | null; value: number; status: MajorProjectStatus; category: MajorProjectCategory }[];
}

const EMPTY: MajorSummary = { count: 0, value: 0, top: [] };

/**
 * What the home shows of the major projects list: how many, worth what, and the
 * first three on that list with a stated value (the visitor's province first,
 * then under construction, then the largest). The home renders on
 * every request, so the list itself is only sorted once an hour per province.
 * Canada only, like the page it links to.
 */
export const majorSummary = unstable_cache(
  async (province: string | null): Promise<MajorSummary> => {
    const rows = (await getMajorProjects()).filter((p) => !p.stale && p.status !== "completed" && p.status !== "cancelled");
    if (rows.length === 0) return EMPTY;
    const live = collapseLinked(sortProjects(rows, province)).map((c) => c.row);
    return {
      count: live.length,
      value: live.reduce((sum, p) => sum + (p.estValueCad ?? 0), 0),
      top: live
        .filter((p) => p.estValueCad)
        .slice(0, 3)
        .map((p) => ({ slug: p.slug, name: p.name, city: p.city, province: p.province, value: p.estValueCad!, status: p.status, category: p.category })),
    };
  },
  ["home-v2-major-v1"],
  { tags: [MAJOR_PROJECTS_TAG], revalidate: 3600 },
);
