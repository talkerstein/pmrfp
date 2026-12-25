// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

/**
 * Realtor Pro is bought on the trusted trades page, and that page had no way
 * to change the card, see a receipt or cancel. When the card failed it offered
 * the plan again, which would have started a second one beside it. The Billing
 * page can't help: it is for trades and suppliers. Synthetic data only.
 */

const h = vi.hoisted(() => ({
  lang: "en" as "en" | "fr" | "es",
  type: "property_manager",
  row: null as Record<string, unknown> | null,
}));

vi.mock("server-only", () => ({}));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
vi.mock("@/lib/access/access", () => ({
  isDemoMode: () => false,
  requireRole: async () => ({ userId: "u1", profile: { primary_role: "real_estate_agent" }, organization: { id: "org-1", organization_type: h.type } }),
}));
vi.mock("@/lib/billing/current-subscription", () => ({ currentSubscription: async () => h.row }));
vi.mock("@/lib/stripe/server", () => ({ realtorPriceId: async () => "price_realtor" }));
vi.mock("@/lib/trusted/data", () => ({
  getMyTrustedList: async () => ({ ready: true, list: null, trades: [], savedIds: [] }),
  getMyTrustedIntros: async () => [],
  isRealtorPro: async () => h.row?.status === "active" || h.row?.status === "comped",
}));
vi.mock("@/components/trusted/trusted-editor", () => ({ ServiceLinks: () => null, ShareLink: () => null, TrustedPageForm: () => null, TrustedTradeList: () => null }));
vi.mock("@/i18n/server", async () => {
  const { getDictionary } = await import("@/i18n/dictionaries");
  return {
    getLang: () => h.lang,
    getT: (ns: string) => (getDictionary(h.lang) as unknown as Record<string, unknown>)[ns],
    setLangFrom: async () => h.lang,
  };
});

import TrustedTradesPage from "@/app/[lang]/pm-dashboard/saved-vendors/page";
import { I18nProvider } from "@/i18n/provider";
import { clientMessages, getDictionary } from "@/i18n/dictionaries";
import { fmt, formatDate } from "@/i18n/format";
import { PRICING } from "@/lib/site";

const paying = {
  status: "active", current_period_end: "2027-01-24T15:00:00.000Z", cancel_at_period_end: false,
  stripe_customer_id: "cus_fixture", stripe_subscription_id: "sub_fixture", stripe_price_id: "price_realtor",
};
const day = () => formatDate(paying.current_period_end, h.lang, { month: "long", day: "numeric", year: "numeric" });

async function show(row: Record<string, unknown> | null, query: { checkout?: string; upgraded?: string } = {}) {
  h.row = row;
  const page = await TrustedTradesPage({ params: Promise.resolve({ lang: h.lang }), searchParams: Promise.resolve(query) });
  render(<I18nProvider lang={h.lang} messages={clientMessages(h.lang)}>{page}</I18nProvider>);
  const words = getDictionary(h.lang);
  return {
    t: words.dash.billing, manage: words.dashClient.billing.manage, text: document.body.textContent ?? "",
    buy: fmt(words.pm.trusted.pro.start, { price: PRICING.realtorAnnual }),
  };
}
const buttons = () => screen.queryAllByRole("button").map((b) => b.textContent);
async function opensStripe(name: string) {
  const fetched = vi.fn(async () => new Response(JSON.stringify({}), { status: 400 }));
  vi.stubGlobal("fetch", fetched);
  fireEvent.click(screen.getByRole("button", { name }));
  await waitFor(() => expect(fetched).toHaveBeenCalledExactlyOnceWith("/api/stripe/portal", expect.objectContaining({ method: "POST", body: JSON.stringify({ lang: h.lang }) })));
}

afterEach(() => {
  h.type = "property_manager";
  cleanup();
  vi.unstubAllGlobals();
});

describe.each(["en", "fr", "es"] as const)("Realtor Pro on the trusted trades page (%s)", (lang) => {
  beforeEach(() => void (h.lang = lang));

  it("a paying member sees when it renews and can open Stripe's page", async () => {
    const { t, manage, text } = await show(paying);
    expect(text).toContain(`${t.renews} ${day()}`);
    expect(buttons()).toEqual([manage]);
    await opensStripe(manage);
  });

  it("someone who asked to cancel sees when it ends", async () => {
    const { t, manage, text } = await show({ ...paying, cancel_at_period_end: true });
    expect(text).toContain(`${t.ends} ${day()}`);
    expect(text).toContain(fmt(t.endsNote, { name: "Realtor Pro", manage }));
    expect(text).not.toContain(t.renews);
  });

  it.each(["past_due", "unpaid"])("a failed payment (%s) is said plainly, with the one button that fixes it and no second sale", async (status) => {
    const { t, text } = await show({ ...paying, status });
    expect(screen.getByRole("alert").textContent).toBe(`${t.failedHead} ${fmt(t.failedBody, { name: "Realtor Pro" })}`);
    expect(buttons()).toEqual([t.fixPayment]);
    expect(text).not.toContain(getDictionary(lang).pm.trusted.pro.title);
    await opensStripe(t.fixPayment);
  });

  it("a failed payment on a plan they cancelled: also the day it ends", async () => {
    const { t, text } = await show({ ...paying, status: "past_due", cancel_at_period_end: true });
    expect(text).toContain(`${t.ends} ${day()}`);
    expect(buttons()).toEqual([t.fixPayment]);
  });

  // A manager can belong to a trade company, whose plan is Trade Pro and is managed on Billing.
  it.each(["trade_company", "supplier"])("says nothing here about the plan of a %s they belong to", async (type) => {
    h.type = type;
    const { t, text } = await show({ ...paying, status: "past_due" });
    expect(text).not.toContain(t.failedHead);
    expect(buttons()).not.toContain(t.fixPayment);
  });

  it("after it ended: the offer again, and the old receipts", async () => {
    const { t, buy } = await show({ ...paying, status: "canceled" });
    expect(buttons()).toEqual([buy, t.receipts]);
    await opensStripe(t.receipts);
  });

  it("someone who never paid only sees the offer", async () => {
    const { buy } = await show(null);
    expect(buttons()).toEqual([buy]);
  });

  it("someone who paid and pressed again before it was on reads that it is switching on", async () => {
    const { t } = await show(null, { checkout: "paid" });
    expect(screen.getByRole("status").textContent).toBe(t.checkoutPaid);
    cleanup();
    expect((await show(paying, { checkout: "paid" })).text).not.toContain(t.checkoutPaid);
  });

  it("back from paying: that it is switching on, and that it is on once it is", async () => {
    const on = getDictionary(lang).pm.trusted.upgraded;
    const { t, text } = await show(null, { upgraded: "1" });
    expect(text).toContain(t.checkoutPaid);
    expect(text).not.toContain(on);
    cleanup();
    const later = await show(paying, { upgraded: "1" });
    expect(later.text).toContain(on);
    expect(later.text).not.toContain(t.checkoutPaid);
    // The same address from their history, long after the plan ended.
    cleanup();
    expect((await show({ ...paying, status: "canceled" }, { upgraded: "1" })).text).not.toContain(t.checkoutPaid);
  });
});
