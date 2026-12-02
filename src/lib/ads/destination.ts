/**
 * Advertiser destinations. Checked when a creative is saved and again when a
 * click is redirected. PMRFP never fetches the URL (no link previews, no
 * crawling), so there is no server-side request to abuse; the checks stop an
 * advertiser pointing visitors at a host they do not control, at internal
 * addresses, or through a redirector.
 *
 * Tracking parameters are added in ONE place (trackedUrl) so every surface
 * tags the same way. Default ("pmrfp" mode): utm_source=pmrfp,
 * utm_medium=display|email, utm_campaign=<campaign id>, utm_content=<placement>.
 * Advertisers may add their own tags (affiliate or partner ids, sub-ids) and
 * may switch PMRFP's utm_ tags off ("own" mode). Tags only add query
 * parameters to a link on the advertiser's approved domain; a third-party
 * affiliate redirect link is still refused (no open redirect).
 *
 * Pure (no Node imports): the advertiser's composer uses the same checks to
 * show the final link while they type.
 */
export type DestinationProblem =
  | "invalid"
  | "not_https"
  | "credentials"
  | "port"
  | "ip_literal"
  | "internal_host"
  | "not_approved_domain"
  | "too_long"
  | "redirector";

const INTERNAL = /(^|\.)(localhost|local|internal|intranet|lan|home|corp|test|example|invalid|onion)$/i;
const REDIRECT_PARAMS = /^(url|redirect|redirect_uri|redirect_url|next|dest|destination|continue|return|returnto|return_to|goto|target|out|link)$/i;

export const DESTINATION_TEXT: Record<DestinationProblem, string> = {
  invalid: "The link is not a valid web address.",
  not_https: "The link must start with https://.",
  credentials: "The link must not contain a user name or password.",
  port: "The link must not use a custom port.",
  ip_literal: "Use your website's name, not an IP address.",
  internal_host: "The link must be a public website.",
  not_approved_domain: "The link must be on your approved website domain.",
  too_long: "The link is too long (500 characters at most).",
  redirector: "The link must go straight to your page, not through a redirect parameter.",
};

