import { getDictionary } from "@/i18n/dictionaries";
import type { Locale } from "@/i18n/config";
import { fmt } from "@/i18n/format";
import { SIGNUP_LINK_MINUTES } from "@/lib/auth/signup-link-expiry";

/** The three account emails (their wording and look: lib/auth/account-email). */
export type AccountEmailKind = "signup" | "reset" | "signin";

/**
 * The line under the button in the sign-up email: how long it works, and that an
 * expired one can still be opened to ask for a new one. Null for the other emails.
 */
export function authEmailNote(kind: AccountEmailKind, lang: Locale): string | null {
  if (kind !== "signup") return null;
  return fmt(getDictionary(lang).auth.meta.signUpEmailNote, { minutes: SIGNUP_LINK_MINUTES });
}
