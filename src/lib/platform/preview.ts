/**
 * The platform redesign (Claude Design canvas "PMRFP Platform Redesign",
 * Dec 1, 2026) is built under /platform and stays dark until this switch is
 * on. Off: every /platform route is a 404 and the live site is untouched.
 * On: the routes render, always noindex. A page goes live only when it is
 * moved out of /platform onto its real URL.
 */
export function platformPreviewEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.PMRFP_PLATFORM_PREVIEW === "enabled";
}
