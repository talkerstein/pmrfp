import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Someone who opens the emailed sign-up link and chooses a password is signed
 * in with it and sent straight to set-up. Before, they were dropped on the
 * sign-in page to type the address and password again (and pass a second bot
 * check), and most sign-ups stopped there. If signing in fails for any reason,
 * the old sign-in page is the fallback. Synthetic data only.
 */

const EMAIL = "pat.example@example.com";
const USER = "11111111-2222-4333-8444-555555555555";
const TOKEN = "a".repeat(64);
const PASSWORD = "longenough1";
const NEXT = "/rfps/roof-repair-toronto";

const h = vi.hoisted(() => ({
  finishSignup: vi.fn(),
  finishReset: vi.fn(),
  signIn: vi.fn(),
  attribution: vi.fn(),
  live: true,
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
  isVpsNativeAccountSignup: () => true,
  isVpsNativeAccountRecovery: () => true,
  isVpsLiveCustomerAuth: () => h.live,
}));
vi.mock("@/lib/d1/staging-rate-limit", () => ({ checkStagingRateLimit: async () => ({ status: 204 }), stagingClientIp: () => "192.0.2.1" }));
vi.mock("@/lib/d1/staging-turnstile-server", () => ({ verifyStagingTurnstile: async () => true }));
vi.mock("@/lib/d1/customer-staging-session", () => ({
  finishCustomerStagingSignup: h.finishSignup,
  finishCustomerStagingReset: h.finishReset,
  signInCustomerStaging: h.signIn,
}));
vi.mock("@/lib/attribution/record", () => ({
  FRESH_SIGNUP_MS: 60 * 60 * 1000,
  recordSignupAttribution: h.attribution,
  recordSignupAttributionForEmail: vi.fn(),
}));
vi.mock("@/lib/email/smtp", () => ({ sendHostingerMail: vi.fn() }));
vi.mock("@/lib/rate-limit", () => ({ checkRateLimitByIp: async () => false }));
vi.mock("@/lib/supabase/config", () => ({ isSupabaseConfigured: () => false, isServiceConfigured: () => false }));
vi.mock("@/lib/access/access", () => ({ getSession: vi.fn(async () => null), roleHome: () => "/dashboard" }));
vi.mock("@/lib/onboarding/progress", () => ({ recordOnboardingStep: vi.fn() }));
vi.mock("@/lib/analytics", () => ({
  EVENT: { SIGNUP_COMPLETED: "signup_completed", EMAIL_CONFIRMED: "email_confirmed" },
  trackEvent: async () => undefined,
}));
vi.mock("@/lib/email/send", () => ({ sendAdminNewSignup: vi.fn(), sendWelcomeEmail: vi.fn(), sendAdminListingRejected: vi.fn(), sendAdminLead: vi.fn() }));
vi.mock("@/lib/ghl/sync", () => ({ syncPmrfpUserToGhl: vi.fn() }));
vi.mock("@/lib/registration/notify", () => ({ queueLeadAlert: vi.fn() }));
vi.mock("@/lib/ghl/lead-sync", () => ({ queueGhlLeadSync: vi.fn(), queueGhlSignupSync: vi.fn() }));

import { resetPasswordAction } from "@/lib/auth/actions";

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

const confirm = { lang: "en", password: PASSWORD, confirm: PASSWORD, resetToken: TOKEN, flow: "signup" };
const created = { ok: true, created: true, userId: USER, role: "trade", email: EMAIL };
function session(over: { onboarding_completed?: boolean; created_at?: string } = {}) {
  return {
    userId: USER,
    profile: {
      id: USER, email: EMAIL, primary_role: "trade", onboarding_completed: false,
      created_at: new Date().toISOString(), ...over,
    },
    organization: null,
  };
}

beforeEach(() => {
  h.live = true;
  h.finishSignup.mockReset().mockResolvedValue(created);
  h.finishReset.mockReset().mockResolvedValue({ ok: true });
  h.signIn.mockReset().mockResolvedValue(session());
  h.attribution.mockReset();
});

describe("the emailed sign-up link, once a password is chosen", () => {
  it("signs the person in with that password and goes straight to set-up", async () => {
    expect(await redirectOf(resetPasswordAction({}, form(confirm)))).toBe("/onboarding");
    expect(h.signIn).toHaveBeenCalledTimes(1);
    expect(h.signIn).toHaveBeenCalledWith(EMAIL, PASSWORD);
  });

  it("keeps where they were going (a plan, a tender) for after set-up", async () => {
    expect(await redirectOf(resetPasswordAction({}, form({ ...confirm, next: NEXT }))))
      .toBe(`/onboarding?next=${encodeURIComponent(NEXT)}`);
  });

  it("keeps the language of the page", async () => {
    expect(await redirectOf(resetPasswordAction({}, form({ ...confirm, lang: "fr" })))).toBe("/fr/onboarding");
  });

  it("records where the new account came from, as the sign-in page did", async () => {
    await redirectOf(resetPasswordAction({}, form(confirm)));
    expect(h.attribution).toHaveBeenCalledTimes(1);
    expect(h.attribution).toHaveBeenCalledWith(expect.objectContaining({ userId: USER, role: "trade", method: "password", lang: "en" }));
  });

  it("an account that is already set up goes to where it was going, else its home page", async () => {
    h.signIn.mockResolvedValue(session({ onboarding_completed: true }));
    expect(await redirectOf(resetPasswordAction({}, form(confirm)))).toBe("/dashboard");
    expect(await redirectOf(resetPasswordAction({}, form({ ...confirm, next: NEXT })))).toBe(NEXT);
  });
});

describe("falls back to the sign-in page", () => {
  it("when signing in is turned down", async () => {
    h.signIn.mockResolvedValue(null);
    expect(await redirectOf(resetPasswordAction({}, form(confirm)))).toBe("/sign-in");
    expect(await redirectOf(resetPasswordAction({}, form({ ...confirm, next: NEXT }))))
      .toBe(`/sign-in?next=${encodeURIComponent(NEXT)}`);
  });

  it("when the sign-in service is down", async () => {
    h.signIn.mockRejectedValue(new Error("down"));
    expect(await redirectOf(resetPasswordAction({}, form(confirm)))).toBe("/sign-in");
  });

  it("when the account service does not say which address the link was for", async () => {
    h.finishSignup.mockResolvedValue({ ok: true, created: true, userId: USER, role: "trade" });
    expect(await redirectOf(resetPasswordAction({}, form(confirm)))).toBe("/sign-in");
    expect(h.signIn).not.toHaveBeenCalled();
  });

  it("when that address is not an address", async () => {
    h.finishSignup.mockResolvedValue({ ...created, email: { not: "a string" } });
    expect(await redirectOf(resetPasswordAction({}, form(confirm)))).toBe("/sign-in");
    expect(h.signIn).not.toHaveBeenCalled();
  });
});

it("a password reset never signs anyone in: it still ends on the sign-in page", async () => {
  h.finishReset.mockResolvedValue({ ok: true, email: EMAIL });
  const reset = { lang: "en", password: PASSWORD, confirm: PASSWORD, resetToken: TOKEN };
  expect(await redirectOf(resetPasswordAction({}, form(reset)))).toBe("/sign-in");
  expect(h.signIn).not.toHaveBeenCalled();
});
