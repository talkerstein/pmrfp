import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * GHL on the live (native D1) sign-up path: the saved account becomes a GHL
 * contact snapshot with the right tags, after the response, and a GHL or
 * database failure never reaches the person. Synthetic data only.
 */

const h = vi.hoisted(() => ({
  load: vi.fn(),
  sync: vi.fn(async () => "ghl-contact-1" as string | null),
}));

vi.mock("server-only", () => ({}));
// after(): run at once so the test sees it.
vi.mock("next/server", () => ({ after: (fn: () => unknown) => void fn() }));
vi.mock("@/lib/registration/record", () => ({ loadLeadRecord: h.load }));
vi.mock("@/lib/ghl/sync", () => ({ syncPmrfpUserToGhl: h.sync }));

import { ghlSnapshotFromLead, queueGhlLeadSync, queueGhlSignupSync, syncLeadToGhl } from "@/lib/ghl/lead-sync";
import type { LeadDetail } from "@/lib/registration/record";

const USER = "6f1c2b9e-1d2a-4c3b-8e4f-5a6b7c8d9e01";

function lead(over: Partial<LeadDetail> = {}): LeadDetail {
  return {
    userId: USER, email: "alex@example.com", emailVerified: true, fullName: "Alex Morgan", role: "trade",
    buyerKind: null, company: "Example Electrical", categories: [{ slug: "electrical", name: "Electrical" }],
    regions: [{ slug: "york-region", name: "York Region" }], city: "Vaughan", province: "ON", country: "Canada",
    website: null, phone: "+1 416 555 0100", listingStatus: "approved", source: null, marketingConsent: null,
    method: "email", onboardingCompleted: true, status: "active", createdAt: null, orgId: "org-1",
    orgSlug: "example-electrical-ab12", orgType: "trade_company", ...over,
  };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  h.load.mockReset();
  h.sync.mockClear();
});

describe("ghlSnapshotFromLead", () => {
  it("carries the name, phone, company and first trade into GHL", () => {
    expect(ghlSnapshotFromLead(lead())).toEqual({
      email: "alex@example.com", fullName: "Alex Morgan", phone: "+1 416 555 0100", role: "trade",
      orgId: "org-1", orgSlug: "example-electrical-ab12", orgName: "Example Electrical", city: "Vaughan",
      province: "ON", tradeCategory: "electrical", subscriptionStatus: "none", profileCompletionPct: 50,
    });
  });

  it("starts at 0% before onboarding and maps an unknown role to visitor", () => {
    const s = ghlSnapshotFromLead(lead({ onboardingCompleted: false, role: "public_buyer", categories: [] }));
    expect(s.profileCompletionPct).toBe(0);
    expect(s.role).toBe("visitor");
    expect(s.tradeCategory).toBeNull();
  });
});

describe("syncLeadToGhl", () => {
  it("upserts the saved account with the event tag", async () => {
    h.load.mockResolvedValueOnce(lead());
    expect(await syncLeadToGhl(USER, "pmrfp-onboarded")).toBe("ghl-contact-1");
    expect(h.sync).toHaveBeenCalledWith(expect.objectContaining({ email: "alex@example.com", orgName: "Example Electrical" }), { extraTags: ["pmrfp-onboarded"] });
  });

  it("tags a GC from its organization, or from the pick when there is no organization yet", async () => {
    h.load.mockResolvedValueOnce(lead({ role: "property_manager", buyerKind: "builder" }));
    await syncLeadToGhl(USER, "pmrfp-onboarded");
    expect(h.sync).toHaveBeenLastCalledWith(expect.anything(), { extraTags: ["pmrfp-onboarded", "pmrfp-gc"] });

    h.load.mockResolvedValueOnce(lead({ role: "property_manager", buyerKind: null, orgId: null, company: null }));
    await syncLeadToGhl(USER, "pmrfp-signup", "landlord");
    expect(h.sync).toHaveBeenLastCalledWith(expect.anything(), { extraTags: ["pmrfp-signup", "pmrfp-landlord", "landlord"] });
  });

  it("does nothing for an unknown account and never throws", async () => {
    h.load.mockResolvedValueOnce(null);
    expect(await syncLeadToGhl(USER, "pmrfp-onboarded")).toBeNull();
    h.load.mockRejectedValueOnce(new Error("d1 down"));
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await syncLeadToGhl(USER, "pmrfp-onboarded")).toBeNull();
    expect(err).toHaveBeenCalledWith("[ghl] lead sync unavailable");
    err.mockRestore();
    expect(h.sync).not.toHaveBeenCalled();
  });
});

describe("queued syncs", () => {
  it("queues the saved-account sync", async () => {
    h.load.mockResolvedValueOnce(lead());
    queueGhlLeadSync(USER, "pmrfp-signup");
    await flush();
    expect(h.sync).toHaveBeenCalledWith(expect.objectContaining({ email: "alex@example.com" }), { extraTags: ["pmrfp-signup"] });
  });

  it("queues an email sign-up request without a stored account", async () => {
    queueGhlSignupSync({ email: "pat@example.com", fullName: undefined, role: "property_manager", buyerKind: "builder" });
    await flush();
    expect(h.load).not.toHaveBeenCalled();
    expect(h.sync).toHaveBeenCalledWith(
      { email: "pat@example.com", fullName: null, role: "property_manager", subscriptionStatus: "none" },
      { extraTags: ["pmrfp-signup", "pmrfp-gc"] },
    );
  });
});
