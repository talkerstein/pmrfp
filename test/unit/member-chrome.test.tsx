// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";

/**
 * Found live Dec 8, 2026, signed in as a Trade Pro member: Hiring, Marketplace
 * and the RFP writer (the older header) said "Sign in / Join PMRFP" for good,
 * because that header asked the browser's Supabase session, which the live
 * server never sets; /pricing offered "Join free" and "Start Trade Pro" (a
 * second checkout). Both now ask /api/me once (lib/auth/me-client).
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {}, push: () => {} }),
  usePathname: () => "/jobs/manage",
  useParams: () => ({}),
  useSearchParams: () => new URLSearchParams(),
}));

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { V3Header } from "@/components/home-v3/chrome";
import { SiteHeader } from "@/components/site-header";
import { chromeMessages } from "@/components/home-v3/chrome-shared";
import { PricingPlans } from "@/components/v3-pages/pricing-plans";
import { I18nProvider } from "@/i18n/provider";
import { clientMessages, getDictionary } from "@/i18n/dictionaries";
import { resetMeForTests } from "@/lib/auth/me-client";

function answer(body: object) {
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    if (String(url).includes("/api/me")) return new Response(JSON.stringify(body), { status: 200 });
    return new Response("{}", { status: 200 });
  }));
}

beforeEach(() => resetMeForTests());
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const wrap = (ui: React.ReactNode) => render(<I18nProvider lang="en" messages={clientMessages("en")}>{ui}</I18nProvider>);
const header = () => wrap(<V3Header t={chromeMessages(getDictionary("en").homeV3)} lang="en" foundingLeft={null} />);
const plans = () => wrap(<PricingPlans t={getDictionary("en").v3Pages.pricing.plans} lang="en" proMonthly show={[0, 1, 2]} />);
const linkTexts = () => screen.getAllByRole("link").map((a) => a.textContent?.trim() ?? "");

describe("the older header (Hiring, Marketplace, RFP writer)", () => {
  it("signed out: Sign in and Join free, as before", async () => {
    answer({ signedIn: false });
    header();
    await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalled());
    expect(linkTexts()).toContain("Sign in");
    expect(linkTexts().some((t) => /Join free/.test(t))).toBe(true);
  });

  it("a member: Account, and no Join free", async () => {
    answer({ signedIn: true, pro: true, visitor: false });
    header();
    await waitFor(() => expect(linkTexts()).toContain("Account"));
    expect(linkTexts()).not.toContain("Sign in");
    expect(linkTexts().some((t) => /Join free/.test(t))).toBe(false);
  });

  it("a just-looking account keeps List your business", async () => {
    answer({ signedIn: true, pro: false, visitor: true });
    header();
    await waitFor(() => expect(linkTexts()).toContain("List your business"));
  });
});

describe("the pricing cards", () => {
  it("signed out: the sign-up buttons", async () => {
    answer({ signedIn: false });
    plans();
    await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalled());
    expect(linkTexts().some((t) => /Manage my plan|My dashboard/.test(t))).toBe(false);
  });

  it("a Trade Pro member: their plan on the paid cards, their dashboard on Free, no sign-up link", async () => {
    answer({ signedIn: true, pro: true });
    plans();
    await waitFor(() => expect(linkTexts().filter((t) => /Manage my plan/.test(t))).toHaveLength(2));
    expect(linkTexts().some((t) => /My dashboard/.test(t))).toBe(true);
    for (const a of screen.getAllByRole("link")) expect(a.getAttribute("href") ?? "").not.toMatch(/sign-up/);
  });

  it("a free member: their dashboard on Free, still able to start Trade Pro", async () => {
    answer({ signedIn: true, pro: false });
    plans();
    await waitFor(() => expect(linkTexts().some((t) => /My dashboard/.test(t))).toBe(true));
    expect(linkTexts().some((t) => /Manage my plan/.test(t))).toBe(false);
  });
});

/**
 * Dec 9, signed in as Trade Pro: the marketing pages (Hiring, Marketplace, RFP
 * writer, Trades, ~30 more) use a third header, SiteHeader, which had no
 * signed-in state at all; /pricing's "What you get" section still linked
 * Pro members to sign-up.
 */
describe("the marketing-page header (SiteHeader)", () => {
  const site = () => wrap(<SiteHeader />);

  it("signed out: Sign In and Join PMRFP, as before", async () => {
    answer({ signedIn: false });
    site();
    await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalled());
    expect(linkTexts()).toContain("Sign In");
    expect(linkTexts()).toContain("Join PMRFP");
  });

  it("a member: Account to their account page, no Sign In or Join", async () => {
    answer({ signedIn: true, pro: true });
    site();
    await waitFor(() => expect(linkTexts()).toContain("Account"));
    expect(linkTexts()).not.toContain("Sign In");
    expect(linkTexts()).not.toContain("Join PMRFP");
    expect(screen.getByRole("link", { name: "Account" }).getAttribute("href")).toMatch(/\/platform\/account$/);
  });

  it("a just-looking account: List your business", async () => {
    answer({ signedIn: true, visitor: true });
    site();
    await waitFor(() => expect(linkTexts()).toContain("List your business"));
  });
});

it("/pricing has no Trade Pro sign-up link a member can see: every proHref link goes through ProOrBilling", () => {
  const page = readFileSync(join(process.cwd(), "src", "app", "[lang]", "(v3)", "pricing", "page.tsx"), "utf8");
  expect(page).not.toMatch(/<a href=\{proHref\}/);
});
