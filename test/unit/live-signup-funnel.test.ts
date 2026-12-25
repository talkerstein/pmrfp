import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The live sign-up funnel (native D1 accounts), through the real server
 * actions with their surroundings mocked: each funnel event is recorded once,
 * in the branch that really did the step, with no email address or name in
 * it (a Google sign-up counts once its role is saved); the check-your-email
 * page gets the address in a short-lived cookie, never in its URL; a second
 * onboarding goes to the company editor without a welcome. Synthetic data only.
 */

const EMAIL = "pat.example@example.com";
const NAME = "Pat Example";
const USER = "6f1c2b9e-1d2a-4c3b-8e4f-5a6b7c8d9e01";
const TOKEN = "a".repeat(64);
const NEXT = "/rfps/roof-repair-toronto";

const h = vi.hoisted(() => ({
  events: [] as { name: string; props: Record<string, unknown>; ctx: Record<string, unknown> }[],
  cookieSets: [] as { name: string; value: string; options: Record<string, unknown> }[],
  turnstile: true,
  signupRequest: vi.fn(),
  finishSignup: vi.fn(),
  finishReset: vi.fn(),
  chooseRole: vi.fn(),
  worker: vi.fn(),
  mail: vi.fn(),
  leadAlert: vi.fn(),
  loginLink: vi.fn(),
  bindLogin: vi.fn(),
  session: null as unknown,
}));

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ redirect: (url: string) => { throw new Error(`REDIRECT:${url}`); } }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": "192.0.2.1" }),
  cookies: async () => ({
    get: () => undefined,
    getAll: () => [],
    set: (name: string, value: string, options: Record<string, unknown>) => void h.cookieSets.push({ name, value, options }),
    delete: vi.fn(),
  }),
}));
// after(): run the callback at once (Next runs it after the response, even on redirect).
vi.mock("next/server", () => ({ after: (fn: () => unknown) => void fn() }));
vi.mock("@/lib/d1/staging-config", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/d1/staging-config")>()),
  isVpsNativeAccountSignup: () => true,
  isVpsNativeAccountRecovery: () => true,
}));
vi.mock("@/lib/d1/staging-rate-limit", () => ({ checkStagingRateLimit: async () => ({ status: 204 }), stagingClientIp: () => "192.0.2.1" }));
vi.mock("@/lib/d1/staging-turnstile-server", () => ({ verifyStagingTurnstile: async () => h.turnstile }));
vi.mock("@/lib/d1/customer-staging-session", () => ({
  requestCustomerStagingSignup: h.signupRequest,
  requestVpsCustomerLoginLink: h.loginLink,
  bindVpsCustomerLoginLink: h.bindLogin,
  finishCustomerStagingSignup: h.finishSignup,
  finishCustomerStagingReset: h.finishReset,
  chooseCustomerStagingRole: h.chooseRole,
  completeCustomerStagingOnboarding: h.worker,
}));
vi.mock("@/lib/email/smtp", () => ({ sendHostingerMail: h.mail }));
vi.mock("@/lib/rate-limit", () => ({ checkRateLimitByIp: async () => false }));
vi.mock("@/lib/supabase/config", () => ({ isSupabaseConfigured: () => false, isServiceConfigured: () => false }));
vi.mock("@/lib/access/access", () => ({
  getSession: vi.fn(async () => h.session),
  roleHome: (role: string) => role === "property_manager" ? "/pm-dashboard" : role === "trade" || role === "supplier" ? "/dashboard" : "/directory",
}));
vi.mock("@/lib/onboarding/progress", () => ({ recordOnboardingStep: vi.fn() }));
vi.mock("@/lib/analytics", () => ({
  EVENT: {
    SIGNUP_STARTED: "signup_started",
    SIGNUP_COMPLETED: "signup_completed",
    EMAIL_CONFIRMED: "email_confirmed",
    ONBOARDING_STEP: "onboarding_step",
    ONBOARDING_COMPLETED: "onboarding_completed",
  },
  trackEvent: async (name: string, props: Record<string, unknown> = {}, ctx: Record<string, unknown> = {}) => void h.events.push({ name, props, ctx }),
}));
vi.mock("@/lib/email/send", () => ({ sendAdminNewSignup: vi.fn(), sendWelcomeEmail: vi.fn(), sendAdminListingRejected: vi.fn(), sendAdminLead: vi.fn() }));
vi.mock("@/lib/ghl/sync", () => ({ syncPmrfpUserToGhl: vi.fn() }));
vi.mock("@/lib/registration/notify", () => ({ queueLeadAlert: h.leadAlert }));
vi.mock("@/lib/ghl/lead-sync", () => ({ queueGhlLeadSync: vi.fn(), queueGhlSignupSync: vi.fn() }));

