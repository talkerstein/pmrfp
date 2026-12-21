import type { MajorCard } from "@/components/home-v2/market";

/**
 * LOCALHOST ONLY. The page asks for these only when sampleMode() says "sample"
 * (no database, not production), so the design can be judged before launch.
 *
 * PREVIEW_COMPANIES: businesses whose real photos are already in this repo
 * (data/portfolio-imports). The local sample directory does not contain them,
 * so the preview shows their real work under their real names and links to the
 * general directory page. In production the names, places and trades come from
 * the live listing, and a business that is not listed is never shown.
 *
 * PREVIEW_PROJECTS: made-up rows, marked as sample on screen. The real ones come
 * from the major projects data, which needs the live database.
 */
export const PREVIEW_COMPANIES: Record<string, string> = {
  "crystal-ball-windows": "Crystal Ball Windows",
  "brickstone-construction": "Brickstone Construction",
  "baths-only": "Baths Only",
  "orbit-landscaping": "Orbit Landscaping",
  "hetz-electrical": "Hetz Electrical",
};

export const PREVIEW_PROJECTS: Omit<MajorCard, "href">[] = [
  { key: "sample-1", name: "Hospital patient tower", place: "Sample city, Ontario", value: "$420M", status: "Under construction", kind: "Institutional", sample: true },
  { key: "sample-2", name: "Transit maintenance yard", place: "Sample city, Alberta", value: "$185M", status: "Approved", kind: "Infrastructure", sample: true },
  { key: "sample-3", name: "Mixed-use towers and retail", place: "Sample city, British Columbia", value: "$96M", status: "Proposed", kind: "Mixed use", sample: true },
];
