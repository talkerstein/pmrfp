import { describe, expect, it } from "vitest";
import {
  CAMPAIGN, PREHEADER, SUBJECT, dailyCap, exclusionFor, firstName, planFor, sendEnabled, summarize, type Candidate,
} from "@/lib/campaigns/holiday-2026/rules";
import { countLine, previewLinks, renderHolidayEmail } from "@/lib/campaigns/holiday-2026/email";

const full = {
  logo_url: "l", short_description: "s".repeat(30), full_description: "f", website: "w", phone: "p", city: "Toronto",
  province: "Ontario", country: "CA", insurance_status: "insured", wsib_status: "registered", employee_count_range: "1-10",
};

function person(over: Partial<Candidate> = {}): Candidate {
  return {
    userId: "u1", email: "bob@bobplumbing.ca", fullName: "Bob Jones", role: "trade", status: "active", onboardingCompleted: true,
    emailVerified: true, banned: false, orgId: "o1", orgName: "Bob Plumbing", orgType: "trade_company", orgSlug: "bob-plumbing",
    orgDemo: false, orgStatus: "active", profileStatus: "approved", subStatus: null, suppression: null, digestStatus: null,
    lifecycleEmails: true, channelEmail: true, newRfps: "daily", marketingConsent: false, photoProjects: 0, badgeSeen: false,
    sendStatus: null, ...full, logo_url: null, phone: null, ...over,
  } as Candidate;
}

describe("who gets it", () => {
  it("includes a free, active, confirmed member", () => {
    expect(exclusionFor(person())).toBeNull();
  });

  it.each<[Partial<Candidate>, string]>([
    [{ status: "suspended" }, "inactive"],
    [{ banned: true }, "inactive"],
    [{ role: "super_admin" }, "admin"],
    [{ email: "not-an-email" }, "invalid_email"],
    [{ email: "qa@pmrfp.com" }, "internal"],
    [{ email: "smoke-smoketest@pmrfp.local" }, "internal"],
    [{ orgDemo: true }, "internal"],
    [{ emailVerified: false }, "unverified"],
    [{ subStatus: "active" }, "paying"],
    [{ subStatus: "comped" }, "paying"],
    [{ subStatus: "past_due" }, "paying"],
    [{ suppression: "bounce" }, "bounced"],
    [{ digestStatus: "bounced" }, "bounced"],
    [{ suppression: "unsubscribe" }, "unsubscribed"],
    [{ lifecycleEmails: false }, "unsubscribed"],
    [{ channelEmail: false }, "unsubscribed"],
    [{ newRfps: "off" }, "unsubscribed"],
    [{ sendStatus: "sent" }, "already_sent"],
    [{ sendStatus: "failed" }, "already_sent"],
  ])("leaves out %o as %s", (over, reason) => {
    expect(exclusionFor(person(over))).toBe(reason);
  });

  it("keeps trials and unknown auth status, and only strict mode needs the marketing tick", () => {
    expect(exclusionFor(person({ subStatus: "trialing" }))).toBeNull();
    expect(exclusionFor(person({ emailVerified: null }))).toBeNull();
    expect(exclusionFor(person(), "opted_in")).toBe("no_marketing_consent");
    expect(exclusionFor(person({ marketingConsent: true }), "opted_in")).toBeNull();
  });

  it("summarizes the audience by reason, group and country", () => {
    const s = summarize([
      person(),
      person({ userId: "u2", role: "property_manager", orgType: "property_manager" }),
      person({ userId: "u3", country: "US", marketingConsent: true }),
      person({ userId: "u4", subStatus: "active" }),
      person({ userId: "u5", suppression: "complaint" }),
    ]);
    expect(s).toMatchObject({ total: 5, eligible: 3, eligibleOptedIn: 1 });
    expect(s.byExclusion.paying).toBe(1);
    expect(s.byExclusion.bounced).toBe(1);
    expect(s.byVariant).toEqual({ business: 2, pm: 1, other: 0 });
    expect(s.byCountry).toEqual({ CA: 2, US: 1, unknown: 0 });
  });
});

