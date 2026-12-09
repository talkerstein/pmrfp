// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

/**
 * Opening a sign-up link that no longer works, as the person sees it: the
 * password form gives way to why the link is dead and one button for a new
 * link, which carries the old link (from the address fragment) and nothing
 * else: no address to type. Server actions are stubs; their own tests are in
 * signup-link-expiry.test.ts. Synthetic data only.
 */

const TOKEN = "c".repeat(64);
const NEXT = "/rfps/roof-repair-toronto";

const h = vi.hoisted(() => ({ reset: vi.fn(), relink: vi.fn() }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
  useParams: () => ({}),
  usePathname: () => "/reset-password",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a>,
}));
vi.mock("@/lib/auth/actions", () => ({
  forgotPasswordAction: async () => ({}),
  finishNativeSignInLink: async () => ({}),
  relinkSignupAction: h.relink,
  resetPasswordAction: h.reset,
  signInAction: async () => ({}),
  signInLinkAction: async () => ({}),
  signUpAction: async () => ({}),
}));
vi.mock("@/lib/d1/staging-turnstile", () => ({
  accountRecoveryTurnstileAction: async () => ({}),
  customerLoginLinkTurnstileAction: async () => ({}),
}));

import { ResetPasswordForm } from "@/components/forms/auth-forms";
import { I18nProvider } from "@/i18n/provider";
import { clientMessages, getDictionary } from "@/i18n/dictionaries";
import type { Locale } from "@/i18n/config";

const DEAD = "This link no longer works. Sign-up links work for 15 minutes, and only the newest one works.";

function open(lang: Locale = "en", signup = true) {
  window.history.replaceState(null, "", `/reset-password?flow=signup#${TOKEN}`);
  return render(
    <I18nProvider lang={lang} messages={clientMessages(lang)}>
      <ResetPasswordForm native signup={signup} next={NEXT} />
    </I18nProvider>,
  );
}

async function choosePassword(lang: Locale = "en") {
  const t = getDictionary(lang).auth.forms;
  fireEvent.change(await screen.findByLabelText(t.newPassword), { target: { value: "longenough1" } });
  fireEvent.change(screen.getByLabelText(t.confirmPassword), { target: { value: "longenough1" } });
  const button = screen.getByRole("button", { name: t.createAccount });
  await waitFor(() => expect((button as HTMLButtonElement).disabled).toBe(false));
  fireEvent.submit(button.closest("form")!);
}

const sentFields = (mock: typeof h.relink) => Object.fromEntries((mock.mock.calls[0][1] as FormData).entries());

beforeEach(() => {
  h.reset.mockReset();
  h.relink.mockReset();
});
afterEach(cleanup);

describe("a sign-up link that no longer works", () => {
  it("swaps the password form for why, and one button for a new link that carries only the old link", async () => {
    h.reset.mockResolvedValueOnce({ error: DEAD, linkExpired: true });
    h.relink.mockResolvedValueOnce({ success: "A new link is on its way to your email. Open the newest one: it works for 15 minutes." });
    open();
    await choosePassword();
    expect(await screen.findByText(DEAD)).toBeTruthy();
    expect(screen.getByTestId("signup-link-renewal")).toBeTruthy();
    expect(screen.queryByLabelText(getDictionary("en").auth.forms.newPassword)).toBeNull();
    // Signing in stays one tap away, keeping where they were headed.
    expect(screen.getByRole("link", { name: "Sign in" }).getAttribute("href")).toBe(`/sign-in?next=${encodeURIComponent(NEXT)}`);

    fireEvent.submit(screen.getByRole("button", { name: "Send me a new link" }).closest("form")!);
    expect(await screen.findByText(/A new link is on its way/)).toBeTruthy();
    expect(sentFields(h.relink)).toEqual({ lang: "en", resetToken: TOKEN, next: NEXT });
    // Sent: no second button to tap.
    expect(screen.queryByRole("button", { name: "Send me a new link" })).toBeNull();
  });

  it("when the link can't be renewed, says why and offers signing up again", async () => {
    const failed = getDictionary("en").auth.actions.newLinkFailed;
    h.reset.mockResolvedValueOnce({ error: DEAD, linkExpired: true });
    h.relink.mockResolvedValueOnce({ error: failed });
    open();
    await choosePassword();
    fireEvent.submit((await screen.findByRole("button", { name: "Send me a new link" })).closest("form")!);
    expect(await screen.findByText(failed)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Sign up again" }).getAttribute("href")).toBe(`/sign-up?next=${encodeURIComponent(NEXT)}`);
  });

  it.each(["fr", "es"] as const)("speaks %s", async (lang) => {
    const t = getDictionary(lang).auth.forms;
    h.reset.mockResolvedValueOnce({ error: "x", linkExpired: true });
    open(lang);
    await choosePassword(lang);
    expect(await screen.findByRole("button", { name: t.sendNewLink })).toBeTruthy();
  });

  it("other errors keep the password form, and a password reset never shows the new-link screen", async () => {
    h.reset.mockResolvedValueOnce({ error: "Please check your details." });
    open();
    await choosePassword();
    expect(await screen.findByText("Please check your details.")).toBeTruthy();
    expect(screen.queryByTestId("signup-link-renewal")).toBeNull();
    cleanup();

    h.reset.mockResolvedValueOnce({ error: DEAD, linkExpired: true });
    open("en", false);
    const t = getDictionary("en").auth.forms;
    fireEvent.change(await screen.findByLabelText(t.newPassword), { target: { value: "longenough1" } });
    fireEvent.change(screen.getByLabelText(t.confirmPassword), { target: { value: "longenough1" } });
    fireEvent.submit(screen.getByRole("button", { name: t.updatePassword }).closest("form")!);
    expect(await screen.findByText(DEAD)).toBeTruthy();
    expect(screen.queryByTestId("signup-link-renewal")).toBeNull();
  });
});