import { chooseRoleAction, completeOnboardingAction, resetPasswordAction, signUpAction } from "@/lib/auth/actions";
import { CHECK_EMAIL_COOKIE, CHECK_EMAIL_MAX_AGE } from "@/lib/auth/check-email";

function form(fields: Record<string, string | string[]>): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) for (const one of [v].flat()) f.append(k, one);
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

const ok = (body: object) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
const names = () => h.events.map((e) => e.name);
/** Nothing recorded names the person: no address, no name, no "@" at all. */
function expectNoPersonalData() {
  const recorded = JSON.stringify(h.events);
  expect(recorded).not.toContain("@");
  expect(recorded).not.toContain("pat.example");
  expect(recorded).not.toContain(NAME);
  for (const e of h.events) expect(Object.keys(e.props)).not.toEqual(expect.arrayContaining(["email"]));
}

beforeEach(() => {
  process.env.NEXT_PUBLIC_SITE_URL = "https://pmrfp.com";
  h.events = [];
  h.cookieSets = [];
  h.turnstile = true;
  h.signupRequest.mockReset().mockResolvedValue(TOKEN);
  h.finishSignup.mockReset();
  h.finishReset.mockReset();
  h.chooseRole.mockReset();
  h.worker.mockReset();
  h.mail.mockReset().mockResolvedValue(undefined);
  h.leadAlert.mockReset();
  h.loginLink.mockReset().mockResolvedValue("b".repeat(64));
  h.bindLogin.mockReset().mockResolvedValue("proof");
  h.session = null;
});

