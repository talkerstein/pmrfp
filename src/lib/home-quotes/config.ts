/**
 * Homeowner quote check switch (docs/home-quotes/README.md).
 *
 * PMRFP_HOME_QUOTES  the /quote-check page. Off on pmrfp.com until the owner
 *                    says so: the page answers 404 to visitors. Admins can
 *                    open it anyway, to try it on the real site. On in local
 *                    development.
 */

type Env = Record<string, string | undefined>;

function truthy(v: string | undefined): boolean {
  return /^(1|true|on|yes|enabled)$/i.test((v ?? "").trim());
}

export function homeQuotesEnabled(env: Env = process.env): boolean {
  return truthy(env.PMRFP_HOME_QUOTES) || env.NODE_ENV !== "production";
}

/** English only for now; the French and Spanish sites don't get the page. */
export function showHomeQuotes(p: { isAdmin: boolean; lang: string }, env: Env = process.env): boolean {
  if (p.lang !== "en") return false;
  return p.isAdmin || homeQuotesEnabled(env);
}
