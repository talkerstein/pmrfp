"use client";

import { VISITOR_UPGRADE_PATH } from "@/lib/auth/visitor-upgrade";
import type { Me } from "@/lib/auth/me-client";

/** Where a signed-in member's "Account" link goes (the platform header uses the same). */
export const MEMBER_ACCOUNT_PATH = "/platform/account";

/**
 * The header's account link. Signed out (or until /api/me answers) it's
 * "Sign in". A signed-in member gets "Account"; a signed-in "just looking"
 * (visitor) account gets "List your business", so it can switch to a free
 * listing any time. `me` comes from lib/auth/me-client, read once by the header.
 */
export function V3AccountLink({ L, me, signIn, account, listBusiness }: { L: (p: string) => string; me: Me | null; signIn: { href: string; label: string }; account: string; listBusiness: string }) {
  if (me?.visitor) return <a href={L(VISITOR_UPGRADE_PATH)}>{listBusiness}</a>;
  if (me?.signedIn) return <a href={L(MEMBER_ACCOUNT_PATH)}>{account}</a>;
  return <a href={L(signIn.href)}>{signIn.label}</a>;
}
