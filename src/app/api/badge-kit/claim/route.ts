import { after, NextResponse } from "next/server";
import { getSession } from "@/lib/access/access";
import { isVpsLiveCustomerAuth } from "@/lib/d1/staging-config";
import { badgeEligible, checkKitRequest, claimDetail, parseClaimBody } from "@/lib/badge/kit";
import { recordGrowthEvent } from "@/lib/growth/member-tables";
import { checkBeaconLimit, rateLimitResponse, requestIp } from "@/lib/rate-limit";

/**
 * POST /api/badge-kit/claim {theme, platform}: a signed-in member copied
 * their own company's badge code on /dashboard/badge (lib/badge/kit). Counts
 * one "badge_claim" after the response; never fails the copy. Same-origin
 * only, members of an approved, public company only, no body over 512 bytes.
 */
const NO_STORE = { "Cache-Control": "no-store" };
const empty = (status: number) => new NextResponse(null, { status, headers: NO_STORE });

export async function POST(request: Request) {
  const native = isVpsLiveCustomerAuth();
  const check = checkKitRequest(request, { liveOrigin: native ? "https://pmrfp.com" : null });
  if (!check.ok) return empty(check.status);

  const limited = await checkBeaconLimit(requestIp(request));
  if (limited) return rateLimitResponse(limited);

  const session = await getSession().catch(() => null);
  const org = session?.organization ?? null;
  if (!session || !org || !badgeEligible(org) || session.profile.status !== "active") return empty(403);

  let text: string;
  try {
    text = await request.text();
  } catch {
    return empty(400);
  }
  const claim = parseClaimBody(text);
  if (!claim) return empty(400);

  after(() => recordGrowthEvent({ kind: "badge_claim", userId: session.userId, organizationId: org.id, detail: claimDetail(claim.theme, claim.platform) }));
  return empty(204);
}
