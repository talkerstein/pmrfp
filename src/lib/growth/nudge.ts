/**
 * When a small in-app card (a "nudge", e.g. the Trade Pro card under a free
 * trade's matches) may show. Pure and client-safe; the server decides from
 * one cookie per nudge, so the page never flashes a card and then hides it.
 * Tested in test/unit/nudge.test.ts.
 *
 * Rules:
 *  - Only the audience it was made for (the caller's check, e.g. freeTradeOnly).
 *  - At most once per `capHours` (24 = once a day): showing it starts the clock.
 *  - Dismissed ("hide"): hidden for `dismissDays`.
 * No countdowns, no "only X left": a nudge either shows or it doesn't.
 */

export interface NudgeRules {
  /** Show at most once in this many hours. */
  capHours: number;
  /** After it is dismissed, stay hidden this many days. */
  dismissDays: number;
}

/** Once a day; hidden for a week after "hide". */
export const ONCE_A_DAY: NudgeRules = { capHours: 24, dismissDays: 7 };

/** When it was last shown and last dismissed (ms since epoch, server clock). */
export interface NudgeMemory {
  shownAt: number | null;
  dismissedAt: number | null;
}

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** "matches-upgrade" → "pmrfp_nudge_matches_upgrade". */
export function nudgeCookieName(id: string): string {
  return `pmrfp_nudge_${id.toLowerCase().replace(/[^a-z0-9]+/g, "_").slice(0, 40)}`;
}

/** The cookie value is "<shownAt>.<dismissedAt>" in epoch seconds, 0 for never. Anything else reads as never. */
export function readNudgeMemory(raw: string | null | undefined): NudgeMemory {
  const m = /^(\d{1,12})\.(\d{1,12})$/.exec(raw ?? "");
  const at = (s: string | undefined) => (s && s !== "0" ? Number(s) * 1000 : null);
  return m ? { shownAt: at(m[1]), dismissedAt: at(m[2]) } : { shownAt: null, dismissedAt: null };
}

export function writeNudgeMemory(m: NudgeMemory): string {
  const s = (ms: number | null) => (ms ? Math.floor(ms / 1000) : 0);
  return `${s(m.shownAt)}.${s(m.dismissedAt)}`;
}

/** Within `windowMs` after `at`. A time in the future (a bad clock or cookie) doesn't count. */
function within(at: number | null, now: number, windowMs: number): boolean {
  if (at == null) return false;
  const elapsed = now - at;
  return elapsed >= 0 && elapsed < windowMs;
}

export function nudgeVisible(o: { audience: boolean; memory: NudgeMemory; now: number; rules: NudgeRules }): boolean {
  if (!o.audience) return false;
  if (within(o.memory.dismissedAt, o.now, o.rules.dismissDays * DAY)) return false;
  if (within(o.memory.shownAt, o.now, o.rules.capHours * HOUR)) return false;
  return true;
}

/** The cookie's lifetime in seconds: long enough to remember both rules. */
export function nudgeMaxAge(rules: NudgeRules): number {
  return Math.ceil(Math.max(rules.capHours * HOUR, rules.dismissDays * DAY) / 1000);
}

/**
 * Everything the browser needs to write back: the value after the card is
 * shown now, and after it is dismissed now (server clock, so a wrong clock
 * on the phone can't stretch or skip the rules). Null when it must not show.
 */
export function nudgeDecision(o: {
  audience: boolean;
  raw: string | null | undefined;
  rules: NudgeRules;
  now?: number;
}): { shown: string; dismissed: string } | null {
  const now = o.now ?? Date.now();
  const memory = readNudgeMemory(o.raw);
  if (!nudgeVisible({ audience: o.audience, memory, now, rules: o.rules })) return null;
  return {
    shown: writeNudgeMemory({ shownAt: now, dismissedAt: memory.dismissedAt }),
    dismissed: writeNudgeMemory({ shownAt: now, dismissedAt: now }),
  };
}

/**
 * Audience check for Trade Pro nudges: a trade company on the free plan.
 * Not Pro, not comped (both are `paid`), not on a running trial, and not one
 * whose plan is off until its last payment goes through.
 */
export function freeTradeOnly(s: {
  organization: { organization_type: string } | null;
  hasTradeAccess: boolean;
  paid?: boolean;
  paymentFailed?: boolean;
  trial?: { status: string } | null;
}): boolean {
  return (
    s.organization?.organization_type === "trade_company" &&
    !s.hasTradeAccess &&
    !s.paid &&
    !s.paymentFailed &&
    s.trial?.status !== "active"
  );
}
