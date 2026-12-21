/**
 * Carries what a visitor searched for on the home into the link they click
 * next: into the results page's own filters, or through sign-up and back.
 *
 *   /sign-up?role=trade&next=/rfps  +  { q: "roof", category: "roofing", region: "ontario" }
 *   → /sign-up?role=trade&next=/rfps?q=roof&category=roofing&region=ontario&trade=roofing&region=ontario
 *
 * Sign-up reads `next` (where they land), `trade` and `region` (picked for them
 * on the form and again at set-up). Pure and client-safe. Sign-up re-validates
 * all of it: safeNextPath, the trade list and the region list.
 */

export interface SearchPick {
  q?: string;
  /** Trade slug. */
  category?: string;
  /** Region slug. */
  region?: string;
}

/** Pages that read these filters from their address today. */
const READS: Record<string, readonly (keyof SearchPick)[]> = {
  "/rfps": ["q", "category", "region"],
  "/directory": ["q", "category", "region"],
  "/suppliers": ["q", "category", "region"],
  "/major-projects": ["q"],
  "/pm-dashboard/rfps/new": ["category", "region"],
};

/** The return path is kept in a cookie too, which holds 300 characters (lib/auth/signup-intent). */
export const MAX_NEXT = 300;

const LOCALE = /^\/(fr|es)(?=\/|$)/;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function clean(pick: SearchPick): SearchPick {
  const q = (pick.q ?? "").trim().replace(/\s+/g, " ").slice(0, 120);
  const slug = (v: string | undefined) => (v && v.length <= 80 && SLUG.test(v) ? v : undefined);
  return { q: q || undefined, category: slug(pick.category), region: slug(pick.region) };
}

/** Adds the filters a page reads to its address. Unknown pages come back unchanged. */
export function withFilters(path: string, pick: SearchPick): string {
  const [base, qs = ""] = path.split("?");
  const reads = READS[base.replace(LOCALE, "") || "/"];
  if (!reads) return path;
  const p = new URLSearchParams(qs);
  const c = clean(pick);
  for (const k of reads) if (c[k] && !p.has(k)) p.set(k, c[k]!);
  const tail = p.toString();
  return tail ? `${base}?${tail}` : base;
}

/** The link with the visitor's search in it. Sign-up links carry it to the page they return to. */
export function carrySearch(href: string, pick: SearchPick): string {
  const [base, qs = ""] = href.split("?");
  if (base.replace(LOCALE, "") !== "/sign-up") return withFilters(href, pick);
  const p = new URLSearchParams(qs);
  const c = clean(pick);
  const next = p.get("next");
  if (next) {
    const full = withFilters(next, c);
    // Too long to survive the round trip: keep the trade and place, drop the words.
    const kept = full.length <= MAX_NEXT ? full : withFilters(next, { ...c, q: undefined });
    p.set("next", kept.length <= MAX_NEXT ? kept : next);
  }
  if (c.category) p.set("trade", c.category);
  if (c.region) p.set("region", c.region);
  const tail = p.toString();
  return tail ? `${base}?${tail}` : base;
}
