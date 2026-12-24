import { afterEach, describe, expect, it, vi } from "vitest";
import type Stripe from "stripe";

/** The morning "did not finish" email (lib/registration/digest). Synthetic data only. */

const h = vi.hoisted(() => ({
  mail: vi.fn<(m: { to: string; subject: string; html: string; text?: string }) => Promise<{ accepted: boolean }>>(async () => ({ accepted: true })),
}));
vi.mock("@/lib/email/smtp", () => ({
  hostingerMailConfigured: () => true,
  HostingerDeliveryError: class extends Error {},
  sendHostingerMail: h.mail,
}));

import { sqliteD1 } from "../fixtures/sqlite-d1";
import { sendAdminLead, sendAdminSignupDigest } from "@/lib/email/send";
import { leadEmail, qualifyLead, type LeadRecord } from "@/lib/registration/lead";
import {
  checkoutProduct, digestEmail, digestWindow, groupCheckouts, parseDigestHours,
  type CheckoutRow, type DigestInput, type DigestWindow,
} from "@/lib/registration/digest";
import { checkoutRow, loadDigestInput, type CheckoutLister } from "@/lib/registration/digest-data";

const BASE = "https://pmrfp.com";
const A = "6f1c2b9e-1d2a-4c3b-8e4f-5a6b7c8d9e01";
const B = "6f1c2b9e-1d2a-4c3b-8e4f-5a6b7c8d9e02";
const C = "6f1c2b9e-1d2a-4c3b-8e4f-5a6b7c8d9e03";
const D = "6f1c2b9e-1d2a-4c3b-8e4f-5a6b7c8d9e04";
const ORG = "0b7a3c1d-2e4f-4a5b-9c6d-7e8f9a0b1c2d";

// Monday Dec 7, 2026, 12:10 UTC: 7:10 a.m. in Toronto, the scheduled run.
const MONDAY_RUN = new Date("2026-12-07T12:10:00Z");
const WINDOW: DigestWindow = digestWindow(MONDAY_RUN);
const at = (iso: string) => Math.floor(Date.parse(iso) / 1000);

afterEach(() => {
  vi.unstubAllEnvs();
  h.mail.mockClear();
});

/** Characters the founder's plain emails avoid. People's own typed values are not checked. */
const AVOIDED = /[«»·…–—]|\p{Extended_Pictographic}/u;

describe("digest period", () => {
  it("covers the 24 hours that end an hour before the run", () => {
    expect(WINDOW.from.toISOString()).toBe("2026-12-06T11:10:00.000Z");
    expect(WINDOW.to.toISOString()).toBe("2026-12-07T11:10:00.000Z");
  });

  it("covers two days on Sunday, because there is no Saturday run", () => {
    const sunday = digestWindow(new Date("2026-12-06T12:10:00Z"));
    expect(sunday.from.toISOString()).toBe("2026-12-04T11:10:00.000Z");
    expect(sunday.to.toISOString()).toBe("2026-12-06T11:10:00.000Z");
    // Friday's run ends where Sunday's starts: no gap.
    expect(digestWindow(new Date("2026-12-04T12:10:00Z")).to.toISOString()).toBe(sunday.from.toISOString());
  });

  it("takes a manual length from 1 to 336 hours, and nothing else", () => {
    expect(digestWindow(MONDAY_RUN, 72).from.toISOString()).toBe("2026-12-04T11:10:00.000Z");
    expect(parseDigestHours("72")).toBe(72);
    expect(parseDigestHours("336")).toBe(336);
    for (const bad of ["0", "337", "-1", "1.5", "abc", "", null]) expect(parseDigestHours(bad)).toBeNull();
  });
});

