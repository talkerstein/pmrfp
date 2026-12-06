import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Batch } from "@/lib/tracking/buffer";

/**
 * The live funnel events through the real analytics chain (trackEvent →
 * recordSiteEvent → buffer → after() → the D1 writer, mocked here): the
 * server actions end in redirect(), and the rows still reach the database
 * after the response, never on the request path, with the account's id and
 * role and no email address. Synthetic data only.
 */

const USER = "6f1c2b9e-1d2a-4c3b-8e4f-5a6b7c8d9e01";
const TOKEN = "b".repeat(64);

const h = vi.hoisted(() => ({
  after: [] as (() => unknown)[],
  flushed: [] as Batch[],
  finishSignup: vi.fn(),
  signupRequest: vi.fn(),
  worker: vi.fn(),
  referer: "https://pmrfp.com/reset-password",
  session: null as unknown,
}));

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ redirect: (url: string) => { throw new Error(`REDIRECT:${url}`); } }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({
    host: "pmrfp.com", "user-agent": "Mozilla/5.0 (Macintosh) Safari/605.1", "x-forwarded-for": "192.0.2.1",
    "cf-ipcountry": "CA", referer: h.referer,
  }),
  cookies: async () => ({ get: () => undefined, getAll: () => [], set: vi.fn(), delete: vi.fn() }),
}));
// Next runs after() callbacks once the response has gone, even when the action redirected.
vi.mock("next/server", () => ({ after: (fn: () => unknown) => void h.after.push(fn) }));
vi.mock("@vercel/analytics/server", () => ({ track: vi.fn(async () => undefined) }));
vi.mock("@/lib/tracking/native", () => ({ flushNativeTracking: vi.fn(async (batch: Batch) => void h.flushed.push(batch)) }));
vi.mock("@/lib/d1/staging-config", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/d1/staging-config")>()),
  isVpsLiveCustomerAuth: () => true,
  usesD1CustomerAuth: () => true,
  isVpsNativeAccountRecovery: () => true,
  isVpsNativeAccountSignup: () => true,
}));
vi.mock("@/lib/d1/staging-rate-limit", () => ({ checkStagingRateLimit: async () => ({ status: 204 }), stagingClientIp: () => "192.0.2.1" }));
vi.mock("@/lib/d1/staging-turnstile-server", () => ({ verifyStagingTurnstile: async () => true }));
vi.mock("@/lib/d1/customer-staging-session", () => ({
  requestCustomerStagingSignup: h.signupRequest,
  finishCustomerStagingSignup: h.finishSignup,
  finishCustomerStagingReset: vi.fn(),
  completeCustomerStagingOnboarding: h.worker,
}));
vi.mock("@/lib/email/smtp", () => ({ sendHostingerMail: vi.fn(async () => undefined) }));
vi.mock("@/lib/rate-limit", () => ({ checkRateLimitByIp: async () => false }));
vi.mock("@/lib/supabase/config", () => ({ isSupabaseConfigured: () => false, isServiceConfigured: () => false }));
vi.mock("@/lib/access/access", () => ({ getSession: vi.fn(async () => h.session), roleHome: () => "/dashboard" }));
vi.mock("@/lib/onboarding/progress", () => ({ recordOnboardingStep: vi.fn() }));
vi.mock("@/lib/email/send", () => ({ sendAdminNewSignup: vi.fn(), sendWelcomeEmail: vi.fn(), sendAdminListingRejected: vi.fn(), sendAdminLead: vi.fn() }));
vi.mock("@/lib/ghl/sync", () => ({ syncPmrfpUserToGhl: vi.fn() }));
vi.mock("@/lib/registration/notify", () => ({ queueLeadAlert: vi.fn() }));
vi.mock("@/lib/ghl/lead-sync", () => ({ queueGhlLeadSync: vi.fn(), queueGhlSignupSync: vi.fn() }));

import { completeOnboardingAction, resetPasswordAction, signUpAction } from "@/lib/auth/actions";
import { FLUSH_DELAY_MS, pendingBatch, resetTrackingBuffer } from "@/lib/tracking/buffer";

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

/** The response has gone: run what after() queued and let the shared flush timer fire. */
async function afterResponse() {
  const runs = h.after.splice(0).map((fn) => fn());
  await vi.advanceTimersByTimeAsync(FLUSH_DELAY_MS);
  await Promise.all(runs);
}

