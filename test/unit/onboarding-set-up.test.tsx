import { beforeEach, describe, expect, it, vi } from "vitest";
import { isValidElement, type ReactNode } from "react";

/**
 * /onboarding for an account that is already set up: their company editor (or
 * home page) instead of a form whose answers the live account service would
 * ignore; first-time onboarding exactly as before. Synthetic data only.
 */

const USER = "6f1c2b9e-1d2a-4c3b-8e4f-5a6b7c8d9e01";

const h = vi.hoisted(() => ({
  session: null as unknown,
  demo: false,
  lang: "en" as "en" | "fr" | "es",
  events: [] as { name: string; props: Record<string, unknown> }[],
}));

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ redirect: (url: string) => { throw new Error(`REDIRECT:${url}`); } }));
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("next/image", () => ({ default: () => null }));
vi.mock("@/components/home-v3/home-v3.css", () => ({}));
vi.mock("@/components/v3-pages/directory.css", () => ({}));
vi.mock("@/components/forms/onboarding-form", () => ({ OnboardingForm: () => null }));
vi.mock("@/components/forms/role-picker-form", () => ({ RolePickerForm: () => null }));
vi.mock("@/components/towns/claim-step", () => ({ BuyerClaimStep: () => null }));
vi.mock("@/components/platform/platform-shell", () => ({ PlatformShell: ({ children }: { children: ReactNode }) => children }));
vi.mock("@/lib/access/access", () => ({
  isDemoMode: () => h.demo,
  requireUser: async () => h.session,
  roleHome: (role: string) => role === "property_manager" ? "/pm-dashboard" : role === "trade" || role === "supplier" ? "/dashboard" : "/directory",
}));
vi.mock("@/lib/auth/google", () => ({ rolePickStateFor: async () => ({ primaryRole: "trade", onboardingCompleted: true, metadataRole: "trade" }) }));
vi.mock("@/lib/d1/staging-config", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/d1/staging-config")>()),
  isVpsLiveCustomerAuth: () => true,
}));
vi.mock("@/lib/d1/vps-join-requests", () => ({ readVpsPendingJoin: async () => null }));
vi.mock("@/lib/dedupe/join", () => ({ pendingJoinRequestFor: async () => null }));
vi.mock("@/lib/dedupe/actions", () => ({ cancelJoinRequestAction: vi.fn() }));
vi.mock("@/lib/supabase/config", () => ({ isSupabaseConfigured: () => false, isServiceConfigured: () => false }));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/visitor-geo.server", () => ({ getVisitorGeo: async () => ({ country: "CA", province: "Ontario" }) }));
vi.mock("@/lib/auth/signup-prefs", () => ({ getSignupPrefs: async () => ({ categories: [], regions: [], company: null }) }));
vi.mock("@/lib/gc/intent", () => ({ getSignupGcIntent: async () => ({ builder: false, landlord: false, award: null }) }));
vi.mock("@/lib/data/taxonomy", () => ({ getCategories: async () => [], getRegions: async () => [] }));
vi.mock("@/lib/onboarding/progress", () => ({ recordOnboardingStep: vi.fn() }));
vi.mock("@/lib/analytics", () => ({
  EVENT: { ONBOARDING_STEP: "onboarding_step" },
  trackEvent: async (name: string, props: Record<string, unknown> = {}) => void h.events.push({ name, props }),
}));
vi.mock("@/i18n/server", async () => {
  const { getDictionary } = await import("@/i18n/dictionaries");
  return {
    getLang: () => h.lang,
    getT: (ns: string) => (getDictionary(h.lang) as unknown as Record<string, unknown>)[ns],
    setLangFrom: async (p: Promise<{ lang?: string }>) => {
      h.lang = ((await p).lang ?? "en") as "en" | "fr" | "es";
      return h.lang;
    },
  };
});

import { LISTING_EDITOR_PATH, setUpDestination, setUpPath } from "@/lib/onboarding/set-up";
import { OnboardingForm } from "@/components/forms/onboarding-form";
import OnboardingPage from "@/app/[lang]/onboarding/page";

function account(role: string, { completed, company }: { completed: boolean; company: boolean }) {
  return {
    userId: USER,
    profile: { id: USER, email: "pat.example@example.com", full_name: "Pat Example", primary_role: role, onboarding_completed: completed, status: "active" },
    organization: company ? { id: "org-1", name: "Example Electrical", slug: "example-electrical" } : null,
  };
}

