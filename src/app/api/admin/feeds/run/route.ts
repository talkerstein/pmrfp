import { after, NextResponse } from "next/server";
import { getSession, isAdminRole } from "@/lib/access/access";
import { logAudit } from "@/lib/audit";
import { matchesCustomerOrigin } from "@/lib/d1/staging-config";
import { importRunning, runImportNow, runNowUrl } from "@/lib/feeds/run-now";
import { IMPORT_JOBS } from "@/lib/feeds/schedule";

/**
 * Admin "Run now" for one data import (the button on /admin/feed-health):
 * POST { job } where job is a key of IMPORT_JOBS. Answers at once; the import
 * then runs in the background exactly as the server's timer would run it, and
 * writes its result to feed_health. Active admins only, same-origin only.
 * Email jobs are not data imports and cannot be started here.
 */
export async function POST(request: Request) {
  const session = await getSession().catch(() => null);
  if (!session || !isAdminRole(session.profile.primary_role) || session.profile.status !== "active") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (!matchesCustomerOrigin(request)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const body = (await request.json().catch(() => null)) as { job?: unknown } | null;
  const job = typeof body?.job === "string" ? body.job : "";
  if (!Object.hasOwn(IMPORT_JOBS, job)) return NextResponse.json({ error: "Not a data import" }, { status: 400 });
  if (!runNowUrl(job)) return NextResponse.json({ error: "This server cannot start imports (no cron secret)." }, { status: 503 });
  if (importRunning(job)) return NextResponse.json({ error: "That import is already running." }, { status: 409 });

  const actorUserId = session.userId;
  after(async () => {
    const result = await runImportNow(job);
    await logAudit({ actorUserId, action: "feed.run_now", entityType: "feed_health", entityId: job, metadata: { ...result } });
  });
  return NextResponse.json({ started: job }, { status: 202 });
}
