import { describe, expect, it } from "vitest";
import { authEmailLabel, type AccountEmailKind } from "@/lib/auth/account-email-label";
import { LOCALES } from "@/i18n/config";
import auth from "@/i18n/messages/auth";

/**
 * The sign-up confirmation email went out as "PMRFP · [object Object]":
 * auth.meta.signUp is the sign-up page's metadata object, not a string.
 */
describe("account email subject and link text", () => {
  const KINDS: AccountEmailKind[] = ["signup", "signin", "reset"];

  for (const lang of LOCALES) {
    for (const kind of KINDS) {
      it(`${kind} in ${lang} is a plain, non-empty string`, () => {
        const label = authEmailLabel(kind, lang);
        expect(typeof label).toBe("string");
        expect(label.trim().length).toBeGreaterThan(0);
        expect(label).not.toContain("[object");
      });
    }
  }

  it("sign-up uses its own email wording; sign-in and reset keep theirs", () => {
    expect(authEmailLabel("signup", "en")).toBe("Confirm your email to finish signing up");
    expect(authEmailLabel("signup", "fr")).toBe("Confirmez votre courriel pour terminer votre inscription");
    expect(authEmailLabel("signup", "es")).toBe("Confirma tu correo para terminar tu registro");
    for (const lang of LOCALES) {
      expect(authEmailLabel("signin", lang)).toBe(auth[lang].meta.signIn);
      expect(authEmailLabel("reset", lang)).toBe(auth[lang].meta.resetPassword);
    }
  });
});
