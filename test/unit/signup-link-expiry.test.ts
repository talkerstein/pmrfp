import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Sign-up links work for 15 minutes (lib/auth/signup-link-expiry), and only
 * the newest one. The email says so; a dead link says it is dead (not "check
 * your details") and offers a new one in one tap, which goes only to the
 * address the sign-up was made with and is never shown on the page. The link
 * itself is not made longer. Synthetic data only.
 */

const EMAIL = "pat.example@example.com";
const TOKEN = "a".repeat(64);
const NEW_TOKEN = "b".repeat(64);
const NEXT = "/rfps/roof-repair-toronto";

const h = vi.hoisted(() => ({
  events: [] as string[],
  native: true,
  signupRequest: vi.fn(),
  finishSignup: vi.fn(),
  finishReset: vi.fn(),
  relink: vi.fn(),
  mail: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ redirect: (url: string) => { throw new Error(`REDIRECT:${url}`); } }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": "192.0.2.1" }),
  cookies: async () => ({ get: () => undefined, getAll: () => [], set: vi.fn(), delete: vi.fn() }),
}));
vi.mock("next/server", () => ({ after: (fn: () => unknown) => void fn() }));
vi.mock("@/lib/d1/staging-config", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/d1/staging-config")>()),
  isVpsNativeAccountSignup: () => h.native,
  isVpsNativeAccountRecovery: () => h.native,
}));
vi.mock("@/lib/d1/staging-rate-limit", () => ({ checkStagingRateLimit: async () => ({ status: 204 }), stagingClientIp: () => "192.0.2.1" }));
vi.mock("@/lib/d1/staging-turnstile-server", () => ({ verifyStagingTurnstile: async () => true }));
vi.mock("@/lib/d1/customer-staging-session", () => ({
  requestCustomerStagingSignup: h.signupRequest,
  finishCustomerStagingSignup: h.finishSignup,
  finishCustomerStagingReset: h.finishReset,
  relinkCustomerStagingSignup: h.relink,
}));
vi.mock("@/lib/email/smtp", () => ({ sendHostingerMail: h.mail }));
vi.mock("@/lib/rate-limit", () => ({ checkRateLimitByIp: async () => false }));
vi.mock("@/lib/supabase/config", () => ({ isSupabaseConfigured: () => false, isServiceConfigured: () => false }));
vi.mock("@/lib/access/access", () => ({ getSession: vi.fn(async () => null), roleHome: () => "/dashboard" }));
vi.mock("@/lib/onboarding/progress", () => ({ recordOnboardingStep: vi.fn() }));
vi.mock("@/lib/analytics", () => ({
  EVENT: {
    SIGNUP_STARTED: "signup_started", SIGNUP_COMPLETED: "signup_completed", EMAIL_CONFIRMED: "email_confirmed",
    ONBOARDING_STEP: "onboarding_step", ONBOARDING_COMPLETED: "onboarding_completed",
  },
  trackEvent: async (name: string) => void h.events.push(name),
}));
vi.mock("@/lib/email/send", () => ({ sendAdminNewSignup: vi.fn(), sendWelcomeEmail: vi.fn(), sendAdminListingRejected: vi.fn(), sendAdminLead: vi.fn() }));
vi.mock("@/lib/ghl/sync", () => ({ syncPmrfpUserToGhl: vi.fn() }));
vi.mock("@/lib/registration/notify", () => ({ queueLeadAlert: vi.fn() }));
vi.mock("@/lib/ghl/lead-sync", () => ({ queueGhlLeadSync: vi.fn(), queueGhlSignupSync: vi.fn() }));

import { relinkSignupAction, resetPasswordAction, signUpAction } from "@/lib/auth/actions";
import { authEmailNote } from "@/lib/auth/account-email-label";
import { SIGNUP_LINK_MINUTES } from "@/lib/auth/signup-link-expiry";
import { getDictionary } from "@/i18n/dictionaries";

function form(fields: Record<string, string>): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.append(k, v);
  return f;
}

