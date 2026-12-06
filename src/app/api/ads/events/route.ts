import { NextResponse } from "next/server";
import { adsDeliveryEnabled, adsEnvironment, signingSecret } from "@/lib/ads/config";
import { adsDb } from "@/lib/ads/db";
import { acceptViewEvent } from "@/lib/ads/events";
import { isVpsLiveCustomerAuth } from "@/lib/d1/staging-config";

/**
 * View events for served supplier ads (rendered / measurable / viewable).
 * Same-origin, no cookies, signed token required, each (decision, kind)
 * counted once. Always answers 204 for well-formed requests so a client
 * cannot learn whether it was counted.
 */
export async function POST(request: Request) {
  const secret = signingSecret();
  if (!adsDeliveryEnabled() || !secret) return new NextResponse(null, { status: 204 });
  let body: unknown;
  try {
    const text = await request.text();
    if (text.length > 4096) return new NextResponse(null, { status: 413 });
    body = JSON.parse(text);
  } catch {
    return new NextResponse(null, { status: 400 });
  }
  const db = await adsDb();
  if (!db) return new NextResponse(null, { status: 204 });
  const expectedOrigin = isVpsLiveCustomerAuth() ? "https://pmrfp.com" : new URL(request.url).origin;
  try {
    const out = await acceptViewEvent(db, body, { userAgent: request.headers.get("user-agent"), origin: request.headers.get("origin"), expectedOrigin }, { secret, env: adsEnvironment() });
    return new NextResponse(null, { status: out.status, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[ads] event failed", (error as Error).message);
    return new NextResponse(null, { status: 204 });
  }
}