describe("signup_started on the live sign-up form", () => {
  const signup = { lang: "en", role: "trade", email: EMAIL, fullName: NAME, method: "link", "cf-turnstile-response": "ok" };

  it("is recorded once when a valid form passes Turnstile, with role, method, plan and return path only", async () => {
    const to = await redirectOf(signUpAction({}, form({ ...signup, plan: "pro", next: NEXT })));
    expect(names()).toEqual(["signup_started"]);
    expect(h.events[0].props).toEqual({ role: "trade", method: "link", plan: "pro", hasNext: true });
    expectNoPersonalData();
    // The sign-up link really went out (to the mock), and the page knows the address from a cookie.
    expect(h.mail).toHaveBeenCalledTimes(1);
    expect(to.startsWith("/check-email?")).toBe(true);
    const q = new URL(to, "https://pmrfp.com").searchParams;
    expect(Object.fromEntries(q)).toEqual({ role: "trade", method: "link", plan: "pro", next: NEXT });
  });

  it("calls it an emailed link even when an old form asked for a password (the live path always emails one)", async () => {
    await redirectOf(signUpAction({}, form({ ...signup, method: "password", password: "longenough1" })));
    expect(h.events).toEqual([expect.objectContaining({ name: "signup_started", props: { role: "trade", method: "link", plan: null, hasNext: false } })]);
  });

  it("is still recorded when the address already has an account (the page must not tell them apart)", async () => {
    h.signupRequest.mockResolvedValueOnce(null);
    const to = await redirectOf(signUpAction({}, form(signup)));
    expect(names()).toEqual(["signup_started"]);
    expect(to).toBe("/check-email?role=trade&method=link");
  });

  it("emails a sign-in link to an address that already has an account (it used to get nothing)", async () => {
    h.signupRequest.mockResolvedValueOnce(null);
    const to = await redirectOf(signUpAction({}, form({ ...signup, next: NEXT })));
    expect(h.bindLogin).toHaveBeenCalledTimes(1);
    expect(h.loginLink).toHaveBeenCalledWith(EMAIL, "proof");
    expect(h.mail).toHaveBeenCalledTimes(1);
    const sent = h.mail.mock.calls[0][0] as { to: string; html: string };
    expect(sent.to).toBe(EMAIL);
    expect(sent.html).toContain("/sign-in?link=complete");
    expect(sent.html).toContain(encodeURIComponent(NEXT));
    // Same page as a new sign-up: nothing tells the two apart.
    const page = new URL(to, "https://pmrfp.com");
    expect(page.pathname).toBe("/check-email");
    expect(Object.fromEntries(page.searchParams)).toEqual({ role: "trade", method: "link", next: NEXT });
  });

  it("sends nothing and still answers the same when the account service has no sign-in link either", async () => {
    h.signupRequest.mockResolvedValueOnce(null);
    h.loginLink.mockResolvedValueOnce(null);
    expect(await redirectOf(signUpAction({}, form(signup)))).toBe("/check-email?role=trade&method=link");
    expect(h.mail).not.toHaveBeenCalled();
  });

  it("says the email did not go out when sending fails, instead of \"check your email\"", async () => {
    h.mail.mockRejectedValueOnce(new Error("550 daily limit"));
    const res = await signUpAction({}, form(signup));
    expect(res).toEqual({ error: expect.stringContaining("couldn't send your email") });
    expect(h.cookieSets).toEqual([]);
  });

  it("says so for an existing account too, so a failed send can't tell the two apart either", async () => {
    h.signupRequest.mockResolvedValueOnce(null);
    h.mail.mockRejectedValueOnce(new Error("550 daily limit"));
    expect(await signUpAction({}, form(signup))).toEqual({ error: expect.stringContaining("couldn't send your email") });
  });

  it("asks them to try again when the account service is down, and sends nothing", async () => {
    h.signupRequest.mockRejectedValueOnce(new Error("down"));
    expect(await signUpAction({}, form(signup))).toEqual({ error: "We couldn't complete your sign-up. Please try again." });
    expect(h.mail).not.toHaveBeenCalled();
    expect(h.cookieSets).toEqual([]);
  });

  it.each(["fr", "es"])("tells a %s visitor in their language that the email did not go out", async (lang) => {
    h.mail.mockRejectedValueOnce(new Error("550 daily limit"));
    const res = await signUpAction({}, form({ ...signup, lang }));
    expect(res.error).toMatch(lang === "fr" ? /pas pu envoyer/ : /No pudimos enviar/);
  });

  it("is not recorded when Turnstile fails", async () => {
    h.turnstile = false;
    expect(await signUpAction({}, form(signup))).toHaveProperty("error");
    expect(names()).toEqual([]);
    expect(h.cookieSets).toEqual([]);
  });

  it("is not recorded for a form that fails validation", async () => {
    expect(await signUpAction({}, form({ ...signup, email: "not-an-email" }))).toHaveProperty("error");
    expect(names()).toEqual([]);
  });

  it("is not recorded for a bot that filled the hidden field", async () => {
    // Answered on the form (the field must stay empty), no redirect, nothing recorded.
    const res = await signUpAction({}, form({ ...signup, company_website: "spam.example" }));
    expect(res.error ?? res.success).toBeTruthy();
    expect(names()).toEqual([]);
    expect(h.signupRequest).not.toHaveBeenCalled();
  });
});