/** Where the page sent them, or "FORM" when it showed the onboarding form. */
async function visit(query: Record<string, string> = {}, lang = "en"): Promise<string> {
  try {
    const element = await OnboardingPage({ searchParams: Promise.resolve(query), params: Promise.resolve({ lang }) });
    return contains(element, OnboardingForm) ? "FORM" : "OTHER";
  } catch (e) {
    const m = /^REDIRECT:(.*)$/.exec((e as Error).message);
    if (m) return m[1];
    throw e;
  }
}

function contains(node: unknown, type: unknown): boolean {
  if (Array.isArray(node)) return node.some((n) => contains(n, type));
  if (!isValidElement(node)) return false;
  if (node.type === type) return true;
  return contains((node.props as { children?: unknown }).children, type);
}

beforeEach(() => {
  h.session = null;
  h.demo = false;
  h.lang = "en";
  h.events = [];
});

describe("setUpDestination", () => {
  const home = "/dashboard";

  it("shows the form the first time (not finished, no company), with or without a return path", () => {
    expect(setUpDestination(account("trade", { completed: false, company: false }), "trade", home, null)).toBeNull();
    expect(setUpDestination(account("trade", { completed: false, company: false }), "trade", home, "/start-trial")).toBeNull();
  });

  it("sends a finished trade or supplier with a company to the listing editor, whatever the return path", () => {
    expect(setUpDestination(account("trade", { completed: true, company: true }), "trade", home, null)).toBe(LISTING_EDITOR_PATH);
    expect(setUpDestination(account("supplier", { completed: 1 as unknown as boolean, company: true }), "supplier", home, "/start-trial")).toBe(LISTING_EDITOR_PATH);
  });

  it("sends a finished account without a company of its own to its home page", () => {
    expect(setUpDestination(account("trade", { completed: true, company: false }), "trade", home, null)).toBe(home);
    expect(setUpDestination(account("property_manager", { completed: true, company: true }), "property_manager", "/pm-dashboard", null)).toBe("/pm-dashboard");
  });

  it("sends a company member who never finished set-up to the editor, unless a page sent them to finish it", () => {
    expect(setUpDestination(account("trade", { completed: false, company: true }), "trade", home, null)).toBe(LISTING_EDITOR_PATH);
    expect(setUpDestination(account("trade", { completed: false, company: true }), "trade", home, "/start-trial")).toBeNull();
  });

  it("never sends anyone back to onboarding or to the first-time welcome", () => {
    for (const role of ["trade", "supplier", "property_manager", "visitor", "real_estate_agent"]) {
      for (const company of [true, false]) {
        const to = setUpPath(role, company, "/home");
        expect(to).not.toContain("onboarding");
        expect(to).not.toContain("welcome");
      }
    }
  });
});

describe("/onboarding", () => {
  it("a finished trade with a company goes to its listing editor, never the form", async () => {
    h.session = account("trade", { completed: true, company: true });
    expect(await visit()).toBe("/dashboard/company/finish");
    // Pages that send people here to finish set-up would only send them back: the return path is not followed.
    expect(await visit({ next: "/start-trial?source=banner" })).toBe("/dashboard/company/finish");
    expect(h.events).toEqual([]);
  });

  it("a finished buyer goes to their dashboard, in their language", async () => {
    h.session = account("property_manager", { completed: true, company: true });
    expect(await visit({}, "fr")).toBe("/fr/pm-dashboard");
  });

  it("a finished trade without a company goes to its dashboard (the editor needs a company)", async () => {
    h.session = account("trade", { completed: true, company: false });
    expect(await visit()).toBe("/dashboard");
  });

  it("a company member who never finished set-up goes to the editor, or finishes set-up when a page asked for it", async () => {
    h.session = account("supplier", { completed: false, company: true });
    expect(await visit()).toBe("/dashboard/company/finish");
    expect(await visit({ next: "/start-trial" })).toBe("FORM");
  });

  it("first-time onboarding is unchanged: the form, and its view is recorded", async () => {
    h.session = account("trade", { completed: false, company: false });
    expect(await visit()).toBe("FORM");
    expect(h.events).toEqual([{ name: "onboarding_step", props: { step: "form_viewed" } }]);
  });

  it("demo previews keep showing the form", async () => {
    h.demo = true;
    h.session = account("trade", { completed: true, company: true });
    expect(await visit()).toBe("FORM");
  });
});
