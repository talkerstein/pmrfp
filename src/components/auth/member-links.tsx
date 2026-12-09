"use client";

import type { ReactNode } from "react";
import { useMe } from "@/lib/auth/me-client";

/** A signed-in member's own pages, where "Join free" and "Start Trade Pro" send them instead. */
export const MEMBER_DASHBOARD_PATH = "/dashboard";
export const MEMBER_BILLING_PATH = "/dashboard/billing";

/**
 * On a page built once for everyone (/pricing), the sign-up buttons are drawn
 * for a visitor. Once /api/me answers, a signed-in member gets their dashboard
 * instead of "Join free", and a Trade Pro member gets their plan instead of
 * "Start Trade Pro" (which led into a second checkout). Dec 8, 2026.
 */
export function JoinOrDashboard({ href, className, children, dashboardLabel, dashboardHref }: { href: string; className?: string; children: ReactNode; dashboardLabel: string; dashboardHref: string }) {
  const me = useMe();
  return me?.signedIn ? <a href={dashboardHref} className={className}>{dashboardLabel}</a> : <a href={href} className={className}>{children}</a>;
}

export function ProOrBilling({ href, className, children, billingLabel, billingHref }: { href: string; className?: string; children: ReactNode; billingLabel: string; billingHref: string }) {
  const me = useMe();
  return me?.pro ? <a href={billingHref} className={className}>{billingLabel}</a> : <a href={href} className={className}>{children}</a>;
}

/** Renders its children only for a visitor who isn't signed in. */
export function SignedOutOnly({ children }: { children: ReactNode }) {
  const me = useMe();
  return me?.signedIn ? null : <>{children}</>;
}
