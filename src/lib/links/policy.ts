/**
 * Who gets a followed link. PMRFP's link to a member's own website is
 * rel="nofollow ugc", through the counting redirect /out/<slug>, for every
 * company: free or paid, badge or no badge. The only followed links are
 * editorial: an admin marks a listing trusted (organizations.link_trusted,
 * for house and sister companies PMRFP vouches for itself), and a trusted,
 * approved listing that isn't suspended or rejected gets a normal link
 * straight to its site. That is never sold or traded.
 *
 * Why: Google's spam policies count exchanging money for links, and "link to
 * me and I'll link to you" exchanges, as link spam; a paid link has to carry
 * rel="sponsored" or "nofollow". Until 2026-12-07 an active paid plan, or our
 * badge on the member's own site, plus 14 days live, unlocked a followed link
 * here ("earn the link"): that was both. Every company gets its listing and
 * its website link free, so a paying member's link isn't a paid placement
 * either: it carries the same nofollow ugc as everyone's, and paying changes
 * nothing about it.
 *
 * The daily sync still records link_paid and link_badge (lib/links/sync); they
 * no longer change a link. Pure and unit-tested (test/unit/link-policy.test.ts);
 * every page that prints a member's website goes through websiteLink() so the
 * rule lives in one place. No copy anywhere promises rankings.
 */

export const REL_EARNED = "noopener noreferrer";
export const REL_UNEARNED = "noopener noreferrer nofollow ugc";

/** What the policy needs to know about a company. Every field optional: missing means "no". */
export interface LinkOrg {
  slug?: string | null;
  website?: string | null;
  profileStatus?: string | null;
  /** organizations.status ('active' | 'suspended' | 'deleted' ...). */
  status?: string | null;
  /** When the listing was approved. Carried for callers; the rule has no age test since 2026-12-07. */
  approvedAt?: string | Date | null;
  /** Admin override (organizations.link_trusted): the only way to a followed link. */
  linkTrusted?: boolean | null;
  /** Active paid plan (organizations.link_paid, kept by lib/links/sync). Recorded only: never changes a link. */
  paid?: boolean | null;
  /** Badge detected on the member's own website (organizations.link_badge). Recorded only: never changes a link. */
  badgeInstalled?: boolean | null;
  /** The spam check flagged this listing (organizations.risk_flagged). */
  riskFlagged?: boolean | null;
}

/** Suspended or deleted at the organization level, or suspended / rejected at the profile level. */
export function isBlockedOrg(org: Pick<LinkOrg, "profileStatus" | "status">): boolean {
  return org.status === "suspended" || org.status === "deleted" || org.profileStatus === "suspended" || org.profileStatus === "rejected";
}

export type LinkReason = "trusted";

export interface LinkStatus {
  /** A normal, followed link: only a trusted, approved listing. */
  earned: boolean;
  /** "trusted" when followed, else null. */
  reason: LinkReason | null;
  /** Approved and not blocked: the profile, and so its website link, shows on public pages. */
  approved: boolean;
  /** Approved but flagged by the spam check: still live (nofollow, noindex) until an admin decides. */
  underReview: boolean;
}

/** The whole decision, with what the dashboard card shows. Nothing a member can buy or install changes it. */
export function linkStatus(org: LinkOrg): LinkStatus {
  const approved = org.profileStatus === "approved" && !isBlockedOrg(org);
  const earned = approved && Boolean(org.linkTrusted);
  return { earned, reason: earned ? "trusted" : null, approved, underReview: approved && Boolean(org.riskFlagged) };
}

/** True when the member's website link may be a followed link (a trusted, approved listing). */
export function linkEarned(org: LinkOrg): boolean {
  return linkStatus(org).earned;
}

/** The rel attribute for a link from PMRFP to this member's website. */
export function websiteRel(org: LinkOrg): string {
  return linkEarned(org) ? REL_EARNED : REL_UNEARNED;
}

/** A typed website as an absolute http(s) URL, or null when it isn't one. */
export function normalizeWebsiteUrl(raw: string | null | undefined): string | null {
  const s = (raw ?? "").trim();
  if (!s || /[\s<>"]/.test(s)) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(s) ? s : `https://${s}`;
  try {
    const u = new URL(withScheme);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    if (!u.hostname.includes(".")) return null;
    return u.toString();
  } catch {
    return null;
  }
}

/** The destination with utm_source=pmrfp.com, so the company sees PMRFP in its own analytics. */
export function withUtm(target: string): string {
  try {
    const u = new URL(target);
    if (!u.searchParams.has("utm_source")) {
      u.searchParams.set("utm_source", "pmrfp.com");
      u.searchParams.set("utm_medium", "referral");
    }
    return u.toString();
  } catch {
    return target;
  }
}

/** The path of the click-out redirect for a company. */
export function outPath(slug: string): string {
  return `/out/${encodeURIComponent(slug)}`;
}

export interface WebsiteLink {
  /** Where the anchor points: the website itself when followed, else PMRFP's counting redirect. */
  href: string;
  rel: string;
  /** Followed (a trusted listing). */
  earned: boolean;
  /** The site's address as shown ("acme.ca"). */
  label: string;
}

export function displayHost(url: string): string {
  return url.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/$/, "");
}

/**
 * Everything a page needs to print a member's website link. Null when there
 * is no usable website (or, for a nofollow link, no slug to count through).
 */
export function websiteLink(org: LinkOrg): WebsiteLink | null {
  const url = normalizeWebsiteUrl(org.website);
  if (!url) return null;
  const earned = linkEarned(org);
  if (earned) return { href: url, rel: REL_EARNED, earned: true, label: displayHost(url) };
  const slug = (org.slug ?? "").trim();
  // No slug to count through: still print it, nofollow, direct.
  return { href: slug ? outPath(slug) : url, rel: REL_UNEARNED, earned: false, label: displayHost(url) };
}

/**
 * A member's website for structured data (JSON-LD url / sameAs): only when the
 * link itself is followed, so structured data never hands out what the page
 * withholds (lib/seo/jsonld).
 */
export function structuredDataUrl(org: LinkOrg): string | undefined {
  if (!linkEarned(org)) return undefined;
  return normalizeWebsiteUrl(org.website) ?? undefined;
}

/** The anchor attributes for a user-written link (forum posts, replies, reviews): always nofollow ugc. */
export const UGC_REL = "nofollow ugc noopener noreferrer";
