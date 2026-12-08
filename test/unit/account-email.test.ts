import { describe, expect, it } from "vitest";
import { accountEmail } from "@/lib/auth/account-email";
import type { AccountEmailKind } from "@/lib/auth/account-email-label";
import { LOCALES, LOCALE_TAG, type Locale } from "@/i18n/config";

const KINDS: AccountEmailKind[] = ["signup", "signin", "reset"];
const LINK = "https://pmrfp.com/en/reset-password?flow=signup&next=%2Fdashboard#0123456789abcdef";
const EMAIL = "pat+test@example.com";

/** The first link in the HTML, read the way test/unit/signup-link-expiry reads it. */
const firstHref = (html: string) => /href="([^"]+)"/.exec(html)![1].replace(/&amp;/g, "&");

describe("account emails: sign-up, sign-in, reset", () => {
  for (const lang of LOCALES) {
    for (const kind of KINDS) {
      it(`${kind} in ${lang}: logo, the account link first, a plain-text part`, () => {
        const m = accountEmail(kind, { url: LINK, lang, email: EMAIL });
        // A plain subject: the sign-up email once went out as "PMRFP · [object Object]".
        expect(typeof m.subject).toBe("string");
        expect(m.subject).toContain("PMRFP");
        for (const part of [m.subject, m.html, m.text]) expect(part).not.toMatch(/\[object|undefined|\{minutes\}|\{email\}/);
        expect(m.html).toContain('src="https://pmrfp.com/brand/email-logo.png"');
        expect(m.html).toContain(`<html lang="${LOCALE_TAG[lang]}">`);
        expect(firstHref(m.html)).toBe(LINK);
        expect(m.html).toContain("flow=signup&amp;next=");
        expect(m.text).toContain(LINK);
      });
    }
  }

  it("each language has its own wording", () => {
    for (const kind of KINDS) {
      const subjects = LOCALES.map((lang) => accountEmail(kind, { url: LINK, lang, email: EMAIL }).subject);
      expect(new Set(subjects).size).toBe(LOCALES.length);
    }
  });

  it("only the sign-up email says how long its link works", () => {
    expect(accountEmail("signup", { url: LINK, lang: "en", email: EMAIL }).html).toContain("15 minutes");
    expect(accountEmail("signup", { url: LINK, lang: "es", email: EMAIL }).text).toContain("15 minutos");
    for (const kind of ["signin", "reset"] as const) {
      expect(accountEmail(kind, { url: LINK, lang: "en", email: EMAIL }).html).not.toContain("15 minutes");
    }
  });

  it("the sign-in email says to open it in the browser that asked for it", () => {
    expect(accountEmail("signin", { url: LINK, lang: "en", email: EMAIL }).html).toContain("same browser");
    expect(accountEmail("signin", { url: LINK, lang: "fr", email: EMAIL }).html).toContain("même navigateur");
    expect(accountEmail("signin", { url: LINK, lang: "es", email: EMAIL }).html).toContain("mismo navegador");
  });

  it("the reset email names the account, escaped in the HTML", () => {
    const odd = `x"<b>@example.com`;
    const m = accountEmail("reset", { url: LINK, lang: "en", email: odd });
    expect(m.html).toContain("x&quot;&lt;b&gt;@example.com");
    expect(m.html).not.toContain("<b>@");
    expect(m.text).toContain(odd);
  });

  it("an unknown language gets the English email", () => {
    const m = accountEmail("signup", { url: LINK, lang: "de" as Locale, email: EMAIL });
    expect(m.subject).toBe("Confirm your PMRFP account");
    expect(m.html).toContain('<html lang="en-CA">');
  });
});
