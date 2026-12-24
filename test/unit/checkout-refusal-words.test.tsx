// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

/**
 * "We can't start this plan for your company, nothing was charged, write to us" is the one payment
 * refusal a member has to act on, so it is said in their language wherever it can appear: on the
 * Billing page after an upgrade link, and at the buttons that start a payment. The checkout itself
 * answers in English (lib/billing/checkout-flow). Synthetic data only.
 */

const h = vi.hoisted(() => ({ lang: "en" as "en" | "fr" | "es", toast: vi.fn() }));

vi.mock("server-only", () => ({}));
vi.mock("sonner", () => ({ toast: { error: h.toast } }));
vi.mock("@/lib/access/access", () => ({
  isDemoMode: () => false,
  requireRole: async () => ({
    userId: "u1", paid: false, trial: { status: "expired" }, profile: { primary_role: "trade" },
    organization: { id: "org-1", organization_type: "trade_company", status: "active", profile_status: "approved", country: "Canada" },
  }),
}));
vi.mock("@/lib/d1/staging-config", () => ({ isVpsLiveCustomerAuth: () => true }));
vi.mock("@/lib/d1/vps-billing-account", () => ({ readVpsBillingAccount: async () => null }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/entitlement/actions", () => ({ startTrialAction: vi.fn() }));
vi.mock("@/components/geo/use-visitor-market", () => ({ useVisitorMarket: () => "CA" }));
vi.mock("@/components/founding/market-text", () => ({ PriceSkeleton: () => null, useFoundingPriceLabel: () => "$499" }));
vi.mock("@/i18n/server", async () => {
  const { getDictionary } = await import("@/i18n/dictionaries");
  return {
    getLang: () => h.lang,
    getT: (ns: string) => (getDictionary(h.lang) as unknown as Record<string, unknown>)[ns],
    setLangFrom: async () => h.lang,
  };
});

import BillingPage from "@/app/[lang]/dashboard/billing/page";
import { ActivateButton } from "@/components/dashboard/billing-actions";
import { FoundingBuyButton } from "@/components/founding/buy-button";
import { I18nProvider } from "@/i18n/provider";
import { clientMessages, getDictionary } from "@/i18n/dictionaries";

const show = (node: React.ReactNode) => render(<I18nProvider lang={h.lang} messages={clientMessages(h.lang)}>{node}</I18nProvider>);
const answer = (body: object) => vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(body), { status: 409 })));
const refused = { error: "The server's English sentence.", reason: "company_unavailable" };

beforeEach(() => h.toast.mockReset());
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe.each(["en", "fr", "es"] as const)("a plan that can't start for this company (%s)", (lang) => {
  beforeEach(() => void (h.lang = lang));

  it("the Billing page says so after an upgrade link", async () => {
    show(await BillingPage({ params: Promise.resolve({ lang }), searchParams: Promise.resolve({ plan: "pro", interval: "annual", checkout: "company" }) }));
    const words = getDictionary(lang).dashClient.billing.company;
    expect(words).toContain("info@pmrfp.com");
    expect(screen.getByRole("alert").textContent).toBe(words);
  });

  it("so does the button that starts the plan", async () => {
    answer(refused);
    show(<ActivateButton />);
    fireEvent.click(screen.getByRole("button"));
    const words = getDictionary(lang).dashClient.billing.company;
    expect(words).toContain("info@pmrfp.com");
    await waitFor(() => expect(h.toast).toHaveBeenCalledExactlyOnceWith(words));
  });

  it("and the Founding 500 button", async () => {
    answer(refused);
    show(<FoundingBuyButton />);
    fireEvent.click(screen.getByRole("button"));
    const words = getDictionary(lang).foundingClient.company;
    expect(words).toContain("info@pmrfp.com");
    expect(await screen.findByText(words)).toBeTruthy();
  });
});

describe("every other refusal", () => {
  it("is still shown as the checkout worded it", async () => {
    h.lang = "en";
    answer({ error: "That plan isn't available yet." });
    show(<><ActivateButton /><FoundingBuyButton /></>);
    for (const button of screen.getAllByRole("button")) fireEvent.click(button);
    await waitFor(() => expect(h.toast).toHaveBeenCalledExactlyOnceWith("That plan isn't available yet."));
    expect(await screen.findByText("That plan isn't available yet.")).toBeTruthy();
  });
});