async function redirectOf(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (e) {
    const m = /^REDIRECT:(.*)$/.exec((e as Error).message);
    if (m) return m[1];
    throw e;
  }
  throw new Error("no redirect");
}

const LANGS = [["en", "15 minutes"], ["fr", "15 minutes"], ["es", "15 minutos"]] as const;
const words = (lang: "en" | "fr" | "es") => getDictionary(lang).auth.actions;
/** The one email sent: where it went and the link in it. */
function sent() {
  expect(h.mail).toHaveBeenCalledTimes(1);
  const { to, html } = h.mail.mock.calls[0][0] as { to: string; html: string };
  const link = new URL(/href="([^"]+)"/.exec(html)![1].replace(/&amp;/g, "&"));
  return { to, html, link };
}

beforeEach(() => {
  process.env.NEXT_PUBLIC_SITE_URL = "https://pmrfp.com";
  h.events = [];
  h.native = true;
  h.signupRequest.mockReset().mockResolvedValue(TOKEN);
  h.finishSignup.mockReset();
  h.finishReset.mockReset();
  h.relink.mockReset();
  h.mail.mockReset().mockResolvedValue(undefined);
});

it("is one number, used for the link, its email and the check-email cookie", () => {
  expect(SIGNUP_LINK_MINUTES).toBe(15);
});

describe("a mistyped mail provider at sign-up (lib/auth/email-typo)", () => {
  it.each([
    ["en", "Did you mean pat.example@gmail.com?"],
    ["fr", "Vouliez-vous dire pat.example@gmail.com?"],
    ["es", "¿Quiso decir pat.example@gmail.com?"],
  ] as const)("asks before sending a link nowhere, in %s", async (lang, question) => {
    const state = await signUpAction({}, form({
      lang, role: "trade", email: "pat.example@gnail.com", method: "link", "cf-turnstile-response": "ok",
    }));
    expect(state.error).toContain(question);
    // The form uses this to go back to the email field.
    expect(state.field).toBe("email");
    expect(h.signupRequest).not.toHaveBeenCalled();
    expect(h.mail).not.toHaveBeenCalled();
  });
});

describe("the sign-up email says how long its link works", () => {
  it.each(LANGS)("in %s", async (lang, minutes) => {
    await redirectOf(signUpAction({}, form({
      lang, role: "trade", email: EMAIL, fullName: "Pat Example", method: "link", "cf-turnstile-response": "ok", next: NEXT,
    })));
    const { to, html, link } = sent();
    expect(to).toBe(EMAIL);
    expect(link.hash).toBe("#" + TOKEN);
    expect(link.searchParams.get("flow")).toBe("signup");
    expect(html).toContain(minutes);
    expect(html).not.toContain("{minutes}");
  });

  it("only the sign-up email: reset and sign-in links keep their own wording", () => {
    for (const lang of ["en", "fr", "es"] as const) {
      expect(authEmailNote("signup", lang)).toContain("15");
      expect(authEmailNote("reset", lang)).toBeNull();
      expect(authEmailNote("signin", lang)).toBeNull();
    }
  });
});

