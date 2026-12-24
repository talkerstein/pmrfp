// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

/**
 * "Billing, receipts and cancel" on the Account page opens this second billing
 * page. It only knows paid or not, so a member whose card failed, or whose plan
 * had ended, read "Free listing. No payment on file." with no way to their card
 * or receipts. Anyone Stripe has billed goes to the full Billing page instead.
 * Synthetic data only.
 */

const h = vi.hoisted(() => ({
  lang: "en" as "en" | "fr",
  role: "trade",
  row: null as Record<string, unknown> | null,
}));

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  redirect: (to: string) => { throw new Error(`REDIRECT ${to}`); },
}));
vi.mock("@/lib/access/access", () => ({
  getSession: async () => {
    const paid = h.row?.status === "active";
    return { userId: "u1", paid, hasTradeAccess: paid, profile: { primary_role: h.role }, organization: { id: "org-1" } };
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

beforeEach(() => Object.assign(h, { lang: "en", role: "trade", row: null }));
afterEach(cleanup);

describe("the billing page behind the Account link", () => {
  it.each(["past_due", "unpaid", "canceled"])("sends a member whose plan is %s to the page that knows about it", async (status) => {
    h.row = plan(status);
    expect(await visit()).toBe("REDIRECT /dashboard/billing");
    h.lang = "fr";
    expect(await visit()).toBe("REDIRECT /fr/dashboard/billing");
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

  it("a property manager still reads that managers never pay", async () => {
    h.role = "property_manager";
    h.row = plan("past_due");
    expect(await visit()).toContain(getDictionary("en").platformMoney.billing.notSeller);
  });
});