describe("checkouts", () => {
  const row = (over: Partial<CheckoutRow>): CheckoutRow => ({
    id: "cs_" + Math.random().toString(36).slice(2), created: at("2026-12-06T18:00:00Z"), status: "expired",
    email: "owner@example.com", userId: A, orgId: ORG, product: "Trade Pro annual", amount: 24900, currency: "cad",
    expiresAt: at("2026-12-07T18:00:00Z"), ...over,
  });

  it("names what each checkout was for, from the site's own metadata", () => {
    expect(checkoutProduct({ plan: "pro", interval: "monthly" }, "subscription")).toBe("Trade Pro monthly");
    expect(checkoutProduct({ plan: "pro", interval: "annual" }, "subscription")).toBe("Trade Pro annual");
    expect(checkoutProduct({ plan: "realtor" }, "subscription")).toBe("Realtor Pro annual");
    expect(checkoutProduct({ product: "pmrfp_award_intel", plan: "pro" }, "subscription")).toBe("Award Intelligence");
    expect(checkoutProduct({ product: "pmrfp_supplier_ad" }, "subscription")).toBe("Supplier ad");
    expect(checkoutProduct({}, "payment")).toBe("Other payment");
    expect(checkoutProduct(null, "subscription")).toBe("Other subscription");
  });

  it("lists a person once per product, counts their pages, and keeps the latest page's state", () => {
    const { left, completed } = groupCheckouts([
      row({ id: "cs_1", created: at("2026-12-06T13:00:00Z"), status: "expired" }),
      row({ id: "cs_2", created: at("2026-12-07T09:00:00Z"), status: "open", expiresAt: at("2026-12-08T09:00:00Z") }),
    ], WINDOW);
    expect(completed).toBe(0);
    expect(left).toHaveLength(1);
    expect(left[0]).toMatchObject({ userId: A, times: 2, status: "open", openedAt: at("2026-12-07T09:00:00Z") });
  });

  it("leaves out anyone who paid at or after the page they left, even after the period", () => {
    const { left, completed } = groupCheckouts([
      row({ id: "cs_left", created: at("2026-12-06T13:00:00Z") }),
      row({ id: "cs_paid", created: at("2026-12-07T11:30:00Z"), status: "complete" }),
      row({ id: "cs_other", userId: B, email: "second@example.com", created: at("2026-12-06T20:00:00Z") }),
    ], WINDOW);
    expect(left.map((c) => c.userId)).toEqual([B]);
    expect(completed).toBe(0); // the payment was after the period
  });

  it("counts completed checkouts in the period and skips pages outside it or with no status", () => {
    const { left, completed } = groupCheckouts([
      row({ userId: B, status: "complete", created: at("2026-12-06T15:00:00Z") }),
      row({ userId: C, created: at("2026-12-06T10:00:00Z") }),
      row({ userId: D, created: at("2026-12-07T11:30:00Z") }),
      row({ userId: null, email: "nouser@example.com", status: null }),
    ], WINDOW);
    expect(completed).toBe(1);
    expect(left).toEqual([]);
  });

  it("reads a Stripe session without trusting malformed ids", () => {
    const parsed = checkoutRow({
      id: "cs_live_x", created: 1, status: "expired", customer_details: null, customer_email: "owner@example.com",
      metadata: { user_id: A.toUpperCase(), organization_id: "not-an-id", plan: "pro", interval: "monthly" },
      mode: "subscription", amount_total: 2900, currency: "cad", expires_at: 2,
    } as unknown as Stripe.Checkout.Session);
    expect(parsed).toMatchObject({ userId: A, orgId: null, email: "owner@example.com", product: "Trade Pro monthly", amount: 2900 });
  });
});

const input = (over: Partial<DigestInput> = {}): DigestInput => ({
  window: WINDOW,
  unconfirmed: [{ email: "jordan@example.com", name: "Jordan Lee", role: "trade", buyerKind: null, company: "Lee Roofing", lang: "fr", signedUpAt: "2026-12-06T21:14:00.000Z" }],
  unfinished: [{ userId: B, email: "sam@example.com", name: null, role: "property_manager", buyerKind: "builder", createdAt: "2026-12-06T16:02:00.000Z" }],
  checkouts: [{ userId: A, email: "owner@example.com", orgId: ORG, company: "Example Window Cleaning", product: "Trade Pro annual",
    amount: 24900, currency: "cad", openedAt: at("2026-12-06T18:29:00Z"), times: 2, status: "expired", expiresAt: at("2026-12-07T18:29:00Z") }],
  finishedSetup: 1,
  completedCheckouts: 0,
  ...over,
});

