import "server-only";
import { cookies } from "next/headers";
import { vpsAppDatabase } from "@/lib/d1/http-binding";
import { isVpsLiveCustomerAuth } from "@/lib/d1/staging-config";
import type { D1Binding } from "@/lib/d1/contracts";
import { creditReferral, type CreditResult } from "./store";
import { parseRefCookie, REF_COOKIE, type RefCookie } from "./rules";

/** The referral cookie as the sign-up form should pass it on (read in a server action). */
export async function referralCookieValue(): Promise<string | null> {
  try {
    const v = (await cookies()).get(REF_COOKIE)?.value ?? null;
    return parseRefCookie(v) ? v : null;
  } catch {
    return null;
  }
}

/** The referral saved with the sign-up request (live server only), or null. */
export async function signupReferralValue(): Promise<unknown> {
  if (!isVpsLiveCustomerAuth()) return null;
  try {
    const prefs = await (await import("@/lib/d1/customer-staging-session")).customerStagingSignupPreferences();
    return prefs.ref ?? null;
  } catch {
    return null;
  }
}

/**
 * The referral a new account should be credited to: the cookie in this
 * browser, else the one saved with the sign-up (the email link may have been
 * opened on another device).
 */
export function pickReferral(cookieValue: string | null | undefined, signupRef: unknown): RefCookie | null {
  return parseRefCookie(cookieValue) ?? (typeof signupRef === "string" ? parseRefCookie(signupRef) : null);
}

/** Credit a just-made account. Safe to call on every onboarding visit: once per account, best-effort. */
export async function creditNewAccount(
  member: { userId: string; email: string },
  ref: RefCookie | null,
  db?: D1Binding,
): Promise<CreditResult | null> {
  if (!ref || (!db && !isVpsLiveCustomerAuth())) return null;
  try {
    const binding = db ?? vpsAppDatabase();
    const row = await binding.prepare("SELECT created_at FROM users_profile WHERE id=?").bind(member.userId).first<{ created_at: string }>();
    if (!row) return null;
    return await creditReferral({ ...member, createdAt: row.created_at }, ref.code, binding, { visitedAt: ref.at, source: ref.source });
  } catch {
    return null;
  }
}
