/**
 * Advertiser destinations. Checked when a creative is saved and again when a
 * click is redirected. PMRFP never fetches the URL (no link previews, no
 * crawling), so there is no server-side request to abuse; the checks stop an
 * advertiser pointing visitors at a host they do not control, at internal
 * addresses, or through a redirector.
 *
 * Tracking parameters are added in ONE place (trackedUrl) so every surface
 * tags the same way: utm_source=pmrfp, utm_medium=display|email,
 * utm_campaign=<campaign id>, utm_content=<placement>.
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

/** Adds PMRFP tracking parameters, keeping the advertiser's own parameters and #fragment. */
export function trackedUrl(dest: string, t: { campaignId: string; placement: string; medium: "display" | "email" }): string {
  const u = new URL(dest);
  u.searchParams.set("utm_source", "pmrfp");
  u.searchParams.set("utm_medium", t.medium);
  u.searchParams.set("utm_campaign", t.campaignId);
  u.searchParams.set("utm_content", t.placement);
  return u.toString();
}
