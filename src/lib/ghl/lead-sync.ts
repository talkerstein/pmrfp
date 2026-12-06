import "server-only";
import { after } from "next/server";
import type { LeadDetail } from "@/lib/registration/record";
import { loadLeadRecord } from "@/lib/registration/record";
import { buyerTags } from "@/lib/auth/org-kind";
import { syncPmrfpUserToGhl, type PmrfpUserSnapshot } from "./sync";

/**
 * GHL for the live (native D1) sign-up path. The Supabase-era actions called
 * syncPmrfpUserToGhl inline; the native branches return before those calls,
 * so nothing reached GHL after the move to the VPS (last contact Nov 26).
 * These run after the response (Next's after(), like the lead email), so a
 * slow GHL never holds up the person's next page, and they never throw.
 * Without GHL_API_KEY / GHL_LOCATION_ID they do nothing (lib/ghl/client).
 */

const ROLES: ReadonlySet<PmrfpUserSnapshot["role"]> = new Set([
  "trade", "supplier", "property_manager", "real_estate_agent", "visitor", "talent", "admin", "super_admin",
]);

function snapshotRole(role: string): PmrfpUserSnapshot["role"] {
  return ROLES.has(role as PmrfpUserSnapshot["role"]) ? (role as PmrfpUserSnapshot["role"]) : "visitor";
}

/** The stored account (lib/registration/record) as a GHL contact snapshot. */
export function ghlSnapshotFromLead(lead: LeadDetail): PmrfpUserSnapshot {
  return {
    email: lead.email,
    fullName: lead.fullName,
    phone: lead.phone,
    role: snapshotRole(lead.role),
    orgId: lead.orgId,
    orgSlug: lead.orgSlug,
    orgName: lead.company,
    city: lead.city,
    province: lead.province,
    tradeCategory: lead.categories[0]?.slug ?? null,
    subscriptionStatus: "none",
    // Same baseline the Supabase onboarding sync used; 0 before onboarding.
    profileCompletionPct: lead.onboardingCompleted ? 50 : 0,
  };
}

/**
 * Re-reads the saved account and upserts it in GHL. `base` is the event tag
 * (pmrfp-signup, pmrfp-onboarded); GC and landlord tags follow the account's
 * organization, or `buyerKind` when there is no organization yet.
 */
export async function syncLeadToGhl(
  userId: string,
  base: string,
  buyerKind: "builder" | "landlord" | null = null,
): Promise<string | null> {
  try {
    const lead = await loadLeadRecord(userId);
    if (!lead) return null;
    return await syncPmrfpUserToGhl(ghlSnapshotFromLead(lead), { extraTags: buyerTags(base, lead.buyerKind ?? buyerKind) });
  } catch {
    // No personal data in the log line.
    console.error("[ghl] lead sync unavailable");
    return null;
  }
}

function queue(task: () => Promise<unknown>): void {
  try {
    after(task);
  } catch {
    // Outside a request (scripts, tests): run detached.
    void task();
  }
}

/** A saved account (after the Google role pick, or onboarding) to GHL, after the response. */
export function queueGhlLeadSync(userId: string, base: string, buyerKind: "builder" | "landlord" | null = null): void {
  queue(() => syncLeadToGhl(userId, base, buyerKind));
}

/** An email sign-up request (no account row yet: it is created when the link is opened) to GHL, after the response. */
export function queueGhlSignupSync(input: {
  email: string;
  fullName?: string | null;
  role: string;
  buyerKind: "builder" | "landlord" | null;
}): void {
  queue(async () => {
    try {
      await syncPmrfpUserToGhl(
        { email: input.email, fullName: input.fullName ?? null, role: snapshotRole(input.role), subscriptionStatus: "none" },
        { extraTags: buyerTags("pmrfp-signup", input.buyerKind) },
      );
    } catch {
      console.error("[ghl] signup sync unavailable");
    }
  });
}
