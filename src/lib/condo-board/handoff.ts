/**
 * Condo board pilot → RFP writer: the board's draft scope, carried to
 * /rfp-writer in this browser tab only (sessionStorage, never the URL),
 * read once, and dropped after 30 minutes. It holds the scope text, the
 * city and the timing: never a price, a vendor's name or the board's notes
 * (the scope text comes from draftScope, which leaves those out).
 */

export const HANDOFF_KEY = "pmrfp:condo-scope";
export const HANDOFF_TTL_MS = 30 * 60 * 1000;
/** The writer's description limit (lib/rfp-writer/schema). */
export const MAX_SCOPE = 1500;

export const CLEANING_TRADE = "cleaning-janitorial";
export const CLEANING_TEMPLATE = "janitorial-annual-contract";

/** The writer's own timing values (components/rfp-writer/wizard TIMING). */
export type WriterTiming = "asap" | "1-month" | "1-3-months" | "3-6-months" | "next-season";

export interface CondoHandoff {
  v: 1;
  scope: string;
  city: string;
  province: "Ontario";
  timing: WriterTiming;
  tradeSlug: typeof CLEANING_TRADE;
  templateSlug: typeof CLEANING_TEMPLATE;
  savedAt: number;
}

/** "When does the new contract need to start?" → the writer's timing. */
export function writerTiming(window: string): WriterTiming {
  if (window === "30") return "1-month";
  if (window === "60" || window === "90") return "1-3-months";
  if (window === "later") return "3-6-months";
  return "1-3-months";
}

export function makeHandoff(p: { scope: string; city: string; window: string }, now = Date.now()): CondoHandoff {
  return {
    v: 1,
    scope: p.scope.trim().slice(0, MAX_SCOPE),
    city: p.city.trim().slice(0, 80),
    province: "Ontario",
    timing: writerTiming(p.window),
    tradeSlug: CLEANING_TRADE,
    templateSlug: CLEANING_TEMPLATE,
    savedAt: now,
  };
}

/** A stored handoff, or null when it is missing, malformed or older than 30 minutes. */
export function readHandoff(raw: string | null, now = Date.now()): CondoHandoff | null {
  if (!raw) return null;
  try {
    const h = JSON.parse(raw) as Partial<CondoHandoff>;
    if (h?.v !== 1 || typeof h.scope !== "string" || typeof h.savedAt !== "number") return null;
    if (now - h.savedAt > HANDOFF_TTL_MS || h.savedAt > now + 60_000) return null;
    const timing: WriterTiming[] = ["asap", "1-month", "1-3-months", "3-6-months", "next-season"];
    return {
      v: 1,
      scope: h.scope.slice(0, MAX_SCOPE),
      city: typeof h.city === "string" ? h.city.slice(0, 80) : "",
      province: "Ontario",
      timing: timing.includes(h.timing as WriterTiming) ? (h.timing as WriterTiming) : "1-3-months",
      tradeSlug: CLEANING_TRADE,
      templateSlug: CLEANING_TEMPLATE,
      savedAt: h.savedAt,
    };
  } catch {
    return null;
  }
}

/** Browser only: keep the handoff for the writer page in this tab. */
export function saveHandoff(h: CondoHandoff): boolean {
  try {
    window.sessionStorage.setItem(HANDOFF_KEY, JSON.stringify(h));
    return true;
  } catch {
    return false;
  }
}

/** Browser only: read the handoff once and remove it. */
export function takeHandoff(now = Date.now()): CondoHandoff | null {
  try {
    const raw = window.sessionStorage.getItem(HANDOFF_KEY);
    if (raw == null) return null;
    window.sessionStorage.removeItem(HANDOFF_KEY);
    return readHandoff(raw, now);
  } catch {
    return null;
  }
}