describe("opening a sign-up link that no longer works", () => {
  const confirm = { password: "longenough1", confirm: "longenough1", resetToken: TOKEN, flow: "signup", next: NEXT };

  it.each(LANGS)("says the link is dead and how long links work, in %s, and offers a new one", async (lang, minutes) => {
    h.finishSignup.mockResolvedValueOnce(null);
    const result = await resetPasswordAction({}, form({ ...confirm, lang }));
    expect(result).toEqual({ error: expect.stringContaining(minutes), linkExpired: true });
    expect(result.error).not.toContain("{minutes}");
    expect(result.error).not.toBe(words(lang).checkDetails);
    expect(h.events).toEqual([]);
  });

  it("keeps \"check your details\" when the service is down, not dead", async () => {
    h.finishSignup.mockResolvedValueOnce(false);
    expect(await resetPasswordAction({}, form({ ...confirm, lang: "en" }))).toEqual({ error: words("en").checkDetails });
    h.finishSignup.mockRejectedValueOnce(new Error("down"));
    expect(await resetPasswordAction({}, form({ ...confirm, lang: "en" }))).toEqual({ error: words("en").checkDetails });
  });

  it("leaves password reset links as they were (no new-link button there)", async () => {
    h.finishReset.mockResolvedValueOnce(null);
    const reset: Record<string, string> = { ...confirm, lang: "en" };
    delete reset.flow;
    expect(await resetPasswordAction({}, form(reset))).toEqual({ error: words("en").checkDetails });
  });

  it("answers a password the service can't store before spending the link", async () => {
    const long = "é".repeat(37); // 37 characters, 74 bytes: over the service's 72
    const result = await resetPasswordAction({}, form({ ...confirm, password: long, confirm: long, lang: "en" }));
    expect(result).toEqual({ error: words("en").passwordTooLong });
    expect(h.finishSignup).not.toHaveBeenCalled();
  });
});

describe("Send me a new link", () => {
  const tap = (fields: Record<string, string> = {}) =>
    relinkSignupAction({}, form({ lang: "en", resetToken: TOKEN, next: NEXT, ...fields }));

  it("emails a new link to the sign-up's own address and never shows the address", async () => {
    h.relink.mockResolvedValueOnce({ token: NEW_TOKEN, email: EMAIL });
    const result = await tap();
    expect(h.relink).toHaveBeenCalledWith(TOKEN);
    expect(result).toEqual({ success: expect.stringContaining("15 minutes") });
    expect(JSON.stringify(result)).not.toContain("@");
    const { to, html, link } = sent();
    expect(to).toBe(EMAIL);
    expect(link.origin + link.pathname).toBe("https://pmrfp.com/reset-password");
    expect(link.hash).toBe("#" + NEW_TOKEN);
    expect(Object.fromEntries(link.searchParams)).toEqual({ flow: "signup", next: NEXT });
    expect(html).toContain("15 minutes");
  });

  it.each(LANGS)("answers in %s, with the email in the same language", async (lang, minutes) => {
    h.relink.mockResolvedValueOnce({ token: NEW_TOKEN, email: EMAIL });
    expect(await tap({ lang })).toEqual({ success: expect.stringContaining(minutes) });
    const { html, link } = sent();
    expect(link.pathname).toBe(lang === "en" ? "/reset-password" : `/${lang}/reset-password`);
    expect(html).toContain(minutes);
  });

  it("keeps a return path only if it stays on the site", async () => {
    h.relink.mockResolvedValueOnce({ token: NEW_TOKEN, email: EMAIL });
    await tap({ next: "https://elsewhere.example/steal" });
    expect(sent().link.searchParams.get("next")).toBeNull();
  });

  it("says why when the link can't be renewed (used, or a newer one replaced it), and sends nothing", async () => {
    h.relink.mockResolvedValueOnce(null);
    expect(await tap()).toEqual({ error: words("en").newLinkFailed });
    expect(h.mail).not.toHaveBeenCalled();
  });

  it("asks nothing of the service for a link that isn't one", async () => {
    expect(await tap({ resetToken: "not-a-link" })).toEqual({ error: words("en").checkDetails });
    expect(await tap({ resetToken: "" })).toEqual({ error: words("en").checkDetails });
    expect(h.relink).not.toHaveBeenCalled();
  });

  it("fails safe when the service or the mail is down", async () => {
    h.relink.mockRejectedValueOnce(new Error("down"));
    expect(await tap()).toEqual({ error: words("en").signUpFailed });
    h.relink.mockResolvedValueOnce({ token: NEW_TOKEN, email: EMAIL });
    h.mail.mockRejectedValueOnce(new Error("smtp down"));
    expect(await tap()).toEqual({ error: words("en").signUpFailed });
  });

  it("only exists on the live account service", async () => {
    h.native = false;
    expect(await tap()).toEqual({ error: words("en").signUpFailed });
    expect(h.relink).not.toHaveBeenCalled();
  });
});
