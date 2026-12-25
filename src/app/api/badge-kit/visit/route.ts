import { after, NextResponse } from "next/server";
import { isVpsLiveCustomerAuth } from "@/lib/d1/staging-config";
import { getBadgeInfo } from "@/lib/badge/data";
import { checkKitRequest, parseVisitBody } from "@/lib/badge/kit";
import { recordGrowthEvent } from "@/lib/growth/member-tables";
import { checkBeaconLimit, rateLimitResponse, requestIp } from "@/lib/rate-limit";

/**
 * POST /api/badge-kit/visit {slug}: a company profile was opened from a
 * badge link (utm_source=badge; components/badge/badge-visit-beacon). Counts
 * one "badge_visit" for that company, after the response. Approved, public
 * companies only; no user, no cookie, nothing personal is kept. Same-origin,
 * bots and Do-Not-Track / Global Privacy Control browsers are not counted.
 */
const NO_STORE = { "Cache-Control": "no-store" };
const empty = (status: number) => new NextResponse(null, { status, headers: NO_STORE });

export async function POST(request: Request) {
  const check = checkKitRequest(request, { liveOrigin: isVpsLiveCustomerAuth() ? "https://pmrfp.com" : null });
  if (!check.ok) return empty(check.status);

  const limited = await checkBeaconLimit(requestIp(request));
  if (limited) return rateLimitResponse(limited);

  let text: string;
  try {
    text = await request.text();
  } catch {
    return empty(400);
  }
  const slug = parseVisitBody(text);
  if (!slug) return empty(400);

  after(async () => {
    const info = await getBadgeInfo(slug).catch(() => null);
    if (info?.found && info.orgId) await recordGrowthEvent({ kind: "badge_visit", organizationId: info.orgId });
  });
  return empty(204);
}
