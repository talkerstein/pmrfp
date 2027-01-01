import { unstable_cache, revalidateTag } from "next/cache";
import { createSingleFlight } from "@/lib/concurrency";
import { createReadClient } from "@/lib/supabase/read";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { vpsAppDatabase } from "@/lib/d1/http-binding";
import { isVpsLiveCustomerAuth } from "@/lib/d1/staging-config";
import { customerAppAuthority } from "../../../workers/d1-api/customer-signup";
import { normalizeWebsiteUrl, type LinkOrg } from "./policy";

/**
 * Reads of the "earn the link" columns (migration 20261024000100) for public
 * pages, through the cookieless anon client. Every read degrades to "not
 * earned" (nofollow): a database without the columns, a failed query or a
 * missing company all give the safe answer.
 */

export const LINK_COLUMNS = "slug,website,profile_status,status,approved_at,created_at,link_trusted,link_paid,link_badge,risk_flagged";

export interface LinkRow {
  slug: string | null;
  website: string | null;
  profile_status: string | null;
  status: string | null;
  approved_at: string | null;
  created_at: string | null;
  link_trusted: boolean | null;
  link_paid: boolean | null;
  link_badge: boolean | null;
  risk_flagged: boolean | null;
}

/** A row from organizations (LINK_COLUMNS) as the policy's input. */
export function linkOrgFromRow(r: Partial<LinkRow> | null | undefined): LinkOrg {
  return {
    slug: r?.slug ?? null,
    website: r?.website ?? null,
    profileStatus: r?.profile_status ?? null,
    status: r?.status ?? null,
    approvedAt: r?.approved_at ?? r?.created_at ?? null,
    linkTrusted: Boolean(r?.link_trusted),
    paid: Boolean(r?.link_paid),
    badgeInstalled: Boolean(r?.link_badge),
    riskFlagged: Boolean(r?.risk_flagged),
  };
}

/**
 * The link signals of one company by its profile slug (the contract-winner
 * page knows the company only by slug). Null on any failure.
 */
export async function getOrgLinkOrg(slug: string | null | undefined): Promise<LinkOrg | null> {
  const native = isVpsLiveCustomerAuth();
  if (!slug || (!native && !isSupabaseConfigured())) return null;
  try {
    if (native) {
      const row = await vpsAppDatabase().prepare(`SELECT ${LINK_COLUMNS} FROM organizations
        WHERE slug=? AND profile_status='approved' AND status='active' AND is_demo=0 AND ${customerAppAuthority}`)
        .bind(slug).first<LinkRow>();
      return row ? linkOrgFromRow(row) : null;
    }
    const { data, error } = await createReadClient()
      .from("organizations")
      .select(LINK_COLUMNS)
      .eq("slug", slug)
      .eq("profile_status", "approved")
      .maybeSingle<LinkRow>();
    if (error || !data) return null;
    return linkOrgFromRow(data);
  } catch {
    return null;
  }
}

const NOINDEX_KEEP_MS = 10 * 60_000;
/** After a failed read, leave the database alone for a minute instead of asking on every request. */
const NOINDEX_RETRY_MS = 60_000;

let heldNoindex: { slugs: ReadonlySet<string>; until: number } | null = null;
const singleFlight = createSingleFlight();

/** Throws when the list can't be read. */
async function queryNoindexSlugs(native: boolean): Promise<ReadonlySet<string>> {
  if (native) {
    // Written the way the partial index organizations_not_indexable_idx is, so SQLite can use it.
    const rows = await vpsAppDatabase().prepare(`SELECT slug FROM organizations WHERE NOT profile_indexable AND ${customerAppAuthority}
      ORDER BY slug LIMIT 5000`).all<{ slug: string }>();
    return new Set(rows.results.map((row) => row.slug));
  }
  const { data, error } = await createReadClient().from("organizations").select("slug").eq("profile_indexable", false).limit(5000);
  if (error || !data) throw new Error(error?.message ?? "no data");
  return new Set((data as { slug: string }[]).map((r) => r.slug));
}

/**
 * Slugs of approved profiles below the quality bar (organizations.profile_indexable
 * = false, kept by lib/links/sync): the sitemap leaves them out, and they don't
 * count toward a place page's own content (lib/seo/place-pages).
 *
 * Held in memory for ten minutes per server process, so every place page and
 * the sitemap share one read. When a read fails the last good list stays in
 * use; it is empty only when there has never been one. Never throws.
 */
export async function getNoindexSlugs(): Promise<ReadonlySet<string>> {
  const native = isVpsLiveCustomerAuth();
  if (!native && !isSupabaseConfigured()) return new Set();
  if (heldNoindex && heldNoindex.until > Date.now()) return heldNoindex.slugs;
  return singleFlight("noindex-slugs", async () => {
    try {
      const slugs = await queryNoindexSlugs(native);
      heldNoindex = { slugs, until: Date.now() + NOINDEX_KEEP_MS };
    } catch (err) {
      console.error("[links] noindex list read failed:", err instanceof Error ? err.message : err);
      heldNoindex = { slugs: heldNoindex?.slugs ?? new Set(), until: Date.now() + NOINDEX_RETRY_MS };
    }
    return heldNoindex.slugs;
  });
}

/** Tests only. */
export function forgetNoindexSlugs(): void {
  heldNoindex = null;
}

/* ------------------------------------------------------------------ click-out targets */

export const OUT_TAG = "org-links";
const OUT_TTL_SECONDS = 3600;

/**
 * slug -> the company's stored website, for /out/<slug>. One indexed lookup,
 * cached for an hour per slug; a profile edit purges every entry (purgeOutCache).
 * Only approved, active, non-demo companies resolve: a held, rejected or
 * suspended listing sends nobody anywhere.
 */
async function lookupTarget(slug: string): Promise<string | null> {
  const { data, error } = await createReadClient()
    .from("organizations")
    .select("website,profile_status,status,is_demo")
    .eq("slug", slug)
    .maybeSingle<{ website: string | null; profile_status: string; status: string; is_demo: boolean }>();
  if (error || !data) return null;
  if (data.profile_status !== "approved" || data.status !== "active" || data.is_demo) return null;
  return normalizeWebsiteUrl(data.website);
}

// Built on first use, not at import: importing this file (every directory page
// does) must not need the Next cache to be there.
let cachedTarget: ((slug: string) => Promise<string | null>) | null = null;

/** The stored website for a slug, or null (unknown, not live, or no website). Never throws. */
export async function getOutTarget(slug: string): Promise<string | null> {
  const native = isVpsLiveCustomerAuth();
  if (!/^[a-z0-9][a-z0-9-]{0,159}$/i.test(slug) || (!native && !isSupabaseConfigured())) return null;
  try {
    if (native) {
      const row = await vpsAppDatabase().prepare(`SELECT website FROM organizations WHERE slug=? AND profile_status='approved'
        AND status='active' AND is_demo=0 AND ${customerAppAuthority}`).bind(slug.toLowerCase()).first<{ website: string | null }>();
      return normalizeWebsiteUrl(row?.website);
    }
    cachedTarget ??= unstable_cache(lookupTarget, ["org-out-target"], { revalidate: OUT_TTL_SECONDS, tags: [OUT_TAG] });
    return await cachedTarget(slug.toLowerCase());
  } catch {
    return null;
  }
}

/** After a profile edit or an admin decision: the next click looks the company up again. */
export function purgeOutCache(): void {
  try {
    revalidateTag(OUT_TAG, { expire: 0 });
  } catch {
    // Outside a Next request (tests, scripts): nothing to purge.
  }
}
