import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { bidVerdict } from "@/components/platform/bets-widgets";
import { isAdminRole } from "@/lib/platform/admin";
import platformBets from "@/i18n/messages/platformBets";

const page = (...p: string[]) => readFileSync(join(process.cwd(), "src", "app", "[lang]", "platform", ...p, "page.tsx"), "utf8");

describe("platform redesign: next bets and back office", () => {
  it("should-I-bid counts six equal answers: 5 or 6 go, 3 or 4 maybe, fewer pass", () => {
    expect([0, 1, 2].map(bidVerdict)).toEqual(["pass", "pass", "pass"]);
    expect([3, 4].map(bidVerdict)).toEqual(["maybe", "maybe"]);
    expect([5, 6].map(bidVerdict)).toEqual(["go", "go"]);
    for (const lang of ["en", "fr", "es"] as const) {
      expect(platformBets[lang].shouldBid.questions).toHaveLength(6);
      expect(platformBets[lang].shouldBid.foot).toBeTruthy();
    }
  });

  it("keeps the email previews and the activity screen for admins only", () => {
    expect(isAdminRole("admin")).toBe(true);
    expect(isAdminRole("super_admin")).toBe(true);
    for (const role of ["trade", "property_manager", "supplier", "visitor", null, undefined]) expect(isAdminRole(role)).toBe(false);
    for (const p of ["emails", "activity"]) expect(page(p)).toContain("await requirePlatformAdmin()");
  });

  it("the email previews never send: no mailer, no CRM, no lifecycle action", () => {
    const src = page("emails");
    for (const banned of ["@/lib/email/send", "@/lib/email/smtp", "@/lib/ghl", "@/lib/lifecycle/actions", "@/lib/lifecycle/server", "renderStep("]) expect(src).not.toContain(banned);
  });

  it("says what is not built instead of showing sample rows", () => {
    for (const lang of ["en", "fr", "es"] as const) {
      const m = platformBets[lang];
      expect(m.buyers.radarTag).toBeTruthy();
      expect(m.passport.status.soon).toBeTruthy();
      expect(m.properties.notYet).toBeTruthy();
    }
    // The design's bracket placeholders and sample company never reach a member-facing page.
    for (const p of [["projects"], ["passport"], ["buyers"], ["buyer", "[province]", "[slug]"], ["properties"], ["report"], ["should-bid"]]) {
      const src = page(...p);
      expect(src).not.toMatch(/\[(Project name|Address|Buyer name|Vendor|Company [ABC]|n)\]/);
      expect(src).not.toContain("Northline");
    }
  });
});
