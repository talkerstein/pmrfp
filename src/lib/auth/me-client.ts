"use client";

import { useEffect, useState } from "react";

/**
 * Who is looking, for pages built once and served to everyone (no session on
 * the server). One /api/me request per page load, shared by every component
 * that asks: the header, the side menu, the pricing cards and buttons.
 *
 * This replaced the old header's browser Supabase session check, which is
 * always "signed out" on the live server (it signs in through its own
 * cookie): Dec 8, a Trade Pro member saw "Sign in / Join PMRFP" on Hiring,
 * Marketplace and the RFP writer, and "Join free / Start Trade Pro" on
 * /pricing.
 */
export interface Me {
  signedIn: boolean;
  /** Trade Pro access right now (SessionContext.hasTradeAccess: paying, or in a trial). */
  pro: boolean;
  /** A "just looking" account with no business listing yet. */
  visitor: boolean;
}

export const SIGNED_OUT: Me = { signedIn: false, pro: false, visitor: false };

export function parseMe(d: unknown): Me {
  const o = (d && typeof d === "object" ? d : {}) as Record<string, unknown>;
  const signedIn = o.signedIn === true;
  return { signedIn, pro: signedIn && o.pro === true, visitor: signedIn && o.visitor === true };
}

let mePromise: Promise<Me> | null = null;

export function fetchMe(): Promise<Me> {
  mePromise ??= fetch("/api/me", { credentials: "same-origin", cache: "no-store" })
    .then((r) => (r.ok ? r.json() : SIGNED_OUT))
    .then(parseMe)
    .catch(() => SIGNED_OUT);
  return mePromise;
}

/** Forget the shared answer, so the next component to ask gets a fresh one. */
export function forgetMe() {
  mePromise = null;
}

export const resetMeForTests = forgetMe;

/**
 * For screens where people sign in or out. Those finish without a full page
 * load, so the answer kept from before would still be the old one.
 */
export function useForgetMeOnLeave() {
  useEffect(() => forgetMe, []);
}

/** useForgetMeOnLeave for a server-rendered page or layout. Draws nothing. */
export function ForgetMeOnLeave() {
  useForgetMeOnLeave();
  return null;
}

/**
 * The viewer, or null until /api/me answers. Pass `known` when the page was
 * rendered for this visitor and already knows they are signed in.
 */
export function useMe(known?: Me | null): Me | null {
  const [me, setMe] = useState<Me | null>(known ?? null);
  useEffect(() => {
    if (known) return;
    let live = true;
    void fetchMe().then((v) => { if (live) setMe(v); });
    return () => { live = false; };
  }, [known]);
  return known ?? me;
}