describe("the check-your-email page gets the address in a cookie, not the URL", () => {
  const signup = { role: "property_manager", email: EMAIL, method: "link", "cf-turnstile-response": "ok", next: NEXT };

  it("sets a short-lived, server-only cookie with the address", async () => {
    await redirectOf(signUpAction({}, form({ ...signup, lang: "en" })));
    expect(h.cookieSets).toEqual([{
      name: CHECK_EMAIL_COOKIE,
      value: EMAIL,
      options: { path: "/", httpOnly: true, secure: true, sameSite: "lax", maxAge: CHECK_EMAIL_MAX_AGE },
    }]);
    expect(CHECK_EMAIL_COOKIE.startsWith("__Host-")).toBe(true);
    expect(CHECK_EMAIL_MAX_AGE).toBe(15 * 60);
  });

  it.each(["en", "fr", "es"])("never puts the address in the %s page address", async (lang) => {
    const to = await redirectOf(signUpAction({}, form({ ...signup, lang })));
    expect(to).toMatch(lang === "en" ? /^\/check-email\?/ : new RegExp(`^/${lang}/check-email\\?`));
    expect(to).not.toMatch(/@|%40|email=/i);
    expect(to).not.toContain("pat.example");
    expect(new URL(to, "https://pmrfp.com").searchParams.get("role")).toBe("property_manager");
  });
});

describe("signup_completed and email_confirmed when the emailed sign-up link is used", () => {
  const confirm = { lang: "en", password: "longenough1", confirm: "longenough1", resetToken: TOKEN, flow: "signup", next: NEXT };

  it("are recorded once each, for the account the link created, with its role", async () => {
    h.finishSignup.mockResolvedValueOnce({ ok: true, created: true, userId: USER, role: "supplier" });
    const to = await redirectOf(resetPasswordAction({}, form(confirm)));
    expect(to).toBe(`/sign-in?next=${encodeURIComponent(NEXT)}`);
    expect(h.finishSignup).toHaveBeenCalledWith(TOKEN, "longenough1");
    expect(h.events).toEqual([
      { name: "signup_completed", props: { role: "supplier", hasNext: true, method: "link" }, ctx: { userId: USER } },
      { name: "email_confirmed", props: { role: "supplier", hasNext: true, method: "link" }, ctx: { userId: USER } },
    ]);
    expectNoPersonalData();
  });

  it("are not recorded again when the same link is used a second time (the account already existed)", async () => {
    h.finishSignup.mockResolvedValueOnce({ ok: true, created: false, userId: USER, role: "supplier" });
    expect(await redirectOf(resetPasswordAction({}, form(confirm)))).toBe(`/sign-in?next=${encodeURIComponent(NEXT)}`);
    expect(names()).toEqual([]);
  });

  it("are not recorded for an older account service that does not say it created the account", async () => {
    h.finishSignup.mockResolvedValueOnce({ ok: true });
    await redirectOf(resetPasswordAction({}, form(confirm)));
    expect(names()).toEqual([]);
  });

  it("keep the event but drop a user id that is not a real id", async () => {
    h.finishSignup.mockResolvedValueOnce({ ok: true, created: true, userId: "not-a-uuid", role: "trade" });
    await redirectOf(resetPasswordAction({}, form({ ...confirm, next: "" })));
    expect(h.events.map((e) => [e.name, e.ctx.userId, e.props.hasNext])).toEqual([
      ["signup_completed", null, false],
      ["email_confirmed", null, false],
    ]);
  });

  it("are not recorded when the link fails or the service is down", async () => {
    h.finishSignup.mockResolvedValueOnce(false);
    expect(await resetPasswordAction({}, form(confirm))).toHaveProperty("error");
    h.finishSignup.mockRejectedValueOnce(new Error("down"));
    expect(await resetPasswordAction({}, form(confirm))).toHaveProperty("error");
    expect(names()).toEqual([]);
  });

  it("are not recorded for a password reset (same page, not a sign-up)", async () => {
    h.finishReset.mockResolvedValueOnce({ ok: true, created: true, userId: USER, role: "trade" });
    const reset: Record<string, string> = { ...confirm };
    delete reset.flow;
    expect(await redirectOf(resetPasswordAction({}, form(reset)))).toBe("/sign-in");
    expect(h.finishSignup).not.toHaveBeenCalled();
    expect(names()).toEqual([]);
  });
});

