import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The live (native D1) onboarding path through the real server action: the
 * person's name goes to the worker, and the admin lead email is asked for
 * once, only by the request that set the account up. Synthetic data only.
 */

const h = vi.hoisted(() => ({
  worker: vi.fn(),
  notify: vi.fn<(userId: string) => Promise<string>>(async () => "sent"),
  ghl: vi.fn<(userId: string, base: string) => void>(),
  session: {
    userId: "6f1c2b9e-1d2a-4c3b-8e4f-5a6b7c8d9e01",
    profile: { email: "alex@example.com", full_name: "", primary_role: "trade", onboarding_completed: false, status: "active" },
    organization: null,
  } as Record<string, unknown>,
}));

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ redirect: (url: string) => { throw new Error(`REDIRECT:${url}`); } }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ get: () => undefined, set: vi.fn(), delete: vi.fn() }) }));
// after(): run the callback at once so the test sees it (Next runs it after the response, even on redirect).
vi.mock("next/server", () => ({ after: (fn: () => unknown) => void fn() }));
vi.mock("@/lib/d1/staging-config", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/d1/staging-config")>()),
  isVpsNativeAccountSignup: () => true,
}));
vi.mock("@/lib/d1/staging-rate-limit", () => ({ checkStagingRateLimit: async () => ({ status: 204 }), stagingClientIp: () => "192.0.2.1" }));
vi.mock("@/lib/d1/customer-staging-session", () => ({ completeCustomerStagingOnboarding: h.worker }));
vi.mock("@/lib/supabase/config", () => ({ isSupabaseConfigured: () => false, isServiceConfigured: () => false }));
vi.mock("@/lib/access/access", () => ({ getSession: vi.fn(async () => h.session), roleHome: () => "/dashboard" }));
vi.mock("@/lib/onboarding/progress", () => ({ recordOnboardingStep: vi.fn() }));
vi.mock("@/lib/analytics", () => ({ EVENT: { ONBOARDING_STEP: "onboarding_step", ONBOARDING_COMPLETED: "onboarding_completed" }, trackEvent: vi.fn() }));
vi.mock("@/lib/email/send", () => ({ sendAdminNewSignup: vi.fn(), sendWelcomeEmail: vi.fn(), sendAdminListingRejected: vi.fn(), sendAdminLead: vi.fn() }));
vi.mock("@/lib/ghl/sync", () => ({ syncPmrfpUserToGhl: vi.fn() }));
vi.mock("@/lib/registration/notify", () => ({ queueLeadAlert: (id: string) => void h.notify(id) }));
vi.mock("@/lib/ghl/lead-sync", () => ({ queueGhlLeadSync: h.ghl, queueGhlSignupSync: vi.fn() }));

import { completeOnboardingAction } from "@/lib/auth/actions";

function form(fields: Record<string, string | string[]>): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) for (const one of [v].flat()) f.append(k, one);
  return f;
}

const trade = {
  lang: "en", fullName: "  Alex   Morgan ", name: "Example Electrical", province: "ON", city: "Vaughan",
  website: "", phone: "", email: "", categories: "electrical", regions: "york-region",
};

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

beforeEach(() => {
  h.worker.mockReset();
  h.notify.mockClear();
  h.ghl.mockClear();
});

describe("native onboarding lead alert", () => {
  it("sends the person's name to the worker and asks for the lead email once", async () => {
    h.worker.mockResolvedValueOnce(ok({ ok: true, alreadyComplete: false }));
    expect(await redirectOf(completeOnboardingAction({}, form(trade)))).toBe("/dashboard/company/finish?welcome=1");
    expect(h.worker).toHaveBeenCalledWith(expect.objectContaining({ fullName: "Alex Morgan", lang: "en" }));
    expect(h.notify).toHaveBeenCalledTimes(1);
    expect(h.notify).toHaveBeenCalledWith(h.session.userId);
    // The live path reaches GHL too (it skipped the Supabase-era inline sync).
    expect(h.ghl).toHaveBeenCalledTimes(1);
    expect(h.ghl).toHaveBeenCalledWith(h.session.userId, "pmrfp-onboarded");
  });

  it("does not ask again when the account was already set up (a second tab or a retry)", async () => {
    h.worker.mockResolvedValueOnce(ok({ ok: true, alreadyComplete: true }));
    await redirectOf(completeOnboardingAction({}, form(trade)));
    expect(h.notify).not.toHaveBeenCalled();
    expect(h.ghl).not.toHaveBeenCalled();
  });

  it("treats an older worker answer without the flag as already set up (no false alert)", async () => {
    h.worker.mockResolvedValueOnce(ok({ ok: true }));
    await redirectOf(completeOnboardingAction({}, form(trade)));
    expect(h.notify).not.toHaveBeenCalled();
  });

  it("refuses an email address as a name before anything is saved", async () => {
    const res = await completeOnboardingAction({}, form({ ...trade, fullName: "alex@example.com" }));
    expect(res).toEqual({ error: "Enter your name as you'd like us to address you" });
    expect(h.worker).not.toHaveBeenCalled();
    expect(h.notify).not.toHaveBeenCalled();
  });

  it("still works for a form opened before the name field existed", async () => {
    const old: Record<string, string> = { ...trade };
    delete old.fullName;
    h.worker.mockResolvedValueOnce(ok({ ok: true, alreadyComplete: false }));
    await redirectOf(completeOnboardingAction({}, form(old)));
    expect(h.worker.mock.calls[0][0]).not.toHaveProperty("fullName");
    expect(h.notify).toHaveBeenCalledTimes(1);
  });

  it("sends nothing when the worker fails", async () => {
    h.worker.mockResolvedValueOnce(new Response("{}", { status: 503 }));
    expect(await completeOnboardingAction({}, form(trade))).toHaveProperty("error");
    expect(h.notify).not.toHaveBeenCalled();
    expect(h.ghl).not.toHaveBeenCalled();
  });
});
