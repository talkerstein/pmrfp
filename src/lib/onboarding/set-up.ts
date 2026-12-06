/**
 * Someone who already finished onboarding, or already belongs to a company, is
 * set up. On the live site the account service ignores a second onboarding, so
 * showing them the form again would throw their answers away: /onboarding sends
 * them to their company editor (or their home page) instead. Pure and client-safe.
 */

/** The listing editor that asks for what a listing is still missing. */
export const LISTING_EDITOR_PATH = "/dashboard/company/finish";

export interface SetUpSession {
  profile: { onboarding_completed: boolean | number | null };
  organization: unknown;
}

/**
 * Where /onboarding sends this account instead of the form, or null to show it.
 * - Never finished, no company: null, the first-time onboarding as before.
 * - Finished onboarding: their editor or home page, whatever `next` says (a page
 *   that sent them here to finish set-up would only send them back: no loop).
 * - In a company but set-up never finished (older accounts): their editor, unless
 *   another page sent them here to finish set-up first (`next`: a trial, a
 *   checkout). Then the form, which on the live site finishes set-up without
 *   making a second company, so that page stops sending them back.
 */
export function setUpDestination(session: SetUpSession, role: string, home: string, next: string | null): string | null {
  const inCompany = session.organization != null;
  if (!session.profile.onboarding_completed && (!inCompany || next)) return null;
  return setUpPath(role, inCompany, home);
}

/**
 * Where a set-up account goes instead of the onboarding form: a trade or
 * supplier with a company to its listing editor, anyone else to `home` (their
 * role's home page). Never back to /onboarding (the editor needs a company),
 * and never the first-time welcome.
 */
export function setUpPath(role: string, hasCompany: boolean, home: string): string {
  return (role === "trade" || role === "supplier") && hasCompany ? LISTING_EDITOR_PATH : home;
}
