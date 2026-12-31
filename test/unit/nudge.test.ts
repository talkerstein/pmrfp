import { describe, expect, it } from "vitest";
import {
  ONCE_A_DAY,
  freeTradeOnly,
  nudgeCookieName,
  nudgeDecision,
  nudgeMaxAge,
  nudgeVisible,
  readNudgeMemory,
  writeNudgeMemory,
} from "@/lib/growth/nudge";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const NOW = Date.UTC(2026, 11, 6, 15, 0, 0);
const never = { shownAt: null, dismissedAt: null };
const visible = (memory: { shownAt: number | null; dismissedAt: number | null }, audience = true) =>
  nudgeVisible({ audience, memory, now: NOW, rules: ONCE_A_DAY });

describe("nudge rules (lib/growth/nudge)", () => {
  it("shows only to its audience", () => {
    expect(visible(never)).toBe(true);
    expect(visible(never, false)).toBe(false);
  });

  it("shows at most once a day", () => {
    expect(visible({ shownAt: NOW - HOUR, dismissedAt: null })).toBe(false);
    expect(visible({ shownAt: NOW - 23 * HOUR, dismissedAt: null })).toBe(false);
    expect(visible({ shownAt: NOW - 24 * HOUR, dismissedAt: null })).toBe(true);
  });

  it("stays hidden for 7 days after it is dismissed", () => {
    expect(visible({ shownAt: NOW - 6 * DAY, dismissedAt: NOW - 6 * DAY })).toBe(false);
    expect(visible({ shownAt: NOW - 7 * DAY + HOUR, dismissedAt: NOW - 7 * DAY + HOUR })).toBe(false);
    expect(visible({ shownAt: NOW - 7 * DAY, dismissedAt: NOW - 7 * DAY })).toBe(true);
  });

  it("ignores times in the future (a bad clock or cookie can't hide it for good)", () => {
    expect(visible({ shownAt: NOW + 30 * DAY, dismissedAt: NOW + 30 * DAY })).toBe(true);
  });

  it("remembers in one small cookie, and reads anything odd as never", () => {
    const memory = { shownAt: NOW - DAY, dismissedAt: null };
    expect(writeNudgeMemory(memory)).toBe(`${(NOW - DAY) / 1000}.0`);
    expect(readNudgeMemory(writeNudgeMemory(memory))).toEqual(memory);
    expect(readNudgeMemory(writeNudgeMemory({ shownAt: NOW, dismissedAt: NOW }))).toEqual({ shownAt: NOW, dismissedAt: NOW });
    for (const raw of [undefined, null, "", "abc", "1.2.3", "-5.0", "12345678901234.0"]) {
      expect(readNudgeMemory(raw)).toEqual(never);
    }
    expect(nudgeCookieName("matches-upgrade")).toBe("pmrfp_nudge_matches_upgrade");
    expect(nudgeMaxAge(ONCE_A_DAY)).toBe(7 * 24 * 3600);
  });

  it("decides on the server and hands the browser both cookie values", () => {
    const d = nudgeDecision({ audience: true, raw: undefined, rules: ONCE_A_DAY, now: NOW });
    expect(d).not.toBeNull();
    expect(readNudgeMemory(d!.shown)).toEqual({ shownAt: NOW, dismissedAt: null });
    expect(readNudgeMemory(d!.dismissed)).toEqual({ shownAt: NOW, dismissedAt: NOW });
    // Seen an hour ago: not again today.
    expect(nudgeDecision({ audience: true, raw: d!.shown, rules: ONCE_A_DAY, now: NOW + HOUR })).toBeNull();
    // Hidden: not tomorrow either, but back after a week.
    expect(nudgeDecision({ audience: true, raw: d!.dismissed, rules: ONCE_A_DAY, now: NOW + 2 * DAY })).toBeNull();
    expect(nudgeDecision({ audience: true, raw: d!.dismissed, rules: ONCE_A_DAY, now: NOW + 7 * DAY })).not.toBeNull();
    // A shown-yesterday cookie keeps an older dismissal when it shows again.
    const old = writeNudgeMemory({ shownAt: NOW - 8 * DAY, dismissedAt: NOW - 8 * DAY });
    expect(readNudgeMemory(nudgeDecision({ audience: true, raw: old, rules: ONCE_A_DAY, now: NOW })!.shown)).toEqual({
      shownAt: NOW,
      dismissedAt: NOW - 8 * DAY,
    });
    expect(nudgeDecision({ audience: false, raw: undefined, rules: ONCE_A_DAY, now: NOW })).toBeNull();
  });
});

describe("freeTradeOnly: who sees a Trade Pro nudge", () => {
  const trade = { organization: { organization_type: "trade_company" }, hasTradeAccess: false, paid: false, trial: null };

  it("a trade company on the free plan", () => {
    expect(freeTradeOnly(trade)).toBe(true);
    expect(freeTradeOnly({ ...trade, trial: { status: "expired" } })).toBe(true);
    expect(freeTradeOnly({ ...trade, paid: undefined })).toBe(true);
  });

  it("not Pro, comped, on a trial, a supplier, or a member with no company", () => {
    expect(freeTradeOnly({ ...trade, hasTradeAccess: true, paid: true })).toBe(false);
    expect(freeTradeOnly({ ...trade, paid: true })).toBe(false);
    expect(freeTradeOnly({ ...trade, trial: { status: "active" } })).toBe(false);
    expect(freeTradeOnly({ ...trade, hasTradeAccess: true, trial: { status: "active" } })).toBe(false);
    expect(freeTradeOnly({ ...trade, organization: { organization_type: "supplier" } })).toBe(false);
    expect(freeTradeOnly({ ...trade, organization: null })).toBe(false);
  });

  it("not one whose plan is off until its last payment goes through: it has a plan already", () => {
    expect(freeTradeOnly({ ...trade, paymentFailed: true })).toBe(false);
  });
});
