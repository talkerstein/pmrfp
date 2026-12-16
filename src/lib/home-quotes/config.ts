/**
 * Homeowner quote check switch (docs/home-quotes/README.md).
 *
 * PMRFP_HOME_QUOTES  the /quote-check page. On unless this is set to an off
 *                    value (0, false, off, no, disabled): the owner switched
 *                    it on Dec 15, 2026, in code, so no server change was
 *                    needed. Setting it to "off" on the server and restarting
 *                    turns the page back into a 404 for visitors; admins can
 *                    still open it.
 */

type Env = Record<string, string | undefined>;

function switchedOff(v: string | undefined): boolean {
  return /^(0|false|off|no|disabled)$/i.test((v ?? "").trim());
}

export function homeQuotesEnabled(env: Env = process.env): boolean {
  return !switchedOff(env.PMRFP_HOME_QUOTES);
}

/** English only for now; the French and Spanish sites don't get the page. */
export function showHomeQuotes(p: { isAdmin: boolean; lang: string }, env: Env = process.env): boolean {
  if (p.lang !== "en") return false;
  return p.isAdmin || homeQuotesEnabled(env);
}
