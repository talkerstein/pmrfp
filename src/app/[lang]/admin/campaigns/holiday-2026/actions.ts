"use server";

import { redirect } from "next/navigation";
import { requireRole } from "@/lib/access/access";
import { isVpsLiveCustomerAuth } from "@/lib/d1/staging-config";
import { sendLifecycleEmail } from "@/lib/email/send";
import { lifecycleUnsubscribeUrl } from "@/lib/email/unsubscribe";
import { nativeLifecycleDb } from "@/lib/lifecycle/d1";
import { lifecycleLinkBase } from "@/lib/lifecycle/server";
import { CAMPAIGN, FROM_NAME, sendEnabled, type ConsentMode, type Variant } from "@/lib/campaigns/holiday-2026/rules";
import { loadCandidates, previewFor, sendBatch, sendQueue } from "@/lib/campaigns/holiday-2026/store";
import { planFor } from "@/lib/campaigns/holiday-2026/rules";

const PAGE = "/admin/campaigns/holiday-2026";
const FROM = `"${FROM_NAME}" <info@pmrfp.com>`;

async function admin() {
  const session = await requireRole(["admin", "super_admin"]);
  if (!isVpsLiveCustomerAuth() || session.profile.status !== "active") redirect(`${PAGE}?flash=live_only`);
  return session;
}

function mode(v: FormDataEntryValue | null): ConsentMode {
  return v === "opted_in" ? "opted_in" : "notice";
}

/**
 * One test email to the signed-in admin's own address: the preview shown on
 * the page (a real eligible member's tasks, direct links, no tracking),
 * subject marked [Test]. Nothing is logged against the campaign.
 */
export async function sendHolidayTest(formData: FormData) {
  const session = await admin();
  const variant = formData.get("variant");
  const base = lifecycleLinkBase();
  const unsubscribe = lifecycleUnsubscribeUrl(base, session.userId);
  if (!unsubscribe) redirect(`${PAGE}?flash=no_unsub`);
  const { candidates } = await loadCandidates(nativeLifecycleDb());
  const sample = sendQueue(candidates, mode(formData.get("mode"))).find((c) => planFor(c).variant === (variant as Variant));
  if (!sample) redirect(`${PAGE}?flash=no_sample`);
  const email = previewFor(sample, base);
  const res = await sendLifecycleEmail({
    to: session.profile.email, from: FROM, replyTo: "info@pmrfp.com",
    subject: `[Test] ${email.subject}`, text: email.text, html: email.html,
    unsubscribeUrl: unsubscribe, step: `${CAMPAIGN}-test`,
  });
  redirect(`${PAGE}?flash=${res.ok ? "test_sent" : "test_failed"}&preview=${encodeURIComponent(String(variant ?? "business"))}`);
}

/**
 * The bulk send, one batch at a time. Refused when HOLIDAY_2026_SEND is set to
 * off on the server, or unless the admin typed exactly "SEND <n>". Never past
 * the daily cap; never twice to the same person.
 */
export async function sendHolidayBatch(formData: FormData) {
  await admin();
  if (!sendEnabled()) redirect(`${PAGE}?flash=send_off`);
  const n = Number(formData.get("count"));
  const confirm = String(formData.get("confirm") ?? "").trim();
  if (!Number.isInteger(n) || n < 1 || confirm !== `SEND ${n}`) redirect(`${PAGE}?flash=confirm_mismatch`);
  const base = lifecycleLinkBase();
  const result = await sendBatch({
    db: nativeLifecycleDb(),
    limit: n,
    mode: mode(formData.get("mode")),
    base,
    unsubscribeFor: (userId) => lifecycleUnsubscribeUrl(base, userId),
    send: (p) => sendLifecycleEmail({ ...p, from: FROM, replyTo: "info@pmrfp.com", step: CAMPAIGN }),
    gapMs: 600,
  });
  const q = new URLSearchParams({ flash: "batch", sent: String(result.sent), failed: String(result.failed), stop: result.stoppedReason ?? "" });
  redirect(`${PAGE}?${q}`);
}
