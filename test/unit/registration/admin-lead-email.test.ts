import { afterEach, describe, expect, it, vi } from "vitest";

/** The real send.ts output for the admin emails, captured at the SMTP layer. Synthetic data only. */

const h = vi.hoisted(() => ({
  mail: vi.fn<(m: { to: string; subject: string; html: string; text?: string }) => Promise<{ accepted: boolean }>>(async () => ({ accepted: true })),
}));
vi.mock("@/lib/email/smtp", () => ({
  hostingerMailConfigured: () => true,
  HostingerDeliveryError: class extends Error {},
  sendHostingerMail: h.mail,
}));

import { adminLeadHtml, sendAdminContactEmail, sendAdminLead, sendAdminNewSignup } from "@/lib/email/send";
import { leadEmail, qualifyLead, type LeadRecord } from "@/lib/registration/lead";

const ID = "6f1c2b9e-1d2a-4c3b-8e4f-5a6b7c8d9e02";

afterEach(() => {
  vi.unstubAllEnvs();
  h.mail.mockClear();
});

function smtpOn() {
  vi.stubEnv("PMRFP_SMTP_ENABLED", "enabled");
}

const supplier: LeadRecord = {
  userId: ID, email: "jordan@example.com", emailVerified: true, fullName: "Jordan Lee", role: "supplier", buyerKind: null,
  company: "Example Supply Co.", categories: [{ slug: "plumbing", name: "Plumbing" }], regions: [{ slug: "ontario", name: "Ontario" }],
  city: null, province: "ON", country: "Canada", website: null, phone: null, listingStatus: "approved", source: null,
  marketingConsent: false, method: "email", onboardingCompleted: true,
};

describe("admin lead email", () => {
  it("has no referral P.S., has a text part, and links to the exact record", async () => {
    smtpOn();
    await sendAdminLead(leadEmail(supplier, qualifyLead(supplier), "https://pmrfp.com"));
    const sent = h.mail.mock.calls[0][0];
    expect(sent.subject).toBe("[PMRFP] New qualified supplier | Plumbing | ON");
    expect(sent.html).not.toMatch(/P\.S\.|\/refer/);
    expect(sent.html).toContain(`https://pmrfp.com/admin/users/${ID}`);
    expect(sent.text).toContain("Jordan Lee — Example Supply Co.");
    expect(sent.text).toContain(`Open this lead: https://pmrfp.com/admin/users/${ID}`);
  });

  it("the account-created email is a labelled pending registration, never a lead, never '(not given)'", async () => {
    smtpOn();
    await sendAdminNewSignup({ email: "alex@example.com", name: "", role: "trade", method: "email", userId: ID });
    const sent = h.mail.mock.calls[0][0];
    expect(sent.subject).toBe("[PMRFP] Registration pending | Trade contractor | Email not verified");
    expect(sent.html).not.toContain("(not given)");
    expect(sent.html).toContain("Not provided");
    expect(sent.html).toContain(`/admin/users/${ID}`);
    expect(sent.html).not.toMatch(/P\.S\./);
  });

  it("adminLeadHtml escapes what people typed", () => {
    const hostile = { ...supplier, fullName: "<b>Jordan</b>", company: "\"><script>x()</script>" };
    const html = adminLeadHtml(leadEmail(hostile, qualifyLead(hostile), "https://pmrfp.com"));
    expect(html).not.toContain("<script>x()");
    expect(html).not.toContain("<b>Jordan</b>");
  });
});

describe("contact request email (pre-existing injection, fixed here)", () => {
  it("escapes the visitor's name, type and message, and keeps the subject on one line", async () => {
    smtpOn();
    await sendAdminContactEmail({ name: "<img src=x onerror=alert(1)>", email: "a@example.com", requestType: "general\r\nBcc: x@example.com", message: "<script>steal()</script>\nline two" });
    const sent = h.mail.mock.calls[0][0];
    expect(sent.subject).not.toMatch(/[\r\n]/);
    expect(sent.html).not.toContain("<img src=x");
    expect(sent.html).not.toContain("<script>steal()");
    expect(sent.html).toContain("&lt;script&gt;steal()&lt;/script&gt;<br/>line two");
  });
});
