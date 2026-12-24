// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

/**
 * The buttons that lead to Stripe. Its page takes a moment to load, and the
 * button went back to normal meanwhile, as if nothing had happened. So people
 * pressed again, and a press on the other plan closed the payment page the
 * browser was on its way to. Synthetic data only.
 */

vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));

import { ActivateButton } from "@/components/dashboard/billing-actions";
import { I18nProvider } from "@/i18n/provider";
import { clientMessages } from "@/i18n/dictionaries";
import type { Locale } from "@/i18n/config";

const STRIPE = "https://checkout.stripe.com/c/pay/cs_1";
const place = { href: "" };
const fetched = vi.fn();
const answer = (body: object, status = 200) => fetched.mockImplementation(async () => new Response(JSON.stringify(body), { status }));
const show = (lang: Locale = "en") => render(
  <I18nProvider lang={lang} messages={clientMessages(lang)}><ActivateButton label="Yearly" /><ActivateButton label="Monthly" interval="monthly" /></I18nProvider>,
);
const seconds = (n: number) => act(() => vi.advanceTimersByTimeAsync(n * 1000));
const press = async (name: string) => { fireEvent.click(screen.getByRole("button", { name })); await seconds(0.1); };
/** The browser shows our page: for the first time, once it has loaded, or brought back as it was left. */
const shown = ({ fromMemory }: { fromMemory: boolean }) =>
  act(async () => void window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: fromMemory })));
const labels = () => screen.getAllByRole("button").map((b) => b.textContent);
const waiting = clientMessages("en").dashClient.billing.redirecting;

beforeEach(() => {
  vi.useFakeTimers();
  place.href = "";
  fetched.mockReset();
  answer({ url: STRIPE });
  vi.stubGlobal("location", place);
  vi.stubGlobal("fetch", fetched);
});
afterEach(async () => {
  await seconds(60); // no press of one test may hold up the next
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("after a pay button was pressed", () => {
  it("it says so until the browser has left, and the other plan can't be pressed meanwhile", async () => {
    show();
    await press("Yearly");
    expect(place.href).toBe(STRIPE);
    expect(labels()).toEqual([waiting, "Monthly"]);
    await press("Monthly");
    expect(fetched).toHaveBeenCalledTimes(1);
  });

  it("the buttons work again for someone who comes back from Stripe, and the next press counts in full", async () => {
    show();
    await press("Yearly");
    await shown({ fromMemory: true });
    expect(labels()).toEqual(["Yearly", "Monthly"]);
    await seconds(8);
    await press("Monthly");
    expect(fetched).toHaveBeenCalledTimes(2);
    await seconds(8);
    await press("Yearly");
    expect(fetched).toHaveBeenCalledTimes(2);
  });

  it("a slow connection doesn't free them: neither our own page finishing late, nor Stripe taking its time", async () => {
    show();
    await press("Yearly");
    await shown({ fromMemory: false });
    await seconds(8);
    expect(labels()).toEqual([waiting, "Monthly"]);
  });

  it("and for someone who stopped the page before Stripe came up", async () => {
    show();
    await press("Yearly");
    await seconds(10);
    expect(labels()).toEqual(["Yearly", "Monthly"]);
    await press("Monthly");
    expect(fetched).toHaveBeenCalledTimes(2);
  });

  it.each([["the answer is no", () => answer({ error: "No." }, 409)], ["the connection drops", () => fetched.mockRejectedValue(new Error("offline"))]])(
    "they work again at once when %s", async (_, trouble) => {
      trouble();
      show();
      await press("Yearly");
      expect(labels()).toEqual(["Yearly", "Monthly"]);
      await press("Monthly");
      expect(fetched).toHaveBeenCalledTimes(2);
      expect(place.href).toBe("");
    });

  it.each([["en", "/dashboard/billing"], ["fr", "/fr/dashboard/billing"], ["es", "/es/dashboard/billing"]] as const)(
    "an answer that leads to Billing keeps the language (%s)", async (lang, path) => {
      answer({ url: "/dashboard/billing" });
      show(lang);
      await press("Yearly");
      expect(place.href).toBe(path);
    });
});
