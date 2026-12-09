import { NextResponse } from "next/server";
import { getMajorProjects } from "@/lib/major-projects/data";
import { collapseLinked, sortProjects } from "@/lib/major-projects/filters";
import { parseProjectQuery, searchProjects } from "@/lib/major-projects/search";
import { compactDollars } from "@/lib/data/fomo";
import { getDictionary } from "@/i18n/dictionaries";
import { hasLocale } from "@/i18n/config";
import { regionName } from "@/i18n/terms";

export const dynamic = "force-dynamic";

const LIMIT = 6;

/**
 * Live suggestions for the /major-projects search box: the best 6 projects for
 * what is typed so far, and how many match in all. Public data only (the same
 * list the page shows), so it is cached briefly at the edge.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const raw = (url.searchParams.get("q") ?? "").slice(0, 120);
  const lang = url.searchParams.get("lang") ?? "en";
  const l = hasLocale(lang) ? lang : "en";
  const headers = { "Cache-Control": "public, max-age=60, s-maxage=300" };
  if (raw.trim().length < 2) return NextResponse.json({ total: 0, items: [] }, { headers });
  try {
    const m = getDictionary(l).majorProjects;
    const live = (await getMajorProjects()).filter((p) => !p.stale);
    const q = parseProjectQuery(raw);
    const hits = collapseLinked(searchProjects(q.terms.length ? live : sortProjects(live, null), q)).map((c) => c.row);
    const items = hits.slice(0, LIMIT).map((p) => ({
      slug: p.slug,
      name: p.name,
      place: [p.city, p.province ? regionName(p.province, l) : null].filter(Boolean).join(", "),
      status: m.statuses[p.status],
      value: p.estValueCad ? compactDollars(p.estValueCad, l) : null,
    }));
    return NextResponse.json({ total: hits.length, items }, { headers });
  } catch {
    return NextResponse.json({ total: 0, items: [] }, { headers: { "Cache-Control": "no-store" } });
  }
}
