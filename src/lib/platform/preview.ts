/**
 * The platform redesign (Claude Design canvas "PMRFP Platform Redesign",
 * Dec 1, 2026) is built under /platform. It is a preview anyone can open by
 * its link: never indexed by search engines and not linked from the live
 * menus, so the existing site is unchanged. Setting
 * PMRFP_PLATFORM_PREVIEW=disabled is the off switch: every /platform route
 * then becomes a 404, except for signed-in admins. A page goes live only when
 * it is moved out of /platform onto its real URL.
 */
export function platformPreviewEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.PMRFP_PLATFORM_PREVIEW !== "disabled";
}

export type PlatformAccess = "open" | "admin" | "hidden";

/**
 * Who may see /platform. "open": the preview is on (the default). "admin": it
 * has been switched off and the viewer is a signed-in admin (they get a banner).
 * "hidden": everyone else, who gets a 404.
 */
export function platformAccess(role: string | null | undefined, env: Record<string, string | undefined> = process.env): PlatformAccess {
  if (platformPreviewEnabled(env)) return "open";
  return role === "admin" || role === "super_admin" ? "admin" : "hidden";
}
