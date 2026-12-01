import "server-only";
import { after } from "next/server";
import { sendAdminLead } from "@/lib/email/send";
import { leadEmail, qualifyLead } from "./lead";
import { loadLeadRecord } from "./record";

const BASE = process.env.NEXT_PUBLIC_SITE_URL || "https://pmrfp.com";

/** Kill switch: PMRFP_LEAD_ALERTS=off stops the admin lead email (nothing else changes). */
export function leadAlertsEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.PMRFP_LEAD_ALERTS !== "off";
}

// A second submit in the same process cannot send twice. Across processes the
// onboarding write itself is the guard: only one request sees the account go
// from "not set up" to "set up" (see completeOnboardingAction).
const sentThisProcess = new Set<string>();

export type LeadAlertResult = "sent" | "disabled" | "skipped" | "failed";

/**
 * The admin's one email about an account (event `lead.qualified:{user_id}` in
 * the spec): called once, when onboarding first completes. It re-reads the
 * stored account, so the email shows what was saved, and says "qualified",
 * "needs review" or "pending" (with what is missing) from qualifyLead.
 * Browsing accounts and job seekers are not leads; a listing the spam check
 * rejected has its own email (sendAdminListingRejected) or none. Never throws:
 * a mail or database outage must not break onboarding.
 */
export async function notifyOnboardedLead(userId: string): Promise<LeadAlertResult> {
  if (!leadAlertsEnabled()) return "disabled";
  if (sentThisProcess.has(userId)) return "skipped";
  try {
    const lead = await loadLeadRecord(userId);
    if (!lead) return "failed";
    const q = qualifyLead(lead);
    if (q.stage === "not_applicable" || lead.listingStatus === "rejected") return "skipped";
    if (sentThisProcess.size > 5000) sentThisProcess.clear();
    sentThisProcess.add(userId);
    await sendAdminLead(leadEmail(lead, q, BASE));
    return "sent";
  } catch {
    // No personal data in the log line.
    console.error("[lead alert] unavailable");
    return "failed";
  }
}

/**
 * Sends the lead email after the response (Next's after(), which also runs
 * when the action redirects), so a slow mail server never holds up the
 * person's next page. Outside a request (scripts, tests) it runs detached.
 */
export function queueLeadAlert(userId: string): void {
  try {
    after(() => notifyOnboardedLead(userId));
  } catch {
    void notifyOnboardedLead(userId);
  }
}
