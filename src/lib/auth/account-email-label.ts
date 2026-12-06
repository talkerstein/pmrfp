import { getDictionary } from "@/i18n/dictionaries";
import type { Locale } from "@/i18n/config";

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
