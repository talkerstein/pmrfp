import { beforeEach, describe, expect, it, vi } from "vitest";
import { isValidElement, type ReactElement } from "react";

/**
 * /dashboard/company for an account with no company. A member who signed up but
 * never finished set-up used to get the full form here (the member home's "Add
 * your company" link points at it); every save then failed with "No organization
 * found" and cleared what they typed. Now: set-up first. Synthetic data only.
 */

const USER = "6f1c2b9e-1d2a-4c3b-8e4f-5a6b7c8d9e02";

const h = vi.hoisted(() => ({ session: null as unknown, demo: false, lang: "en" as "en" | "fr" | "es" }));

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ redirect: (url: string) => { throw new Error(`REDIRECT:${url}`); } }));
vi.mock("@/lib/access/access", () => ({
  isDemoMode: () => h.demo,
  requireRole: async () => h.session,
  hasAnyPaidTier: async () => false,
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/d1/staging-config", () => ({ isVpsLiveCustomerAuth: () => true }));
vi.mock("@/lib/d1/vps-company-profile", () => ({
  // As the live read: it only answers for a company that is on the site.
  readVpsCompanySelections: async (session: { organization: { status: string } }) => {
    if (session.organization.status !== "active") throw new Error("company_profile_unavailable");
    return { categories: [], regions: [], propertyTypes: [], paid: false, insurancePolicyNumber: "" };
  },
}));
vi.mock("@/lib/data/taxonomy", () => ({ getCategories: async () => [], getRegions: async () => [], getPropertyTypes: async () => [] }));
vi.mock("@/lib/projects/server", () => ({ listMyProjects: async () => [], projectsReady: async () => false }));
vi.mock("@/components/dashboard/stat-card", () => ({ PageHeader: () => null }));
vi.mock("@/components/dashboard/listing-status-banner", () => ({ ListingStatusBanner: () => null }));
vi.mock("@/components/dashboard/profile-share-card", () => ({ ProfileShareCard: () => null }));
vi.mock("@/components/forms/company-profile-form", () => ({ CompanyProfileForm: () => null }));
vi.mock("@/components/forms/listing-finish", () => ({ ListingFinishStep: () => null }));
vi.mock("@/lib/entitlement/actions", () => ({ startTrialAction: vi.fn() }));
vi.mock("@/lib/visitor-geo.server", () => ({ getVisitorCountry: async () => ({ country: "CA", province: null }) }));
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

import { companyEditorGate } from "@/lib/onboarding/set-up";
import { CompanyProfileForm } from "@/components/forms/company-profile-form";
import { ListingStatusBanner } from "@/components/dashboard/listing-status-banner";
import { ListingFinishStep } from "@/components/forms/listing-finish";
import { TrialFlash, TrialStartForm } from "@/components/leads/trial";
import CompanyProfilePage from "@/app/[lang]/dashboard/company/page";
import FinishListingPage from "@/app/[lang]/dashboard/company/finish/page";
import TrialPage from "@/app/[lang]/dashboard/trial/page";

function account({ completed, company, status = "active" }: { completed: boolean; company: boolean; status?: string }) {
  return {
    userId: USER,
    hasTradeAccess: false,
    profile: { id: USER, email: "pat.example@example.com", full_name: "Pat Example", primary_role: "trade", onboarding_completed: completed, status: "active" },
    organization: company ? { id: "org-1", name: "Example Construction", slug: "example-construction", status, profile_status: "pending_review" } : null,
  };
}

/** Where the page sent them, "FORM" when it showed the editor, "STATUS" for the listing's status alone, else the text it showed. */
async function visit(lang = "en"): Promise<string> {
  try {
    const element = await CompanyProfilePage({ params: Promise.resolve({ lang }) });
    if (contains(element, CompanyProfileForm)) return "FORM";
    return contains(element, ListingStatusBanner) ? "STATUS" : text(element);
  } catch (e) {
    const m = /^REDIRECT:(.*)$/.exec((e as Error).message);
    if (m) return m[1];
    throw e;
  }
}

function find(node: unknown, type: unknown): ReactElement | undefined {
  if (Array.isArray(node)) return node.map((n) => find(n, type)).find(Boolean);
  if (!isValidElement(node)) return undefined;
  if (node.type === type) return node;
  return find((node.props as { children?: unknown }).children, type);
}

const contains = (node: unknown, type: unknown): boolean => Boolean(find(node, type));

function text(node: unknown): string {
  if (typeof node === "string") return node;
  if (Array.isArray(node)) return node.map(text).join("");
  if (!isValidElement(node)) return "";
  return text((node.props as { children?: unknown }).children);
}

beforeEach(() => {
  h.session = null;
  h.demo = false;
  h.lang = "en";
});

describe("companyEditorGate", () => {
  it("opens the editor for anyone in a company, finished set-up or not", () => {
    expect(companyEditorGate(account({ completed: true, company: true }))).toBe("edit");
    expect(companyEditorGate(account({ completed: false, company: true }))).toBe("edit");
  });

  it("sends an account that never finished set-up to finish it", () => {
    expect(companyEditorGate(account({ completed: false, company: false }))).toBe("onboarding");
  });

  it("does not send a finished account back to onboarding, which would bounce it", () => {
    expect(companyEditorGate(account({ completed: true, company: false }))).toBe("no_company");
    expect(companyEditorGate({ profile: { onboarding_completed: 1 }, organization: null })).toBe("no_company");
  });
});

describe("/dashboard/company", () => {
  it("shows the editor to a member with a company", async () => {
    h.session = account({ completed: true, company: true });
    expect(await visit()).toBe("FORM");
  });

  it("sends a member with no company to set-up instead of a form that cannot save", async () => {
    h.session = account({ completed: false, company: false });
    expect(await visit()).toBe("/onboarding");
    expect(await visit("fr")).toBe("/fr/onboarding");
  });

  it("tells a finished account with no company who to contact, with no form", async () => {
    h.session = account({ completed: true, company: false });
    const shown = await visit();
    expect(shown).toContain("no company yet");
    expect(shown).toContain("info@pmrfp.com");
  });

  it("tells a member whose company is off the site where it stands, instead of the crash page", async () => {
    h.session = account({ completed: true, company: true, status: "suspended" });
    expect(await visit()).toBe("STATUS");
  });

  it("keeps the form in demo previews, which have no accounts", async () => {
    h.demo = true;
    h.session = account({ completed: false, company: false });
    expect(await visit()).toBe("FORM");
  });
});

describe("the pages beside it, for a company that is off the site", () => {
  const member = (status: string) => {
    const base = account({ completed: true, company: true, status });
    return { ...base, paid: false, trial: { status: "none" }, organization: { ...base.organization!, organization_type: "trade_company" } };
  };

  it("Finish your listing says where it stands, with no question it could not save", async () => {
    const open = async () => {
      const page = await FinishListingPage({ params: Promise.resolve({}), searchParams: Promise.resolve({}) });
      return { status: contains(page, ListingStatusBanner), question: contains(page, ListingFinishStep) };
    };
    h.session = member("active");
    expect(await open()).toEqual({ status: true, question: true });
    h.session = member("suspended");
    expect(await open()).toEqual({ status: true, question: false });
  });

  it("the free trial page has no button the server would refuse, and says why there is none", async () => {
    const offer = async (company: object, trial = "none") => {
      const base = member("active");
      h.session = { ...base, trial: { status: trial }, organization: { ...base.organization, ...company } };
      const page = await TrialPage({ params: Promise.resolve({}) });
      return { button: contains(page, TrialStartForm), why: (find(page, TrialFlash)?.props as { value?: string } | undefined)?.value };
    };
    expect(await offer({})).toEqual({ button: true, why: undefined });
    expect(await offer({ status: "suspended" })).toEqual({ button: false, why: "suspended" });
    for (const held of [{ profile_status: "suspended" }, { profile_status: "rejected" }, { profile_status: "approved", risk_flagged: true }]) {
      expect(await offer(held)).toEqual({ button: false, why: "held" });
    }
    // Already on its trial, or had it: the page says so itself.
    expect(await offer({ risk_flagged: true }, "active")).toEqual({ button: false, why: undefined });
  });
});