const written = () => h.flushed.flatMap((b) => b.events);

beforeEach(() => {
  vi.useFakeTimers();
  process.env.NEXT_PUBLIC_SITE_URL = "https://pmrfp.com";
  resetTrackingBuffer();
  h.after = [];
  h.flushed = [];
  h.session = null;
  h.finishSignup.mockReset();
  h.signupRequest.mockReset().mockResolvedValue(TOKEN);
  h.worker.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("live funnel events reach the database after the redirect", () => {
  it("signup_started: buffered on the request, written once after the response, no address", async () => {
    h.referer = "https://pmrfp.com/sign-up";
    const to = await redirectOf(signUpAction({}, form({
      lang: "en", role: "trade", email: "pat.example@example.com", fullName: "Pat Example", method: "link", "cf-turnstile-response": "ok",
    })));
    expect(to).toBe("/check-email?role=trade&method=link");
    expect(h.flushed).toEqual([]);
    expect(pendingBatch().events.map((e) => e.event)).toEqual(["signup_started"]);
    await afterResponse();
    expect(h.flushed).toHaveLength(1);
    expect(written()).toEqual([expect.objectContaining({
      event: "signup_started", role: "trade", user_id: null, country: "CA", path: "/sign-up",
      props: { method: "link", plan: null, hasNext: false },
    })]);
    expect(JSON.stringify(h.flushed)).not.toMatch(/@|pat\.example|Pat Example/);
  });

  it("signup_completed + email_confirmed: one write with the new account's id and role", async () => {
    h.referer = "https://pmrfp.com/reset-password";
    h.finishSignup.mockResolvedValueOnce({ ok: true, created: true, userId: USER, role: "supplier" });
    const to = await redirectOf(resetPasswordAction({}, form({
      lang: "en", password: "longenough1", confirm: "longenough1", resetToken: TOKEN, flow: "signup",
    })));
    expect(to).toBe("/sign-in");
    expect(h.flushed).toEqual([]);
    await afterResponse();
    expect(h.flushed).toHaveLength(1);
    expect(written().map((e) => [e.event, e.user_id, e.role, e.path])).toEqual([
      ["signup_completed", USER, "supplier", "/reset-password"],
      ["email_confirmed", USER, "supplier", "/reset-password"],
    ]);
    expect(written().every((e) => JSON.stringify(e.props) === '{"hasNext":false,"method":"link"}')).toBe(true);
    // Nothing left waiting: a second flush would write nothing.
    expect(pendingBatch().events).toEqual([]);
  });

  it("a repeated sign-up link writes nothing", async () => {
    h.finishSignup.mockResolvedValueOnce({ ok: true, created: false, userId: USER, role: "supplier" });
    await redirectOf(resetPasswordAction({}, form({
      lang: "en", password: "longenough1", confirm: "longenough1", resetToken: TOKEN, flow: "signup",
    })));
    await afterResponse();
    expect(written()).toEqual([]);
  });

  it("onboarding_completed: written after the redirect to the welcome page", async () => {
    h.referer = "https://pmrfp.com/onboarding";
    h.session = {
      userId: USER,
      profile: { id: USER, email: "pat.example@example.com", full_name: "", primary_role: "trade", onboarding_completed: false, status: "active" },
      organization: null,
    };
    h.worker.mockResolvedValueOnce(new Response(JSON.stringify({ ok: true, alreadyComplete: false }), { status: 200 }));
    const to = await redirectOf(completeOnboardingAction({}, form({
      lang: "en", fullName: "Pat Example", name: "Example Electrical", province: "ON", city: "Vaughan",
      website: "", phone: "", email: "", categories: "electrical", regions: "york-region",
    })));
    expect(to).toBe("/dashboard/company/finish?welcome=1");
    expect(h.flushed).toEqual([]);
    await afterResponse();
    expect(written()).toEqual([expect.objectContaining({
      event: "onboarding_completed", user_id: USER, role: "trade", path: "/onboarding", props: { gc: false, landlord: false },
    })]);
    expect(JSON.stringify(h.flushed)).not.toMatch(/@|pat\.example|Pat Example/);
  });
});