export function normalizeDomain(d: string | null | undefined): string | null {
  const s = (d ?? "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "").replace(/^www\./, "");
  return /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(s) ? s : null;
}

export function checkDestination(raw: string, approvedDomain: string | null): DestinationProblem[] {
  const out: DestinationProblem[] = [];
  if (typeof raw !== "string" || raw.length > 500) return ["too_long"];
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return ["invalid"];
  }
  if (u.protocol !== "https:") out.push("not_https");
  if (u.username || u.password) out.push("credentials");
  if (u.port && u.port !== "443") out.push("port");
  const host = u.hostname.toLowerCase().replace(/\.$/, "");
  if (/^\d+(\.\d+){3}$/.test(host) || host.startsWith("[") || host.includes(":") || /^0x/i.test(host) || /^\d+$/.test(host)) out.push("ip_literal");
  else if (!host.includes(".") || INTERNAL.test(host)) out.push("internal_host");
  const approved = normalizeDomain(approvedDomain);
  if (!approved || !(host === approved || host === `www.${approved}` || host.endsWith(`.${approved}`))) out.push("not_approved_domain");
  for (const [k, v] of u.searchParams) if (REDIRECT_PARAMS.test(k) && /^(https?:)?\/\//i.test(v)) out.push("redirector");
  return [...new Set(out)];
}

export type TrackingMode = "pmrfp" | "own";
export type LinkTag = [key: string, value: string];

/** Values an advertiser can put inside {braces} in a tag value. Public facts only. */
export const TAG_MACROS = {
  placement: "where the ad was shown, e.g. opportunity_detail_supplier",
  region: "province or state code, e.g. ON",
  trade: "the trade, e.g. electrical",
  campaign: "your PMRFP campaign id",
  lang: "page language: en, fr or es",
  click_id: "a random id for this ad view, to match your sales to PMRFP's report",
} as const;
export type TagMacro = keyof typeof TAG_MACROS;
const MACRO_MAX: Record<TagMacro, number> = { placement: 40, region: 3, trade: 60, campaign: 64, lang: 2, click_id: 64 };

export const MAX_LINK_TAGS = 10;
const MAX_FINAL_URL = 2000;

export type LinkTagProblem =
  | "too_many"
  | "bad_key"
  | "duplicate_key"
  | "reserved_key"
  | "redirect_key"
  | "in_link"
  | "bad_value"
  | "url_value"
  | "unknown_macro"
  | "too_long";

export const LINK_TAG_TEXT: Record<LinkTagProblem, string> = {
  too_many: `Use at most ${MAX_LINK_TAGS} tags.`,
  bad_key: "Tag names use letters, numbers, dot, dash or underscore (up to 40).",
  duplicate_key: "Each tag name can be used once.",
  reserved_key: "PMRFP sets the utm_ tags. Choose “Only my own tags” to set them yourself.",
  redirect_key: "That tag name is used for redirects and is not allowed.",
  in_link: "That tag is already in the link. Remove it from one place.",
  bad_value: "Tag values are up to 100 characters with no spaces at the ends and no & # ? < > or quotes.",
  url_value: "A tag value cannot be a web address. Ads link straight to your own site.",
  unknown_macro: `Only these can go in {braces}: ${Object.keys(TAG_MACROS).join(", ")}.`,
  too_long: "With these tags the link would be too long.",
};

const KEY = /^[A-Za-z0-9_.-]{1,40}$/;
const BAD_VALUE_CHARS = /[\u0000-\u001f\u007f&#?<>"'`\\]/;

/** Problems per tag (index) or for the whole set (index null). */
export function checkLinkTags(tags: LinkTag[], destination: string, mode: TrackingMode): { index: number | null; problem: LinkTagProblem }[] {
  const out: { index: number | null; problem: LinkTagProblem }[] = [];
  if (tags.length > MAX_LINK_TAGS) out.push({ index: null, problem: "too_many" });
  let inLink = new Set<string>();
  try {
    inLink = new Set([...new URL(destination).searchParams.keys()].map((k) => k.toLowerCase()));
  } catch {
    /* the destination check reports a bad link */
  }
  const seen = new Set<string>();
  tags.forEach(([key, value], i) => {
    const k = key.toLowerCase();
    if (!KEY.test(key)) out.push({ index: i, problem: "bad_key" });
    else if (seen.has(k)) out.push({ index: i, problem: "duplicate_key" });
    else if (REDIRECT_PARAMS.test(key)) out.push({ index: i, problem: "redirect_key" });
    else if (mode === "pmrfp" && k.startsWith("utm_")) out.push({ index: i, problem: "reserved_key" });
    else if (inLink.has(k)) out.push({ index: i, problem: "in_link" });
    seen.add(k);
    if (value.length > 100 || value !== value.trim() || BAD_VALUE_CHARS.test(value)) out.push({ index: i, problem: "bad_value" });
    else if (/(^|[^a-z])(https?:|\/\/|www\.)/i.test(value)) out.push({ index: i, problem: "url_value" });
    else {
      const stripped = value.replace(/\{([a-z_]+)\}/g, (m, name: string) => (name in TAG_MACROS ? "" : "\u0000"));
      if (stripped.includes("\u0000")) out.push({ index: i, problem: "unknown_macro" });
      else if (/[{}]/.test(stripped)) out.push({ index: i, problem: "bad_value" });
    }
  });
  if (!out.length) {
    try {
      const worst = Object.fromEntries(Object.entries(MACRO_MAX).map(([k, n]) => [k, "x".repeat(n)])) as Record<TagMacro, string>;
      if (trackedUrl(destination, { campaignId: worst.campaign, placement: worst.placement, medium: "display", mode, tags, macros: worst }).length > MAX_FINAL_URL) out.push({ index: null, problem: "too_long" });
    } catch {
      /* bad destination: reported elsewhere */
    }
  }
  return out;
}

/** Reads tags from a form: JSON [[k, v], ...]; drops empty rows; never throws. */
export function parseLinkTags(raw: unknown): LinkTag[] {
  let v: unknown = raw;
  if (typeof raw === "string") {
    try {
      v = JSON.parse(raw || "[]");
    } catch {
      return [];
    }
  }
  if (!Array.isArray(v)) return [];
  return v
    .filter((t): t is [unknown, unknown] => Array.isArray(t) && t.length === 2)
    .map(([k, val]) => [String(k ?? "").trim(), String(val ?? "")] as LinkTag)
    .filter(([k, val]) => k || val)
    .slice(0, MAX_LINK_TAGS + 1);
}

export function expandMacros(value: string, macros: Partial<Record<TagMacro, string>>): string {
  return value.replace(/\{([a-z_]+)\}/g, (m, name: string) => (name in TAG_MACROS ? (macros[name as TagMacro] ?? "") : m));
}

/**
 * The link a visitor lands on: the advertiser's own parameters and #fragment
 * kept, PMRFP's utm_ tags added unless the advertiser chose their own, then the
 * advertiser's tags with {macros} filled in.
 */
export function trackedUrl(
  dest: string,
  t: { campaignId: string; placement: string; medium: "display" | "email"; mode?: TrackingMode; tags?: LinkTag[]; macros?: Partial<Record<TagMacro, string>> },
): string {
  const u = new URL(dest);
  if ((t.mode ?? "pmrfp") === "pmrfp") {
    u.searchParams.set("utm_source", "pmrfp");
    u.searchParams.set("utm_medium", t.medium);
    u.searchParams.set("utm_campaign", t.campaignId);
    u.searchParams.set("utm_content", t.placement);
  }
  const macros = { campaign: t.campaignId, placement: t.placement, ...t.macros };
  for (const [k, v] of t.tags ?? []) if (k) u.searchParams.set(k, expandMacros(v, macros));
  return u.toString();
}

/** "example.com" from a link, for the small grey line under an ad. */
export function displayHost(dest: string): string | null {
  try {
    return new URL(dest).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}
