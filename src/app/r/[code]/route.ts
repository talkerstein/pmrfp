import { NextResponse } from "next/server";
import { vpsAppDatabase } from "@/lib/d1/http-binding";
import { isVpsLiveCustomerAuth } from "@/lib/d1/staging-config";
import { countReferralClick } from "@/lib/referrals/store";
import { isRefCode, refCookieValue, REF_COOKIE, REF_COOKIE_DAYS, REF_UTM } from "@/lib/referrals/rules";
import { BOT_UA, optedOut } from "@/lib/tracking/privacy";

/**
 * A member's referral link, pmrfp.com/r/<code>. Counts the visit (people
 * only, codes that exist only), remembers the code in a first-party cookie
 * so the account made in this browser is credited, then sends the visitor to
 * sign-up with the referral UTM tags. Browsers that send Do-Not-Track or
 * Global Privacy Control get no cookie and no count, like the rest of the
 * site's attribution. Unknown codes still land on sign-up, uncounted.
 */
export async function GET(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code: raw } = await params;
  const code = raw.toLowerCase();
  const url = new URL(request.url);
  const dest = new URL("/sign-up", url);
  for (const [k, v] of Object.entries(REF_UTM)) dest.searchParams.set(k, v);
  const res = NextResponse.redirect(dest, 302);
  res.headers.set("X-Robots-Tag", "noindex, nofollow");
  res.headers.set("Cache-Control", "no-store");

  const bot = BOT_UA.test(request.headers.get("user-agent") ?? "");
  if (!isRefCode(code) || bot || optedOut(request.headers)) return res;

  if (isVpsLiveCustomerAuth()) {
    try {
      await countReferralClick(code, vpsAppDatabase());
    } catch {
      // Counting is best-effort; the visitor still gets to sign-up.
    }
  }
  res.cookies.set(REF_COOKIE, refCookieValue(code, Date.now()), {
    path: "/",
    maxAge: 60 * 60 * 24 * REF_COOKIE_DAYS,
    sameSite: "lax",
    httpOnly: true,
    secure: url.protocol === "https:",
  });
  return res;
}