describe("digest email", () => {
  it("sends nothing on a day with nobody to list", () => {
    expect(digestEmail(input({ unconfirmed: [], unfinished: [], checkouts: [] }), BASE)).toBeNull();
  });

  it("lists each group with Toronto times, exact account links and the same-period context", () => {
    const view = digestEmail(input(), BASE)!;
    expect(view.subject).toBe("[PMRFP] Did not finish: 2 sign-ups, 1 checkout");
    expect(view.text).toContain("Started between Sun, Dec 6, 6:10 AM and Mon, Dec 7, 6:10 AM, Toronto time.");
    expect(view.text).toContain("Never confirmed their email (1)");
    expect(view.text).toContain("- Jordan Lee | jordan@example.com | Trade contractor | Company typed: Lee Roofing | Signed up Sun, Dec 6, 4:14 PM | French");
    expect(view.text).toContain(`- Name not given | sam@example.com | General contractor | Joined Sun, Dec 6, 11:02 AM | Open account: ${BASE}/admin/users/${B}`);
    expect(view.text).toContain(`- Example Window Cleaning | owner@example.com | Trade Pro annual, $249 CAD | Opened Sun, Dec 6, 1:29 PM (2 times) | Page expired | Open account: ${BASE}/admin/users/${A}`);
    expect(view.text).toContain("Same period: 1 person finished set-up, 0 completed checkouts.");
    expect(view.link).toBe(`${BASE}/admin/users?stage=pending`);
    for (const part of [view.subject, view.text, view.bodyHtml, view.title, view.cta]) expect(part).not.toMatch(AVOIDED);
  });

  it("says when Stripe could not be read, and that alone is worth an email", () => {
    const view = digestEmail(input({ unconfirmed: [], unfinished: [], checkouts: null, completedCheckouts: null }), BASE)!;
    expect(view.subject).toBe("[PMRFP] Did not finish: 0 sign-ups, checkouts unknown");
    expect(view.text).toContain("Stripe could not be read, so checkouts are not listed.");
    expect(view.text).toContain("completed checkouts unknown");
    expect(view.link).toBe(`${BASE}/admin/users`);
  });

  it("reads a database time with no zone as UTC", () => {
    const view = digestEmail(input({ unfinished: [{ ...input().unfinished[0], createdAt: "2026-12-06 16:02:00" }] }), BASE)!;
    expect(view.text).toContain("Joined Sun, Dec 6, 11:02 AM");
  });

  it("shows an open page's deadline, and caps a long list with a count", () => {
    const many = Array.from({ length: 53 }, (_, i) => ({ ...input().unconfirmed[0], email: `p${i}@example.com` }));
    const view = digestEmail(input({ unconfirmed: many, checkouts: [{ ...input().checkouts![0], status: "open", times: 1 }] }), BASE)!;
    expect(view.text).toContain("Never confirmed their email (53)");
    expect(view.text).toContain("And 3 more.");
    expect(view.text).toContain("Page still open until Mon, Dec 7, 1:29 PM");
    expect(view.text).not.toContain("p50@example.com");
  });

  it("escapes and flattens what people typed", () => {
    const hostile = input({
      unconfirmed: [{ ...input().unconfirmed[0], name: "<img src=x onerror=alert(1)>\nSecond line", company: "\"><script>x()</script>" }],
    });
    const view = digestEmail(hostile, BASE)!;
    expect(view.bodyHtml).not.toContain("<script>");
    expect(view.bodyHtml).not.toContain("<img");
    expect(view.bodyHtml).toContain("&lt;img src=x onerror=alert(1)&gt; Second line");
    expect(view.text).not.toMatch(/alert\(1\)>\n/);
  });
});

