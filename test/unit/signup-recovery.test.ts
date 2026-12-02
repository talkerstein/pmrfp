import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { agoLabel, isStage, recoveryQueue, type StalledInput } from "@/lib/onboarding/recovery";
import { ADMIN_NAV } from "@/lib/site";

const NOW = new Date("2026-12-01T20:00:00.000Z");
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3_600_000).toISOString();
const row = (over: Partial<StalledInput>): StalledInput => ({
  userId: "u",
  email: "someone@example.com",
  name: null,
  role: "trade",
  company: null,
  ageHours: 100,
  provider: null,
  stage: "form_viewed",
  stageDetail: null,
  stoppedAt: null,
  rescueSent: [],
  next: "waiting",
  ...over,
});

describe("recovery queue", () => {
  it("lists who, the step they stopped at, how long ago, and a link to their admin record", () => {
    const [r] = recoveryQueue([
      row({ userId: "abc-123", email: "dana@harbourpm.ca", name: "Dana Whitfield", company: "Harbour Roofing", stage: "form_error",
        stageDetail: "phone", stoppedAt: hoursAgo(5), ageHours: 30, rescueSent: ["rescue_2h"], next: "would send rescue_1d" }),
    ], NOW);
    expect(r).toEqual({
      userId: "abc-123",
      email: "dana@harbourpm.ca",
      name: "Dana Whitfield",
      company: "Harbour Roofing",
      role: "trade",
      provider: null,
      stage: "form_error",
      stoppedAtStep: "Submitted the company form, it was rejected (phone)",
      stoppedHours: 5,
      tracked: true,
      signedUpHours: 30,
      rescueSent: ["rescue_2h"],
      next: "would send rescue_1d",
      adminHref: "/admin/users/abc-123",
    });
  });

  it("puts the most recently stopped first", () => {
    const q = recoveryQueue([
      row({ userId: "old", stoppedAt: hoursAgo(200), ageHours: 300 }),
      row({ userId: "fresh", stoppedAt: hoursAgo(1), ageHours: 2 }),
      row({ userId: "mid", stoppedAt: hoursAgo(30), ageHours: 40 }),
    ], NOW);
    expect(q.map((r) => r.userId)).toEqual(["fresh", "mid", "old"]);
  });

  it("falls back to the account's age when no step was tracked, and says so", () => {
    const [r] = recoveryQueue([row({ stage: "signed_up", stoppedAt: null, ageHours: 72 })], NOW);
    expect(r.stoppedHours).toBe(72);
    expect(r.tracked).toBe(false);
    expect(r.stoppedAtStep).toBe("Created account, never confirmed the email");
    // A date that can't be read is treated the same way.
    expect(recoveryQueue([row({ stoppedAt: "not a date", ageHours: 9 })], NOW)[0]).toMatchObject({ stoppedHours: 9, tracked: false });
  });

  it("never shows a time in the future or longer ago than the account exists", () => {
    expect(recoveryQueue([row({ stoppedAt: hoursAgo(-3), ageHours: 10 })], NOW)[0].stoppedHours).toBe(0);
    expect(recoveryQueue([row({ stoppedAt: hoursAgo(500), ageHours: 10 })], NOW)[0].stoppedHours).toBe(10);
  });

  it("narrows to one stage", () => {
    const rows = [row({ userId: "a", stage: "form_viewed" }), row({ userId: "b", stage: "signed_up" }), row({ userId: "c", stage: "form_viewed" })];
    expect(recoveryQueue(rows, NOW, "form_viewed").map((r) => r.userId).sort()).toEqual(["a", "c"]);
    expect(recoveryQueue(rows, NOW, "org_failed")).toEqual([]);
    expect(recoveryQueue(rows, NOW, null)).toHaveLength(3);
  });

  it("does not change the rows it is given", () => {
    const rows = [row({ userId: "a", stoppedAt: hoursAgo(9) }), row({ userId: "b", stoppedAt: hoursAgo(1) })];
    const before = JSON.stringify(rows);
    recoveryQueue(rows, NOW);
    expect(JSON.stringify(rows)).toBe(before);
  });

  it("only accepts real stages from the address bar", () => {
    expect(isStage("form_viewed")).toBe(true);
    expect(isStage("completed_no_company")).toBe(true);
    expect(isStage("drop table")).toBe(false);
    expect(isStage(undefined)).toBe(false);
  });

  it("writes short ages", () => {
    expect(agoLabel(0)).toBe("under 1h");
    expect(agoLabel(1)).toBe("1h");
    expect(agoLabel(47)).toBe("47h");
    expect(agoLabel(48)).toBe("2d");
    expect(agoLabel(24 * 20)).toBe("20d");
    expect(agoLabel(24 * 28)).toBe("4w");
    expect(agoLabel(-5)).toBe("under 1h");
  });
});

describe("recovery page", () => {
  const page = readFileSync("src/app/[lang]/admin/signup-recovery/page.tsx", "utf8");

  it("is admin only and in the admin menu", () => {
    expect(page).toContain('requireRole(["admin", "super_admin"])');
    expect(ADMIN_NAV.some((n) => n.href === "/admin/signup-recovery")).toBe(true);
  });

  it("only reads: no form, no action, no send, no write", () => {
    expect(page).not.toMatch(/<form|action=|"use server"|sendLifecycle|runLifecycle|\.insert\(|\.update\(|\.delete\(|INSERT |UPDATE |DELETE /);
    expect(page).not.toContain("LIFECYCLE_EMAILS_ENABLED");
  });
});
