/**
 * A mistyped email domain at sign-up ("gnail.com") means the sign-up link goes
 * nowhere: the person waits for an email that never comes. This names the
 * address they most likely meant, so the form can ask before sending. Only a
 * short list of well-known misspellings of the big mail providers, plus
 * endings that do not exist (".con"): never a guess about a real company
 * domain. Pure and client-safe.
 */

const DOMAIN_FIX: Readonly<Record<string, string>> = {
  "gnail.com": "gmail.com",
  "gmial.com": "gmail.com",
  "gmai.com": "gmail.com",
  "gmal.com": "gmail.com",
  "gamil.com": "gmail.com",
  "gmaill.com": "gmail.com",
  "gmail.co": "gmail.com",
  "gmail.cm": "gmail.com",
  "hotmial.com": "hotmail.com",
  "hotmai.com": "hotmail.com",
  "hotmal.com": "hotmail.com",
  "hotmil.com": "hotmail.com",
  "outlok.com": "outlook.com",
  "outloo.com": "outlook.com",
  "outlook.co": "outlook.com",
  "yaho.com": "yahoo.com",
  "yahooo.com": "yahoo.com",
  "yhoo.com": "yahoo.com",
  "iclod.com": "icloud.com",
  "icoud.com": "icloud.com",
};

/** Endings that are not real top-level domains, and what was meant. */
const ENDING_FIX: readonly (readonly [string, string])[] = [[".con", ".com"], [".cmo", ".com"], [".comm", ".com"]];

/** The address they most likely meant, or null when the address looks fine. */
export function suggestEmailFix(email: string): string | null {
  const at = email.lastIndexOf("@");
  if (at < 1) return null;
  const local = email.slice(0, at);
  const domain = email.slice(at + 1).toLowerCase();
  const known = Object.hasOwn(DOMAIN_FIX, domain) ? DOMAIN_FIX[domain] : null;
  if (known) return `${local}@${known}`;
  for (const [bad, good] of ENDING_FIX) {
    if (domain.endsWith(bad) && domain.length > bad.length) {
      const fixed = domain.slice(0, -bad.length) + good;
      return `${local}@${Object.hasOwn(DOMAIN_FIX, fixed) ? DOMAIN_FIX[fixed] : fixed}`;
    }
  }
  return null;
}
