import { NextResponse } from "next/server";
import { adsEnvironment, signingSecret } from "@/lib/ads/config";
import { adsDb } from "@/lib/ads/db";
import { acceptClick } from "@/lib/ads/events";
import { isVpsLiveCustomerAuth } from "@/lib/d1/staging-config";

/**
 * /ads/go/<signed token>?to=site|inquiry : count a valid click once, then
 * send the visitor to the approved supplier page (with PMRFP UTM tags) or to
 * PMRFP's own "request project pricing" form. Works even when delivery has
 * just been switched off, so links already on screen never break.
 */
export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const url = new URL(request.url);
  const origin = isVpsLiveCustomerAuth() ? "https://pmrfp.com" : url.origin;
  const secret = signingSecret();
  let location = new URL("/", origin).toString();
  if (secret) {
    try {
      const out = await acceptClick(await adsDb(), token, url.searchParams.get("to") ?? "site", url.searchParams.get("lang") ?? "en", {
        userAgent: request.headers.get("user-agent"),
        purpose: request.headers.get("sec-purpose") ?? request.headers.get("purpose"),
      }, { secret, env: adsEnvironment(), origin });
      location = out.location;
    } catch (error) {
      console.error("[ads] click failed", (error as Error).message);
    }
  }
  const res = NextResponse.redirect(location, 302);
  res.headers.set("Cache-Control", "no-store");
  res.headers.set("X-Robots-Tag", "noindex, nofollow");
  res.headers.set("Referrer-Policy", "strict-origin");
  return res;
}
