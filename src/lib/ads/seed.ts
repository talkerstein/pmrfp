/**
 * Synthetic seed for local development, tests and the end-to-end walk-through.
 * Every name, domain and address here is made up: example.com is reserved for
 * documentation (RFC 2606) and the inquiry inboxes use the reserved .test
 * suffix, so nothing here can reach a real supplier.
 *
 *   Advertiser A  "Example Electrical Supply" (organization "demo-org", the
 *                 demo-mode supplier org; member "demo-user", admin), Toronto
 *                 branch, campaign CA:ON:electrical pilot, submitted for review.
 *   Advertiser B  "Sample Plumbing Wholesale" (organization "seed-org-b",
 *                 member "seed-user-b"), Vancouver branch, CA:BC:plumbing draft.
 *                 Exists so isolation can be checked: A never sees B's data.
 *
 * Local dev: set PMRFP_ADS_SEED_SYNTHETIC=1 and the dev server seeds its own
 * file on first use (src/lib/ads/db.ts). Or run scripts/ads/seed-local.mjs
 * (--reset deletes the local file first). Tests call seedSynthetic directly.
 */
import type { D1Binding } from "@/lib/d1/contracts";
import { createAdvertiser, createCampaign, membershipFor, submitForReview } from "./advertiser";
import { first, invalidateDelivery } from "./store";

export const SEED = {
  a: { organizationId: "demo-org", userId: "demo-user", name: "Example Electrical Supply", domain: "example.com" },
  b: { organizationId: "seed-org-b", userId: "seed-user-b", name: "Sample Plumbing Wholesale", domain: "example.org" },
} as const;

export async function seedSynthetic(db: D1Binding): Promise<{ campaignA: string; campaignB: string; created: boolean }> {
  const existing = await first<{ id: string }>(db, "SELECT c.id FROM ad_campaigns c JOIN ad_advertisers a ON a.id = c.advertiser_id WHERE a.organization_id = ? ORDER BY c.created_at LIMIT 1", SEED.a.organizationId);
  if (existing) {
    const b = await first<{ id: string }>(db, "SELECT c.id FROM ad_campaigns c JOIN ad_advertisers a ON a.id = c.advertiser_id WHERE a.organization_id = ? LIMIT 1", SEED.b.organizationId);
    return { campaignA: existing.id, campaignB: b?.id ?? "", created: false };
  }

  await createAdvertiser(db, {
    organizationId: SEED.a.organizationId, userId: SEED.a.userId, displayName: SEED.a.name, approvedDomain: SEED.a.domain, country: "CA",
    branch: { name: "Toronto West branch", region: "ON", city: "Toronto", markets: ["Toronto", "Mississauga", "Vaughan"], inquiryEmail: "pricing@example-electrical.test", publicPhone: "416-555-0142", delivery: true, pickup: true },
    families: ["electrical_distribution", "wire_cable", "lighting_fixtures"],
  });
  const a = await membershipFor(db, SEED.a.userId);
  if (!a) throw new Error("seed: advertiser A missing");
  const branchA = await first<{ id: string }>(db, "SELECT id FROM ad_branches WHERE advertiser_id = ?", a.advertiserId);
  const campaignA = await createCampaign(db, a, SEED.a.userId, {
    name: "Ontario electrical pilot", objective: "materials_quote", country: "CA", region: "ON", trade: "electrical", plan: "pilot_30d",
    creative: {
      headline: "Panels, breakers and wire for Ontario jobs",
      body: "Contractor pricing on distribution gear, wire and lighting. Same-week delivery in the GTA.",
      ctaType: "materials_quote", ctaLabel: "Request a materials quote",
      destinationUrl: "https://example.com/contractors", language: "en", branchId: branchA?.id ?? null,
    },
  });
  await submitForReview(db, a, campaignA, SEED.a.userId);

  await createAdvertiser(db, {
    organizationId: SEED.b.organizationId, userId: SEED.b.userId, displayName: SEED.b.name, approvedDomain: SEED.b.domain, country: "CA",
    branch: { name: "Vancouver branch", region: "BC", city: "Vancouver", markets: ["Vancouver", "Burnaby"], inquiryEmail: "quotes@sample-plumbing.test", publicPhone: "604-555-0177", delivery: true, pickup: false },
    families: ["plumbing_supplies"],
  });
  const b = await membershipFor(db, SEED.b.userId);
  if (!b) throw new Error("seed: advertiser B missing");
  const campaignB = await createCampaign(db, b, SEED.b.userId, {
    name: "BC plumbing", objective: "materials_quote", country: "CA", region: "BC", trade: "plumbing", plan: "monthly",
    creative: {
      headline: "Pipe, valves and fixtures for BC jobs",
      body: "Trade pricing on plumbing supplies across Metro Vancouver.",
      ctaType: "materials_quote", ctaLabel: "Request pricing",
      destinationUrl: "https://example.org/trade", language: "en", branchId: null,
    },
  });
  invalidateDelivery();
  return { campaignA, campaignB, created: true };
}
