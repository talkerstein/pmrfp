import { getDictionary } from "@/i18n/dictionaries";
import type { Locale } from "@/i18n/config";
import { fmt } from "@/i18n/format";
import { SIGNUP_LINK_MINUTES } from "@/lib/auth/signup-link-expiry";

export type AccountEmailKind = "signup" | "reset" | "signin";

/**
 * Subject line and link text of the sign-in, sign-up and password-reset
 * emails. Always a plain string: auth.meta.signUp is the sign-up page's
 * metadata object, and once went out as "PMRFP · [object Object]".
 */
export function authEmailLabel(kind: AccountEmailKind, lang: Locale): string {
  const meta = getDictionary(lang).auth.meta;
  if (kind === "signin") return meta.signIn;
  if (kind === "signup") return meta.signUpEmail;
  return meta.resetPassword;
}

/**
 * The line under the link in the sign-up email: how long it works, and that an
 * expired one can still be opened to ask for a new one. Null for the other emails.
 */
export function authEmailNote(kind: AccountEmailKind, lang: Locale): string | null {
  if (kind !== "signup") return null;
  return fmt(getDictionary(lang).auth.meta.signUpEmailNote, { minutes: SIGNUP_LINK_MINUTES });
}
