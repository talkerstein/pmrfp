import { NextResponse } from "next/server";
import { getSessionUserId } from "@/lib/access/access";
import { vpsAppDatabase } from "@/lib/d1/http-binding";
import { isVpsLiveCustomerAuth } from "@/lib/d1/staging-config";
import { directLink } from "@/lib/campaigns/holiday-2026/email";
import { isSendRef, isTaskKey, recordClick, sendByRef, taskPath } from "@/lib/campaigns/holiday-2026/store";
import { BOT_UA } from "@/lib/tracking/privacy";

/**
 * A button in the holiday email. Counts the click for that send (people
 * only: link scanners and previews are skipped), then opens the right
 * dashboard page. Signed out, it goes to sign-in first and comes back to that
 * page afterwards. The URL carries a random send token, never an id or an
 * address; an unknown token still lands somewhere useful.
 */
export async function GET(request: Request, { params }: { params: Promise<{ ref: string; key: string }> }) {
  const { ref, key } = await params;
  const url = new URL(request.url);
  const base = url.origin;
  if (!isTaskKey(key)) return redirect(directLink(base, "/", "home"));

  let variant: Parameters<typeof taskPath>[1] = null;
  if (isSendRef(ref) && isVpsLiveCustomerAuth()) {
    try {
      const db = vpsAppDatabase();
      const send = await sendByRef(db, ref);
      if (send) {
        variant = send.variant;
        if (!BOT_UA.test(request.headers.get("user-agent") ?? "")) await recordClick(db, send, ref, key);
      }
    } catch {
      // Counting is best-effort; the reader still gets where they were going.
    }
  }
  const path = taskPath(key, variant) ?? "/";
  const signedIn = await getSessionUserId().catch(() => null);
  if (signedIn) return redirect(directLink(base, path, key));
  const signIn = new URL(directLink(base, "/sign-in", key));
  signIn.searchParams.set("next", path);
  return redirect(signIn.toString());
}

function redirect(to: string) {
  const res = NextResponse.redirect(to, 302);
  res.headers.set("X-Robots-Tag", "noindex, nofollow");
  res.headers.set("Cache-Control", "no-store");
  return res;
}
