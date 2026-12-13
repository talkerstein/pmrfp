import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { isVpsLiveCustomerAuth } from "@/lib/d1/staging-config";
import { recordContactRequest } from "@/lib/d1/customer-requests";
import { createServiceClient } from "@/lib/supabase/service";
import { isServiceConfigured } from "@/lib/supabase/config";
import { sendAdminContactEmail } from "@/lib/email/send";
import { upsertGhlContact } from "@/lib/ghl/client";
import { checkRateLimit, rateLimitResponse } from "@/lib/rate-limit";
import { getSession, isAdminRole } from "@/lib/access/access";
import { FT_COOKIE, parseFirstTouch } from "@/lib/attribution/cookie";
import { showCondoPilot } from "@/lib/condo-board/config";
import { pilotMessage, pilotRequestSchema, pilotRequesterName, type PilotSource } from "@/lib/condo-board/pilot";

/**
 * Condo board pilot: "Book a 15-minute walkthrough". Lands where the other
 * help forms land (contact_requests as property_manager_help, plus the admin
 * email), so it needs no new table. The contact goes to GHL only when the
 * director ticked the separate marketing box. Nothing financial is collected.
 * Off (404) while the pilot switch is off, except for admins.
 */
export async function POST(request: Request) {
  const session = await getSession().catch(() => null);
  if (!showCondoPilot({ isAdmin: !!session && isAdminRole(session.profile.primary_role), lang: "en" })) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const limited = await checkRateLimit(request, "contact");
  if (limited) return rateLimitResponse(limited);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  const parsed = pilotRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Validation failed", issues: parsed.error.flatten() }, { status: 422 });
  }
  const d = parsed.data;
  if (d.company_website) return NextResponse.json({ ok: true });

  // Where they came from: the first-party first-touch cookie (no third party).
  const ft = parseFirstTouch((await cookies()).get(FT_COOKIE)?.value);
  const utm = ft?.last ?? ft?.utm ?? {};
  const src: PilotSource = { source: utm.source, medium: utm.medium, campaign: utm.campaign, content: utm.content, landing: ft?.path, referrer: ft?.ref || undefined };
  const message = pilotMessage(d, src);
  const name = pilotRequesterName(d);

  try {
    if (isVpsLiveCustomerAuth()) {
      await recordContactRequest({ requestType: "property_manager_help", name, email: d.email, message });
    } else if (isServiceConfigured()) {
      const { error } = await createServiceClient().from("contact_requests").insert({
        request_type: "property_manager_help",
        requester_name: name,
        requester_email: d.email,
        message,
      });
      if (error) throw error;
    }
  } catch {
    return NextResponse.json({ error: "Could not save your request. Please try again." }, { status: 503 });
  }

  await Promise.allSettled([
    sendAdminContactEmail({ name, email: d.email, requestType: "CONDO BOARD PILOT", message }),
    d.marketing
      ? upsertGhlContact({ email: d.email, tags: ["pmrfp-condo-pilot", "pmrfp-pm", "marketing-consent"], customFields: { pmrfp_role: "property_manager" } })
      : Promise.resolve(null),
  ]);

  return NextResponse.json({ ok: true });
}
