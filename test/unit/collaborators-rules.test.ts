import { describe, expect, it } from "vitest";
import {
  DAILY_EMAIL_CAP, MAX_NEW_PER_ORG_PER_DAY, MAX_PER_PROJECT, TOKEN_DAYS,
  cleanCompanyName, cleanInviteEmail, cleanRole, hashInviteToken, isInviteToken, likeTerm, limitProblem, newInviteToken,
  searchQuery, tokenExpired,
} from "@/lib/collaborators/rules";

describe("collaborator rules", () => {
  it("makes 43-character url-safe tokens and stores only their sha256", () => {
    const token = newInviteToken();
    expect(isInviteToken(token)).toBe(true);
    expect(token).toHaveLength(43);
    expect(hashInviteToken(token)).toMatch(/^[a-f0-9]{64}$/);
    expect(hashInviteToken(token)).not.toContain(token);
    expect(newInviteToken()).not.toBe(token);
    const fixed = newInviteToken(() => Buffer.alloc(32, 7));
    expect(fixed).toBe(Buffer.alloc(32, 7).toString("base64url"));
  });

  it("rejects anything that is not a token", () => {
    for (const bad of ["", "abc", "x".repeat(42), "x".repeat(44), `${"a".repeat(42)}/`, null, 12]) expect(isInviteToken(bad)).toBe(false);
  });

  it("cleans roles and names, and refuses empty or long ones", () => {
    expect(cleanRole("  General\ncontractor  ")).toBe("General contractor");
    expect(cleanRole("x".repeat(80))).toHaveLength(80);
    expect(cleanRole("x".repeat(81))).toBeNull();
    expect(cleanRole("   ")).toBeNull();
    expect(cleanRole(5)).toBeNull();
    expect(cleanCompanyName("Lift\u0000 Co")).toBe("Lift Co");
    expect(cleanCompanyName("y".repeat(161))).toBeNull();
  });

  it("takes plain email addresses only", () => {
    expect(cleanInviteEmail(" Ops@LiftCo.CA ")).toBe("ops@liftco.ca");
    for (const bad of ["ops", "ops@", "@liftco.ca", "ops@liftco", "a b@liftco.ca", "<ops@liftco.ca>", `${"a".repeat(65)}@x.ca`]) {
      expect(cleanInviteEmail(bad)).toBeNull();
    }
  });

  it("applies the per-project and per-day limits", () => {
    expect(limitProblem({ onProject: 0, newToday: 0 })).toBeNull();
    expect(limitProblem({ onProject: MAX_PER_PROJECT - 1, newToday: MAX_NEW_PER_ORG_PER_DAY - 1 })).toBeNull();
    expect(limitProblem({ onProject: MAX_PER_PROJECT, newToday: 0 })).toBe("limit_project");
    expect(limitProblem({ onProject: 0, newToday: MAX_NEW_PER_ORG_PER_DAY })).toBe("limit_daily");
    expect([MAX_PER_PROJECT, MAX_NEW_PER_ORG_PER_DAY, DAILY_EMAIL_CAP]).toEqual([20, 10, 20]);
  });

  it("expires a link TOKEN_DAYS after it was sent, and a never-sent link never works", () => {
    const sent = "2026-12-01T12:00:00.000Z";
    const t0 = Date.parse(sent);
    expect(tokenExpired(sent, t0 + (TOKEN_DAYS - 1) * 86_400_000)).toBe(false);
    expect(tokenExpired(sent, t0 + (TOKEN_DAYS + 1) * 86_400_000)).toBe(true);
    expect(tokenExpired(null, t0)).toBe(true);
  });

  it("escapes LIKE wildcards and ignores one-letter searches", () => {
    expect(likeTerm("50%_off\\")).toBe("%50\\%\\_off\\\\%");
    expect(searchQuery("a")).toBeNull();
    expect(searchQuery("  Lift ")).toBe("Lift");
  });
});
