import { NextResponse } from "next/server";
import { cronAuthFailure } from "@/lib/cron-auth";
import { isVpsLiveCustomerAuth } from "@/lib/d1/staging-config";
import { hostingerMailConfigured } from "@/lib/email/smtp";
import { sendAdminSignupDigest } from "@/lib/email/send";
import { DIGEST_MAX_HOURS, digestEmail, digestWindow, parseDigestHours } from "@/lib/registration/digest";
import { loadDigestInput } from "@/lib/registration/digest-data";

export const maxDuration = 60;
export const dynamic = "force-dynamic";

/**
 * The founder's morning email of people who stopped part-way
 * (lib/registration/digest): sign-ups that never confirmed their email,
 * accounts that never finished set-up, and checkouts opened and not paid.
 * One email to SIGNUP_ALERT_EMAIL (else hi@talkerstein.ca), only when somebody
 * is listed. Nothing is ever sent to the people listed.
 *
 * Schedule (vercel.json, UTC): 12:10 Sunday to Friday, 7:10 a.m. Toronto in
 * winter and 8:10 in summer, made into a VPS timer by
 * deploy/vps/render-cron-units.mjs. No Saturday run: Sunday's covers two days.
 *
 * `?dry=1` returns counts only (no names or addresses) and sends nothing.
 * `?hours=N` (1 to 336) sets the period for one manual run.
 * PMRFP_SIGNUP_DIGEST=off stops it. CRON_SECRET-protected.
 */
export async function GET(request: Request) {
  const denied = cronAuthFailure(request.headers.get("authorization"));
  if (denied) return NextResponse.json({ error: denied === 401 ? "Unauthorized" : "Unavailable" }, { status: denied });
  if (process.env.PMRFP_SIGNUP_DIGEST === "off") return NextResponse.json({ skipped: "switched off" });
  if (!isVpsLiveCustomerAuth()) return NextResponse.json({ skipped: "live accounts only" });

  const url = new URL(request.url);
  const dry = url.searchParams.get("dry") === "1";
  const asked = url.searchParams.get("hours");
  const hours = parseDigestHours(asked);
  if (asked !== null && hours === null) {
    return NextResponse.json({ error: `hours must be a whole number from 1 to ${DIGEST_MAX_HOURS}` }, { status: 400 });
  }
  if (!dry && !hostingerMailConfigured()) return NextResponse.json({ error: "Digest mail unavailable" }, { status: 503 });

  try {
    const input = await loadDigestInput(digestWindow(new Date(), hours));
    const counts = {
      signups: input.unconfirmed.length + input.unfinished.length,
      unconfirmed: input.unconfirmed.length,
      unfinished: input.unfinished.length,
      checkouts: input.checkouts?.length ?? null,
      finishedSetup: input.finishedSetup,
      completedCheckouts: input.completedCheckouts,
      from: input.window.from.toISOString(),
      to: input.window.to.toISOString(),
    };
    if (dry) return NextResponse.json({ dry: true, ...counts });
    const view = digestEmail(input, process.env.NEXT_PUBLIC_SITE_URL || "https://pmrfp.com");
    if (!view) return NextResponse.json({ sent: false, ...counts });
    await sendAdminSignupDigest(view);
    return NextResponse.json({ sent: true, ...counts });
  } catch {
    return NextResponse.json({ error: "Digest unavailable" }, { status: 503 });
  }
}