describe("signup_completed for a Google sign-up on the live path (the role pick)", () => {
  const google = { userId: USER, profile: { id: USER, email: EMAIL, full_name: NAME, primary_role: "trade", onboarding_completed: false, status: "active" }, organization: null };
  const pick = { lang: "en", role: "general_contractor", next: NEXT };

  it("is recorded once, by the pick that saved the role, with the user id and no email or name", async () => {
    h.session = google;
    h.chooseRole.mockResolvedValueOnce(ok({ ok: true, created: true, role: "property_manager", builder: true, orgKind: "builder" }));
    expect(await redirectOf(chooseRoleAction({}, form(pick)))).toBe(`/onboarding?next=${encodeURIComponent(NEXT)}`);
    expect(h.chooseRole).toHaveBeenCalledWith({ role: "general_contractor", award: null });
    expect(h.events).toEqual([{
      name: "signup_completed",
      props: { role: "property_manager", hasNext: true, gc: true, landlord: false, method: "google" },
      ctx: { userId: USER },
    }]);
    expectNoPersonalData();
  });

  it("marks a landlord, and no return path", async () => {
    h.session = google;
    h.chooseRole.mockResolvedValueOnce(ok({ ok: true, created: true, role: "property_manager", builder: false, orgKind: "landlord" }));
    expect(await redirectOf(chooseRoleAction({}, form({ lang: "fr", role: "landlord" })))).toBe("/fr/onboarding");
    expect(h.events).toEqual([expect.objectContaining({
      name: "signup_completed",
      props: { role: "property_manager", hasNext: false, gc: false, landlord: true, method: "google" },
    })]);
  });

  it("is not recorded when the role was already saved (another tab, a second click)", async () => {
    h.session = google;
    h.chooseRole.mockResolvedValueOnce(ok({ ok: true, created: false }));
    expect(await redirectOf(chooseRoleAction({}, form(pick)))).toBe(`/onboarding?next=${encodeURIComponent(NEXT)}`);
    expect(names()).toEqual([]);
  });

  it("is not recorded for an older account service that does not say it saved the role", async () => {
    h.session = google;
    h.chooseRole.mockResolvedValueOnce(ok({ ok: true }));
    await redirectOf(chooseRoleAction({}, form(pick)));
    expect(names()).toEqual([]);
  });

  it("is not recorded when the pick fails", async () => {
    h.session = google;
    h.chooseRole.mockResolvedValueOnce(new Response(JSON.stringify({ error: "invalid_role" }), { status: 400 }));
    expect(await chooseRoleAction({}, form({ ...pick, role: "admin" }))).toHaveProperty("error");
    h.chooseRole.mockResolvedValueOnce(new Response("{}", { status: 503 }));
    expect(await chooseRoleAction({}, form(pick))).toHaveProperty("error");
    expect(names()).toEqual([]);
  });
});