describe("digest delivery", () => {
  it("goes to the lead email's inbox over SMTP, with a text part and no referral P.S.", async () => {
    vi.stubEnv("PMRFP_SMTP_ENABLED", "enabled");
    const lead: LeadRecord = {
      userId: A, email: "x@example.com", emailVerified: true, fullName: "X Y", role: "trade", buyerKind: null, company: null,
      categories: [], regions: [], city: null, province: null, country: null, website: null, phone: null, listingStatus: null,
      source: null, marketingConsent: null, method: "email", onboardingCompleted: false,
    };
    await sendAdminLead(leadEmail(lead, qualifyLead(lead), BASE));
    await sendAdminSignupDigest(digestEmail(input(), BASE)!);
    const [leadMail, digestMail] = h.mail.mock.calls.map((c) => c[0]);
    expect(digestMail.to).toBe(leadMail.to);
    expect(digestMail.subject).toBe("[PMRFP] Did not finish: 2 sign-ups, 1 checkout");
    expect(digestMail.text).toContain("Open unfinished accounts: https://pmrfp.com/admin/users?stage=pending");
    expect(digestMail.html).not.toMatch(/P\.S\.|\/refer/);
  });

  it("a failed delivery fails the send instead of being swallowed", async () => {
    h.mail.mockRejectedValueOnce(new Error("SMTP down"));
    await expect(sendAdminSignupDigest(digestEmail(input(), BASE)!)).rejects.toThrow("SMTP down");
  });
});

