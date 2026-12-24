// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

/**
 * "Billing, receipts and cancel" on the Account page opens this second billing
 * page. It only knows Trade Pro, on or off, so a member whose card failed, or
 * whose plan had ended, read "Free listing. No payment on file." with no way to
 * their card or receipts, and someone paying for Realtor Pro read that managers
 * never pay. Anyone Stripe has billed goes to the page their plan is managed on.
 * Synthetic data only.
 */

const h = vi.hoisted(() => ({
  lang: "en" as "en" | "fr",
  role: "trade",
  company: "trade_company",
  row: null as Record<string, unknown> | null,
}));

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  redirect: (to: string) => { throw new Error(`REDIRECT ${to}`); },
}));
vi.mock("@/lib/access/access", () => ({
  getSession: async () => {
    // "Paid" is Trade Pro access, also while Stripe retries a failed card. Realtor Pro never sets it.
    const paid = h.role === "trade" && (h.row?.status === "active" || h.row?.status === "past_due");
    return { userId: "u1", paid, hasTradeAccess: paid, profile: { primary_role: h.role }, organization: { id: "org-1", organization_type: h.company } };
  },
}));
vi.mock("@/lib/billing/current-subscription", () => ({ currentSubscription: async () => h.row }));
vi.mock("@/i18n/server", async () => {
  const { getDictionary } = await import("@/i18n/dictionaries");
  return {
    getLang: () => h.lang,
    getT: (ns: string) => (getDictionary(h.lang) as unknown as Record<string, unknown>)[ns],
    setLangFrom: async () => h.lang,
  };
});

import PlatformBillingPage from "@/app/[lang]/platform/billing/page";
import { I18nProvider } from "@/i18n/provider";
import { clientMessages, getDictionary } from "@/i18n/dictionaries";

const plan = (status: string) => ({ status, stripe_customer_id: "cus_fixture", stripe_subscription_id: "sub_fixture" });
/** Where the page sends them, or the words it shows. */
async function visit() {
  try {
    const page = await PlatformBillingPage({ params: Promise.resolve({ lang: h.lang }) });
    render(<I18nProvider lang={h.lang} messages={clientMessages(h.lang)}>{page}</I18nProvider>);
    return document.body.textContent ?? "";
  } catch (e) {
    return (e as Error).message;
  }
}

beforeEach(() => Object.assign(h, { lang: "en", role: "trade", company: "trade_company", row: null }));
afterEach(cleanup);

describe("the billing page behind the Account link", () => {
  it.each(["past_due", "unpaid", "canceled"])("sends a member whose plan is %s to the page that knows about it", async (status) => {
    h.row = plan(status);
    expect(await visit()).toBe("REDIRECT /dashboard/billing");
    h.lang = "fr";
    expect(await visit()).toBe("REDIRECT /fr/dashboard/billing");
  });

  it("sends a member who asked to cancel to the page that says when it ends, not to another cancel button", async () => {
    h.row = { ...plan("active"), cancel_at_period_end: true };
    expect(await visit()).toBe("REDIRECT /dashboard/billing");
  });

  it("stays as it was for a paying member and for a company that never paid", async () => {
    const t = getDictionary("en").platformMoney.billing;
    h.row = plan("active");
    expect(await visit()).toContain(t.proBody);
    expect(screen.getAllByRole("button", { name: t.manage }).length).toBeGreaterThan(0);
    cleanup();
    h.row = null;
    expect(await visit()).toContain(t.freeBody);
  });

  it.each(["property_manager", "real_estate_agent"])("sends someone (%s) who pays for Realtor Pro to the page it is managed on", async (role) => {
    h.role = role;
    h.company = "property_manager";
    for (const status of ["active", "past_due", "canceled"]) {
      h.row = plan(status);
      expect(await visit()).toBe("REDIRECT /pm-dashboard/saved-vendors");
    }
  });

  it("a property manager without a plan still reads that managers never pay", async () => {
    h.role = "property_manager";
    h.company = "property_manager";
    expect(await visit()).toContain(getDictionary("en").platformMoney.billing.notSeller);
  });

  it.each(["trade_company", "supplier"])("so does one who belongs to a %s: its plan is not theirs, and their own page says nothing about it", async (company) => {
    h.role = "property_manager";
    h.company = company;
    h.row = plan("past_due");
    expect(await visit()).toContain(getDictionary("en").platformMoney.billing.notSeller);
  });

  it.each(["admin", "visitor"])("keeps an account (%s) that may not open those pages here", async (role) => {
    h.role = role;
    h.row = plan("past_due");
    expect(await visit()).toContain(getDictionary("en").platformMoney.billing.h1);
  });
});
