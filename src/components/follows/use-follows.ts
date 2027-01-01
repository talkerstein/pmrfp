"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { fetchMe } from "@/lib/auth/me-client";

/**
 * The signed-in person's follows, for the Follow buttons on public (cached)
 * pages. A page doesn't know who's looking, so the browser asks
 * /api/follows once, and only once /api/me says someone is signed in (the
 * page's header asks that anyway): a visitor's browser never asks for follows.
 */

export interface FollowUsageView {
  used: number;
  limit: number | null;
  left: number | null;
  full: boolean;
}

export interface FollowState {
  /** null until known. */
  signedIn: boolean | null;
  canFollow: boolean;
  keys: ReadonlySet<string>;
  usage: FollowUsageView | null;
  unavailable?: boolean;
}

export type ToggleResult = "followed" | "unfollowed" | "limit" | "sign-up" | "role" | "unavailable" | "error";

const INITIAL: FollowState = { signedIn: null, canFollow: false, keys: new Set(), usage: null };
const SIGNED_OUT: FollowState = { ...INITIAL, signedIn: false };
/** Signed in, but their follows could not be read: a tap still goes to the server, which has the last word. */
const UNREAD: FollowState = { ...INITIAL, signedIn: true, canFollow: true, unavailable: true };

async function loadFollows(buyerKey?: string): Promise<FollowState> {
  if (!(await fetchMe()).signedIn) return SIGNED_OUT;
  try {
    const r = await fetch(`/api/follows${buyerKey ? `?buyer=${encodeURIComponent(buyerKey)}` : ""}`, { credentials: "same-origin", cache: "no-store" });
    if (!r.ok) return UNREAD;
    const j = (await r.json()) as { signedIn?: boolean; canFollow?: boolean; keys?: string[]; usage?: FollowUsageView; unavailable?: boolean };
    return {
      signedIn: Boolean(j.signedIn),
      canFollow: Boolean(j.canFollow),
      keys: new Set(j.keys ?? []),
      usage: j.usage ?? null,
      unavailable: j.unavailable,
    };
  } catch {
    return UNREAD;
  }
}

export function useFollows(buyerKey?: string) {
  const [state, setState] = useState<FollowState>(INITIAL);
  const loading = useRef<Promise<FollowState> | null>(null);

  useEffect(() => {
    let live = true;
    const load = loadFollows(buyerKey);
    loading.current = load;
    void load.then((s) => live && setState(s));
    return () => {
      live = false;
    };
  }, [buyerKey]);

  /** The state once it is known, for a click that came before the answer. */
  const ready = useCallback(async (): Promise<FollowState> => (loading.current ? await loading.current : SIGNED_OUT), []);

  const toggle = useCallback(async (key: string, follow: boolean): Promise<ToggleResult> => {
    let res: Response;
    try {
      res = await fetch("/api/follows", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ buyer: key, action: follow ? "follow" : "unfollow" }),
      });
    } catch {
      return "error";
    }
    const j = (await res.json().catch(() => ({}))) as { usage?: FollowUsageView; reason?: string; demo?: boolean };
    if (res.status === 401) return "sign-up";
    if (res.status === 403) return "role";
    if (res.status === 503) return "unavailable";
    if (res.status === 409 || j.reason === "limit") {
      if (j.usage) setState((s) => ({ ...s, usage: j.usage! }));
      return "limit";
    }
    if (!res.ok) return "error";
    setState((s) => {
      const keys = new Set(s.keys);
      if (follow) keys.add(key);
      else keys.delete(key);
      return { ...s, keys, usage: j.usage ?? s.usage };
    });
    return follow ? "followed" : "unfollowed";
  }, []);

  return { state, toggle, ready };
}