describe("onboarding_completed on the live onboarding form", () => {
  const trade = {
    lang: "en", fullName: "Alex Morgan", name: "Example Electrical", province: "ON", city: "Vaughan",
    website: "", phone: "", email: "", categories: "electrical", regions: "york-region",
  };
  const pm = { lang: "en", fullName: "Alex Morgan", name: "Example Property Co", province: "ON", city: "Toronto", website: "", phone: "", email: "" };
  const session = (role: string, organization: object | null = null) => ({
    userId: USER,
    profile: { id: USER, email: EMAIL, full_name: "", primary_role: role, onboarding_completed: false, status: "active" },
    organization,
  });
  const company = { id: "org-1", name: "Example Electrical", slug: "example-electrical" };

  it("is recorded once by the request that finished set-up, and the welcome page follows", async () => {
    h.session = session("trade");
    h.worker.mockResolvedValueOnce(ok({ ok: true, alreadyComplete: false }));
    expect(await redirectOf(completeOnboardingAction({}, form(trade)))).toBe("/dashboard/company/finish?welcome=1");
    expect(h.events).toEqual([{ name: "onboarding_completed", props: { role: "trade", gc: false, landlord: false }, ctx: { userId: USER } }]);
    expect(h.leadAlert).toHaveBeenCalledTimes(1);
    expectNoPersonalData();
  });

  it("a buyer's first set-up lands on the welcome dashboard", async () => {
    h.session = session("property_manager");
    h.worker.mockResolvedValueOnce(ok({ ok: true, alreadyComplete: false }));
    expect(await redirectOf(completeOnboardingAction({}, form(pm)))).toBe("/pm-dashboard?welcome=1");
    expect(names()).toEqual(["onboarding_completed"]);
  });

  it("is not recorded again for an account already set up: no welcome, straight to the company editor", async () => {
    h.session = { ...session("trade", company), profile: { ...session("trade").profile, onboarding_completed: true } };
    h.worker.mockResolvedValueOnce(ok({ ok: true, alreadyComplete: true }));
    expect(await redirectOf(completeOnboardingAction({}, form(trade)))).toBe("/dashboard/company/finish");
    expect(names()).toEqual([]);
    expect(h.leadAlert).not.toHaveBeenCalled();
  });

  it("already set up without a company of their own (a trade): their home, never the welcome", async () => {
    h.session = session("trade");
    h.worker.mockResolvedValueOnce(ok({ ok: true, alreadyComplete: true }));
    expect(await redirectOf(completeOnboardingAction({}, form(trade)))).toBe("/dashboard");
    expect(names()).toEqual([]);
  });

  it("already set up (a buyer): their dashboard without the welcome", async () => {
    h.session = session("property_manager", { id: "org-2", name: "Example Property Co" });
    h.worker.mockResolvedValueOnce(ok({ ok: true, alreadyComplete: true }));
    const to = await redirectOf(completeOnboardingAction({}, form({ ...pm, lang: "fr" })));
    expect(to).toBe("/fr/pm-dashboard");
    expect(names()).toEqual([]);
  });

  it("already set up but on the way somewhere (a checkout): goes there, still without an event", async () => {
    h.session = session("trade", company);
    h.worker.mockResolvedValueOnce(ok({ ok: true, alreadyComplete: true }));
    expect(await redirectOf(completeOnboardingAction({}, form({ ...trade, next: "/checkout?plan=pro" })))).toBe("/checkout?plan=pro");
    expect(names()).toEqual([]);
  });

  it("is not recorded when the account service fails", async () => {
    h.session = session("trade");
    h.worker.mockResolvedValueOnce(new Response("{}", { status: 503 }));
    expect(await completeOnboardingAction({}, form(trade))).toHaveProperty("error");
    expect(names()).toEqual([]);
  });

  it("just browsing: recorded once the first time, not on a repeat", async () => {
    h.session = session("visitor");
    h.worker.mockResolvedValueOnce(ok({ ok: true, alreadyComplete: false }));
    expect(await redirectOf(completeOnboardingAction({}, form({ lang: "en", intent: "browsing" })))).toBe("/directory");
    expect(h.events).toEqual([{ name: "onboarding_completed", props: { role: "visitor", browsing: true }, ctx: { userId: USER } }]);
    h.events = [];
    h.worker.mockResolvedValueOnce(ok({ ok: true, alreadyComplete: true }));
    expect(await redirectOf(completeOnboardingAction({}, form({ lang: "en", intent: "browsing" })))).toBe("/directory");
    expect(names()).toEqual([]);
  });
});
