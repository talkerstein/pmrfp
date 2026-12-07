import "server-only";
import { cookies } from "next/headers";
import { SIGNUP_LINK_MINUTES } from "@/lib/auth/signup-link-expiry";

/**
 * The "check your email" page says where the sign-up link went and can send
 * it again. The address travels in a short-lived cookie that only our server
 * reads (set by the sign-up action), never in the page address: an address in
 * a URL ends up in browser history, analytics and shared links. Links made
 * before this change still carry ?email=; the page reads it and never puts it
 * back in a link.
 */
export const CHECK_EMAIL_COOKIE = "__Host-pmrfp-check-email";
/** As long as the emailed link stays good. */
export const CHECK_EMAIL_MAX_AGE = SIGNUP_LINK_MINUTES * 60;

const ADDRESS = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** A plausible email address, or null (junk in a cookie or an old link is ignored). */
export function checkEmailAddress(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const email = value.trim();
  return email.length <= 254 && ADDRESS.test(email) ? email : null;
}

export interface CheckEmailPage {
  role: string;
  method: "link" | "password";
  plan?: "pro" | null;
  next?: string | null;
}

/**
 * Remembers the address for the check-email page (this browser, 15 minutes)
 * and returns the page's address, which carries only role, method, plan and
 * return path. Server actions only: they are the only place cookies can be set.
 */
export async function checkEmailPath(email: string, page: CheckEmailPage): Promise<string> {
  (await cookies()).set(CHECK_EMAIL_COOKIE, email, {
    path: "/", httpOnly: true, secure: true, sameSite: "lax", maxAge: CHECK_EMAIL_MAX_AGE,
  });
  const query = new URLSearchParams({ role: page.role, method: page.method });
  if (page.plan) query.set("plan", page.plan);
  if (page.next) query.set("next", page.next);
  return `/check-email?${query}`;
}

/** The address to show: this browser's cookie, else an older link's ?email=. */
export async function checkEmailAddressFor(fromOldLink: unknown): Promise<string | null> {
  const saved = (await cookies()).get(CHECK_EMAIL_COOKIE)?.value;
  return checkEmailAddress(saved) ?? checkEmailAddress(fromOldLink);
}
