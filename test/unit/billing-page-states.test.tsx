// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

/**
 * What the Billing page tells a member when their plan is not simply "on".
 * Until Dec 24, 2026 a member whose card failed read "Free", was offered the
 * plan they already had (and even the free trial) and had no button to fix the
 * card; one who had asked to cancel still read "Renews"; and one whose plan had
 * ended could not reach their old receipts. Synthetic data only.
 */

type Row = Record<string, unknown> | null;
const h = vi.hoisted(() => ({
  lang: "en" as "en" | "fr" | "es",
  row: null as Record<string, unknown> | null,
  trial: "none" as "none" | "active" | "expired",
}));

vi.mock("server-only", () => ({}));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
vi.mock("next/navigation", async (original) => ({ ...(await original<typeof import("next/navigation")>()), useParams: () => ({ lang: h.lang }) }));
vi.mock("@/lib/access/access", () => ({
  isDemoMode: () => false,
  requireRole: async () => ({
    userId: "u1",
    paid: planIsOn(h.row),
    trial: h.trial === "active" ? { status: "active", startedAt: null, endsAt: TRIAL_ENDS, daysLeft: 9 } : { status: h.trial, startedAt: null, endsAt: null, daysLeft: 0 },
    profile: { primary_role: "trade" },
    organization: { id: "org-1", organization_type: "trade_company", status: "active", profile_status: "approved", country: "Canada" },
  }),
}));
vi.mock("@/lib/d1/staging-config", () => ({ isVpsLiveCustomerAuth: () => true }));
vi.mock("@/lib/d1/vps-billing-account", () => ({ readVpsBillingAccount: async () => h.row }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/entitlement/actions", () => ({ startTrialAction: vi.fn() }));
vi.mock("@/lib/badge/server", () => ({ getOrgBadgeStatus: async () => ({ install: { detected: true, domain: "sample.example" }, reward: { endsAt: TRIAL_ENDS } }) }));
vi.mock("@/i18n/server", async () => {
  const { getDictionary } = await import("@/i18n/dictionaries");
  return {
    getLang: () => h.lang,
    getT: (ns: string) => (getDictionary(h.lang) as unknown as Record<string, unknown>)[ns],
    setLangFrom: async () => h.lang,
  };
});

import BillingPage from "@/app/[lang]/dashboard/billing/page";
import { BadgeInstallCard } from "@/components/dashboard/badge-install-card";
import { PaymentFailedNotice } from "@/components/dashboard/plan-status";
import { TrialStatus } from "@/components/leads/trial";
import { planIsOn } from "@/lib/entitlement/plan-on";
import { I18nProvider } from "@/i18n/provider";
import { clientMessages, getDictionary } from "@/i18n/dictionaries";
import { fmt, formatDate, plural } from "@/i18n/format";

const TRIAL_ENDS = "2027-01-08T01:30:00.000Z"; // begun in the evening: 8:30 PM on January 7 in Toronto
const TRIAL_LAST_DAY = { en: "Jan 7, 2027", fr: "7 janv. 2027", es: "7 ene 2027" };
const MONTHLY = "price_fixture_monthly";
const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
const paying = {
  status: "active", current_period_end: "2027-01-24T15:00:00.000Z", amount: 29, currency: "CAD", updated_at: daysAgo(3),
  stripe_price_id: MONTHLY, stripe_customer_id: "cus_fixture", stripe_subscription_id: "sub_fixture", cancel_at_period_end: false,
};
const LONG = { month: "long", day: "numeric", year: "numeric" } as const;

async function show(row: Row, query: Record<string, string> = {}) {
  h.row = row;
  const page = await BillingPage({ params: Promise.resolve({ lang: h.lang }), searchParams: Promise.resolve(query) });
  render(<I18nProvider lang={h.lang} messages={clientMessages(h.lang)}>{page}</I18nProvider>);
  const words = getDictionary(h.lang);
  return { t: words.dash.billing, client: words.dashClient.billing, trial: words.trialFirst.cta.start, text: document.body.textContent ?? "" };
}
/** The button opens Stripe's own page (card, receipts, cancel), never a new checkout. It says which language to come back in. */
async function opensStripe(name: string) {
  const fetched = vi.fn(async () => new Response(JSON.stringify({}), { status: 400 }));
  vi.stubGlobal("fetch", fetched);
  fireEvent.click(screen.getByRole("button", { name }));
  await waitFor(() => expect(fetched).toHaveBeenCalledExactlyOnceWith("/api/stripe/portal", expect.objectContaining({ method: "POST", body: JSON.stringify({ lang: h.lang }) })));
}
const buttons = () => screen.getAllByRole("button").map((b) => b.textContent);

beforeEach(() => {
  vi.stubEnv("STRIPE_PRICE_TRADE_PRO_MONTHLY", MONTHLY);
  h.trial = "none";
});
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe.each(["en", "fr", "es"] as const)("the Billing page (%s)", (lang) => {
  beforeEach(() => void (h.lang = lang));

  it.each([
    ["past_due", 3, "failedStillOn"], ["past_due", 40, "failedBody"], ["unpaid", 3, "failedBody"],
  ] as const)("a failed card (%s for %i days): their plan by name, whether it is still on, and one button to fix it", async (status, days, body) => {
    const { t, text } = await show({ ...paying, status, updated_at: daysAgo(days) });
    expect(text).toContain(t.plans.proMonthly);
    expect(screen.getByRole("alert").textContent).toBe(`${t.failedHead} ${fmt(t[body], { name: t.plans.pro })}`);
    expect(buttons()).toEqual([t.fixPayment]);
    await opensStripe(t.fixPayment);
  });

  it("the dashboard says it too, with a way to Billing", () => {
    render(<I18nProvider lang={lang} messages={clientMessages(lang)}>{PaymentFailedNotice({ href: "/dashboard/billing" })}</I18nProvider>);
    const t = getDictionary(lang).dash.billing;
    expect(screen.getByRole("status").textContent).toBe(`${t.failedHead} ${t.fixPayment}`);
    expect(screen.getByRole("link", { name: t.fixPayment }).getAttribute("href")).toBe(`${lang === "en" ? "" : `/${lang}`}/dashboard/billing`);
  });

  it("a failed card is never sold the plan again, offered the trial, or told it renews", async () => {
    const { t, text, trial } = await show({ ...paying, status: "past_due" }, { plan: "pro", interval: "annual", checkout: "failed" });
    expect(buttons()).toEqual([t.fixPayment]);
    // The last one says access runs to the end of the billing period, which nobody has paid for.
    for (const wrong of [t.free, t.freeBody, t.renews, t.activateAnnual, t.startMonthly, t.trialHead, trial, t.checkoutFailed, t.guaranteeNote]) {
      expect(text, wrong).not.toContain(wrong);
    }
  });

  it("someone who asked to cancel reads when the plan ends, not that it renews", async () => {
    const { t, client, text } = await show({ ...paying, cancel_at_period_end: true });
    const date = formatDate(paying.current_period_end, lang, LONG);
    expect(text).toContain(`${t.ends} ${date}`);
    expect(text).toContain(fmt(t.endsNote, { name: t.plans.pro, manage: client.manage }));
    expect(text).not.toContain(`${t.renews} ${date}`);
    // Not sold a bigger plan or a yearly one on the way out: Stripe would still end it that day.
    expect(buttons()).toEqual([client.manage]);
    expect(text).not.toContain(t.featuredNote);
    expect(text).not.toContain(t.switchAnnual.split("{n}")[0]);
    await opensStripe(client.manage);
  });

  it("a failed card on a plan they cancelled: that it won't renew, and no date nobody has paid up to", async () => {
    const { t, text } = await show({ ...paying, status: "past_due", cancel_at_period_end: true });
    expect(screen.getByRole("alert").textContent).toBe(`${t.failedHead} ${fmt(t.failedStillOn, { name: t.plans.pro })} ${t.failedCanceled}`);
    expect(text).not.toContain(formatDate(paying.current_period_end, lang, LONG));
    expect(buttons()).toEqual([t.fixPayment]);
  });

  it("on the free trial after a plan ended: the trial they have, not \"Free\", and their receipts", async () => {
    h.trial = "active";
    const { t, text } = await show({ ...paying, status: "canceled" });
    const trial = getDictionary(lang).leads.trial;
    const words = `${plural(9, trial.active)}${fmt(trial.activeBody, { date: TRIAL_LAST_DAY[lang] })}`;
    expect(text).toContain(words);
    expect(text).not.toContain(t.freeBody);
    expect(screen.getByRole("button", { name: t.receipts })).toBeTruthy();
    // The card on the dashboard says the same, to the day.
    cleanup();
    render(await TrialStatus({ trial: { status: "active", startedAt: null, endsAt: TRIAL_ENDS, daysLeft: 9 }, country: "CA" }));
    expect(document.body.textContent).toContain(words);
    // And the badge card, for a trial that was the thank-you for the badge.
    cleanup();
    render(await BadgeInstallCard({ org: { id: "org-1", slug: "sample", name: "Sample", website: "https://sample.example" }, lang, paid: false }));
    expect(document.body.textContent).toContain(formatDate("2027-01-07", lang, { month: "long", day: "numeric" }));
  });

  it("a plan that goes on still says when it renews", async () => {
    const { t, client, text } = await show(paying);
    expect(text).toContain(`${t.renews} ${formatDate(paying.current_period_end, lang, LONG)}`);
    expect(text).not.toContain(t.ends);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("button", { name: client.manage })).toBeTruthy();
    expect(screen.queryByRole("button", { name: t.receipts })).toBeNull();
  });

  it("a plan bought in the evening ends that day, not a day later", async () => {
    // 9 PM on January 24 in Toronto is already January 25 in UTC.
    const { t, text } = await show({ ...paying, cancel_at_period_end: true, current_period_end: "2027-01-25T02:00:00.000Z" });
    expect(text).toContain(`${t.ends} ${formatDate("2027-01-24", lang, LONG)}`);
  });

  it("after the plan ended: the free plan, the plans on sale, and the old receipts", async () => {
    const { t, text } = await show({ ...paying, status: "canceled" });
    expect(text).toContain(t.freeBody);
    expect(screen.getByRole("button", { name: t.activateAnnual })).toBeTruthy();
    await opensStripe(t.receipts);
  });

  it("someone who never paid is not pointed at receipts", async () => {
    const { t } = await show(null);
    expect(screen.getByRole("button", { name: t.activateAnnual })).toBeTruthy();
    expect(screen.queryByRole("button", { name: t.receipts })).toBeNull();
    cleanup();
    // A row without a Stripe customer (access given by hand, now ended).
    await show({ ...paying, status: "canceled", stripe_customer_id: null, stripe_subscription_id: null });
    expect(screen.queryByRole("button", { name: t.receipts })).toBeNull();
  });

  it("someone who paid and pressed again before it was on reads that it is switching on", async () => {
    const { t, text } = await show(null, { checkout: "paid" });
    expect(screen.getByRole("status").textContent).toBe(t.checkoutPaid);
    expect(text, "no \"Not ready to pay?\" right after paying").not.toContain(t.trialHead);
    cleanup();
    expect((await show(paying, { checkout: "paid" })).text).not.toContain(t.checkoutPaid);
  });

  it("back from paying for Founding 500: that it is switching on, instead of \"Free\" and a plan to buy", async () => {
    // Someone new, and someone whose monthly plan had ended before.
    for (const before of [null, { ...paying, status: "canceled" }]) {
      const { t } = await show(before, { founding: "1" });
      expect(screen.getByRole("status").textContent).toBe(t.checkoutPaid);
      cleanup();
    }
    // The same address from their history, after it was refunded.
    const { t, text } = await show({ ...paying, status: "canceled", stripe_subscription_id: "lifetime_cs_fixture" }, { founding: "1" });
    expect(text).not.toContain(t.checkoutPaid);
  });
});

// "En vedette est désactivé" and "Conserva Destacado" don't read as a plan's name.
it.each([
  ["fr", "Le forfait En vedette est désactivé jusqu'au paiement.", "Vous gardez le forfait En vedette jusque-là."],
  ["es", "El plan Destacado está desactivado hasta que se pague.", "Usted conserva el plan Destacado hasta entonces."],
] as const)("calls Featured a plan in a sentence (%s)", async (lang, off, kept) => {
  h.lang = lang;
  vi.stubEnv("STRIPE_PRICE_FEATURED_MONTHLY", "price_fixture_featured");
  const featured = { ...paying, stripe_price_id: "price_fixture_featured" };
  expect((await show({ ...featured, status: "unpaid" })).text).toContain(off);
  cleanup();
  expect((await show({ ...featured, cancel_at_period_end: true })).text).toContain(kept);
});

// The spot is only for a plan that is paid (workers/d1-api/stripe-subscription.ts), so it doesn't wait for the card.
it.each([
  ["en", "Trade Pro is still on for now.", "Your Featured spot is off until it's paid."],
  ["fr", "Le forfait Trade Pro est encore actif pour le moment.", "Votre place en vedette est désactivée jusqu'au paiement."],
  ["es", "El plan Trade Pro sigue activo por ahora.", "Su ubicación destacada está desactivada hasta que se pague."],
] as const)("a failed card on Featured (%s): Trade Pro stays on, the Featured spot doesn't", async (lang, on, spot) => {
  h.lang = lang;
  vi.stubEnv("STRIPE_PRICE_FEATURED_MONTHLY", "price_fixture_featured");
  const featured = { ...paying, status: "past_due", stripe_price_id: "price_fixture_featured" };
  const alert = async (row: Row) => {
    await show(row);
    const said = screen.getByRole("alert").textContent ?? "";
    cleanup();
    return said;
  };
  expect(await alert(featured)).toContain(on);
  expect((await alert(featured)).endsWith(` ${spot}`)).toBe(true);
  // A plan without a spot says nothing about one, and neither does a Featured plan that is off altogether.
  expect(await alert({ ...featured, stripe_price_id: MONTHLY })).not.toContain(spot);
  expect(await alert({ ...featured, status: "unpaid" })).not.toContain(spot);
});
