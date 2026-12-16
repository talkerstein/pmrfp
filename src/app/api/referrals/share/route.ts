import { NextResponse } from "next/server";
import { getSessionUserId } from "@/lib/access/access";
import { vpsAppDatabase } from "@/lib/d1/http-binding";
import { isVpsLiveCustomerAuth } from "@/lib/d1/staging-config";
import { recordGrowthEvent } from "@/lib/growth/member-tables";
import { checkBeaconRequest } from "@/lib/tracking/beacon";

/** Share channels the Refer a friend box reports. Anything else is ignored. */
const SHARE_CHANNELS =["copy_link", "copy_message", "whatsapp", "email", "linkedin", "native"] as const;

/**
 * Counts one share from the signed-in member's Refer a friend box: which
 * channel, never who it went to (PMRFP never sees the recipient). Same-origin
 * browser requests only; always answers 204 so sharing is never held up.
 */
export async function POST(request: Request) {
  const check = checkBeaconRequest(request);
  if (!check.ok) return new NextResponse(null, { status: check.status === 204 ? 204 : check.status });
  let channel = "";
  try {
    const body = (await request.json()) as { channel?: unknown };
    channel = typeof body.channel === "string" ? body.channel : "";
  } catch {
    return new NextResponse(null, { status: 400 });
  }
  if (!(SHARE_CHANNELS as readonly string[]).includes(channel)) return new NextResponse(null, { status: 400 });
  const userId = await getSessionUserId().catch(() => null);
  if (!userId) return new NextResponse(null, { status: 401 });
  if (isVpsLiveCustomerAuth()) {
    await recordGrowthEvent({ kind: "referral_share", userId, detail: channel }, vpsAppDatabase());
  }
  return new NextResponse(null, { status: 204, headers: { "cache-control": "no-store" } });
}