describe("digest data (D1 and Stripe)", () => {
  const authSchema = `
    CREATE TABLE user(id TEXT PRIMARY KEY,email TEXT NOT NULL);
    CREATE TABLE _auth_source_metadata(user_id TEXT PRIMARY KEY,metadata TEXT NOT NULL);
    CREATE TABLE _auth_pending_signup(mailbox TEXT PRIMARY KEY NOT NULL,token_hash TEXT NOT NULL UNIQUE,user_id TEXT NOT NULL UNIQUE,
      email TEXT NOT NULL,name TEXT NOT NULL,role TEXT NOT NULL,lang TEXT NOT NULL,
      preferences TEXT NOT NULL CHECK (json_valid(preferences)),signed_up_at TEXT NOT NULL,expires_at INTEGER NOT NULL,
      confirmed INTEGER NOT NULL DEFAULT 0 CHECK (confirmed IN (0,1)));`;
  const appSchema = `
    CREATE TABLE users_profile(id TEXT PRIMARY KEY,email TEXT NOT NULL,full_name TEXT,primary_role TEXT NOT NULL DEFAULT 'trade',
      onboarding_completed INTEGER NOT NULL DEFAULT 0,status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')));
    CREATE TABLE organizations(id TEXT PRIMARY KEY,name TEXT NOT NULL);`;

  function fixture() {
    const auth = sqliteD1(authSchema);
    const app = sqliteD1(appSchema);
    const pending = auth.sqlite.prepare(`INSERT INTO _auth_pending_signup(mailbox,token_hash,user_id,email,name,role,lang,preferences,signed_up_at,expires_at,confirmed)
      VALUES(?,?,?,?,?,?,?,?,?,0,?)`);
    // In the period, never confirmed: listed (a GC, with the company typed on the form).
    pending.run("pat@example.com", "t1", "u1", "pat@example.com", "Pat Kim", "property_manager", "en",
      JSON.stringify({ org_kind: "builder", pref_company: "Kim Builders" }), "2026-12-06T20:00:00.000Z", 0);
    // Confirmed since: not listed here (an account exists).
    pending.run("done@example.com", "t2", "u2", "done@example.com", "Done", "trade", "en", "{}", "2026-12-06T20:00:00.000Z", 1);
    // Before the period: not listed.
    pending.run("old@example.com", "t3", "u3", "old@example.com", "Old", "trade", "en", "{}", "2026-12-05T20:00:00.000Z", 0);
    // Never confirmed, but the same mailbox has an account now (Google, Gmail dots): not listed.
    pending.run("robin@gmail.com", "t4", "u4", "Ro.Bin@gmail.com", "Robin", "trade", "en", "{}", "2026-12-06T20:00:00.000Z", 0);
    auth.sqlite.prepare("INSERT INTO user(id,email) VALUES(?,?)").run("g1", "robin@gmail.com");
    auth.sqlite.prepare("INSERT INTO _auth_source_metadata(user_id,metadata) VALUES(?,?)")
      .run(B, JSON.stringify({ raw_user_meta_data: { org_kind: "landlord" } }));

    const profile = app.sqlite.prepare("INSERT INTO users_profile(id,email,full_name,primary_role,onboarding_completed,status,created_at) VALUES(?,?,?,?,?,?,?)");
    profile.run(B, "lee@example.com", "Lee Ray", "property_manager", 0, "active", "2026-12-06T17:00:00.000Z"); // listed, a landlord
    profile.run(C, "fin@example.com", "Fin Done", "trade", 1, "active", "2026-12-06T18:00:00.000Z"); // finished: counted only
    profile.run(D, "dup@example.com", "Dup", "trade", 0, "suspended", "2026-12-06T18:00:00.000Z"); // suspended: not listed
    profile.run(A, "early@example.com", "Early", "trade", 0, "active", "2026-12-06 10:00:00"); // before the period (other date format)
    app.sqlite.prepare("INSERT INTO organizations(id,name) VALUES(?,?)").run(ORG, "Example Window Cleaning");
    return { auth: auth.db, app: app.db };
  }

  const session = (over: Record<string, unknown>) => ({
    id: "cs_live_" + Math.random().toString(36).slice(2), created: at("2026-12-06T18:29:00Z"), status: "expired",
    customer_details: null, customer_email: "owner@example.com", mode: "subscription",
    metadata: { user_id: A, organization_id: ORG, plan: "pro", interval: "annual" },
    amount_total: 24900, currency: "cad", expires_at: at("2026-12-07T18:29:00Z"), ...over,
  }) as unknown as Stripe.Checkout.Session;

  function stripe(sessions: Stripe.Checkout.Session[] | Error) {
    const list = vi.fn(() => ({
      autoPagingToArray: async () => { if (sessions instanceof Error) throw sessions; return sessions; },
    }));
    return { lister: { checkout: { sessions: { list } } } as unknown as CheckoutLister, list };
  }

  it("reads each group from its own store and leaves out the finished, the confirmed and the suspended", async () => {
    const { lister, list } = stripe([session({})]);
    const got = await loadDigestInput(WINDOW, { ...fixture(), stripe: lister });
    expect(list).toHaveBeenCalledWith({ created: { gte: Math.floor(WINDOW.from.getTime() / 1000) }, limit: 100 });
    expect(got.unconfirmed).toEqual([{ email: "pat@example.com", name: "Pat Kim", role: "property_manager", buyerKind: "builder",
      company: "Kim Builders", lang: "en", signedUpAt: "2026-12-06T20:00:00.000Z" }]);
    expect(got.unfinished).toEqual([{ userId: B, email: "lee@example.com", name: "Lee Ray", role: "property_manager",
      buyerKind: "landlord", createdAt: "2026-12-06T17:00:00.000Z" }]);
    expect(got.finishedSetup).toBe(1);
    expect(got.completedCheckouts).toBe(0);
    expect(got.checkouts).toEqual([expect.objectContaining({ userId: A, company: "Example Window Cleaning", product: "Trade Pro annual", times: 1 })]);
  });

  it("a Stripe failure becomes 'unknown', never 'no checkouts'", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const got = await loadDigestInput(WINDOW, { ...fixture(), stripe: stripe(new Error("Stripe down")).lister });
    expect(got.checkouts).toBeNull();
    expect(got.completedCheckouts).toBeNull();
    expect(got.unconfirmed).toHaveLength(1);
    expect(error).toHaveBeenCalledWith("[signup-digest] Stripe checkouts unavailable");
    error.mockRestore();
  });

  it("a database failure fails the run", async () => {
    const { app } = fixture();
    const broken = sqliteD1("CREATE TABLE unrelated(id TEXT)").db;
    await expect(loadDigestInput(WINDOW, { auth: broken, app, stripe: null })).rejects.toThrow();
  });
});