describe("what each person sees", () => {
  it("shows a business every unfinished task with its real listing score", () => {
    const plan = planFor(person());
    expect(plan.variant).toBe("business");
    expect(plan.percent).toBe(78); // 7 of 9 steps (logo and phone missing)
    expect(plan.tasks.map((t) => t.key)).toEqual(["profile", "photos", "badge", "refer", "collaborators"]);
    expect(plan.tasks[0].path).toBe("/dashboard/company/finish");
  });

  it("hides tasks already done", () => {
    const plan = planFor(person({ ...full, photoProjects: 2, badgeSeen: true }));
    expect(plan.percent).toBeNull();
    expect(plan.tasks.map((t) => t.key)).toEqual(["refer", "collaborators"]);
    expect(planFor(person({ profileStatus: "pending_review" })).tasks.map((t) => t.key)).not.toContain("badge");
  });

  it("adapts for property managers and everyone else", () => {
    const pm = planFor(person({ role: "property_manager", orgType: "property_manager" }));
    expect(pm.variant).toBe("pm");
    expect(pm.tasks.map((t) => [t.key, t.path])).toEqual([["post", "/pm-dashboard/rfps/new"], ["refer", "/pm-dashboard/refer"]]);
    const talent = planFor(person({ role: "talent", orgId: null, onboardingCompleted: false }));
    expect(talent.tasks.map((t) => t.key)).toEqual(["profile", "refer"]);
    expect(talent.percent).toBeNull();
  });

  it("greets by first name only when it is one", () => {
    expect(firstName("bob jones")).toBe("Bob");
    expect(firstName("Marie-Ève Tremblay")).toBe("Marie-Ève");
    expect(firstName("info@bob.ca")).toBeNull();
    expect(firstName("  ")).toBeNull();
    expect(firstName("<script>")).toBeNull();
  });
});

describe("the email", () => {
  const base = "https://pmrfp.com";

  it("uses the brief's subject, preview text and copy", () => {
    const e = renderHolidayEmail(planFor(person()), previewLinks(base));
    expect(e.subject).toBe(SUBJECT);
    expect(e.preheader).toBe(PREHEADER);
    expect(SUBJECT).toBe("A little holiday homework from PMRFP 🎄");
    expect(PREHEADER).toBe("Five simple ways to get more out of PMRFP in 2027.");
    for (const s of [
      "Happy Holidays, Bob!", "Here are five things you can do today.", "You&#39;re 78% ready for 2027.",
      "Complete My Profile", "Add Project Photos", "Get My Badge", "Refer a Friend", "Add Collaborators",
      "Happy Holidays &amp; Happy Bidding!", "The PMRFP Team", "pmrfp.com",
    ]) expect(e.html).toContain(s);
    expect(e.text).toContain("Tag the contractors, trades, suppliers and professionals you've worked with on your projects.");
  });

  it("falls back to a plain greeting and counts the tasks shown", () => {
    const e = renderHolidayEmail(planFor(person({ fullName: null, ...full, photoProjects: 1, badgeSeen: true })), previewLinks(base));
    expect(e.html).toContain("Happy Holidays!</h1>");
    expect(e.html).toContain("Here are two things you can do today.");
    expect(countLine(1)).toBe("Here's one thing you can do today.");
  });

  it("carries the CASL footer: why, unsubscribe, sender and mailing address", () => {
    const e = renderHolidayEmail(planFor(person()), { ...previewLinks(base), unsubscribe: "https://pmrfp.com/api/email/lifecycle-unsubscribe?u=x&t=y" });
    for (const part of [e.html, e.text]) {
      expect(part).toContain("You're getting this because you have a PMRFP account.".replace("'", part === e.html ? "&#39;" : "'"));
      expect(part).toContain("Talkerstein Consulting Group");
      expect(part).toContain("5050 Dufferin St., Toronto, ON M3H 5T5");
      expect(part).toContain("info@pmrfp.com");
    }
    expect(e.html).toContain("lifecycle-unsubscribe?u=x&amp;t=y");
    expect(e.text).toContain("Unsubscribe from PMRFP tips and offers: https://pmrfp.com/api/email/lifecycle-unsubscribe?u=x&t=y");
  });

  it("tags every link with the campaign UTMs and no personal data", () => {
    const e = renderHolidayEmail(planFor(person()), previewLinks(base));
    const hrefs = [...e.html.matchAll(/href="([^"]+)"/g)].map((m) => m[1].replace(/&amp;/g, "&")).filter((h) => h.startsWith("https://pmrfp.com"));
    expect(hrefs.length).toBeGreaterThan(5);
    for (const h of hrefs) {
      expect(h).toContain(`utm_campaign=${CAMPAIGN}`);
      expect(h).not.toMatch(/bob|u1|@/i);
    }
    expect(e.html).not.toMatch(/[«»…–—·]/);
  });
});

describe("switches", () => {
  it("has bulk sending on in code, off only when the env says off, and caps the day", () => {
    expect(sendEnabled({})).toBe(true);
    expect(sendEnabled({ HOLIDAY_2026_SEND: "enabled" })).toBe(true);
    expect(sendEnabled({ HOLIDAY_2026_SEND: "" })).toBe(true);
    for (const off of ["off", "OFF", " false ", "0", "no", "disabled"]) {
      expect(sendEnabled({ HOLIDAY_2026_SEND: off })).toBe(false);
    }
    expect(dailyCap({})).toBe(40);
    expect(dailyCap({ HOLIDAY_2026_DAILY_CAP: "25" })).toBe(25);
    expect(dailyCap({ HOLIDAY_2026_DAILY_CAP: "500" })).toBe(60);
    expect(dailyCap({ HOLIDAY_2026_DAILY_CAP: "abc" })).toBe(40);
  });
});
