/**
 * The platform redesign (Claude Design canvas "PMRFP Platform Redesign",
 * Dec 1, 2026) is built under /platform and stays dark for the public until
 * the switch is on. Off: every /platform route is a 404 for visitors and
 * members; signed-in admins can still open it, so the owner can review the
 * pages on the live site with real data. On: the routes render for everyone,
 * always noindex. A page goes live only when it is moved out of /platform
 * onto its real URL.
 */
export function platformPreviewEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.PMRFP_PLATFORM_PREVIEW === "enabled";
}

export type PlatformAccess = "open" | "admin" | "hidden";

/**
 * Who may see /platform. "open": the switch is on. "admin": the switch is off
 * and the viewer is a signed-in admin (they get a banner saying so).
 * "hidden": everyone else, who gets a 404.
 */
export function platformAccess(role: string | null | undefined, env: Record<string, string | undefined> = process.env): PlatformAccess {
  if (platformPreviewEnabled(env)) return "open";
  return role === "admin" || role === "super_admin" ? "admin" : "hidden";
}
