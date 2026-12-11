import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { isVpsLiveCustomerAuth } from "@/lib/d1/staging-config";
import { vpsAppDatabase } from "@/lib/d1/http-binding";
import { getSession, isAdminRole } from "@/lib/access/access";
import { runCspImport } from "@/lib/csp/run";
import { CSP_TAG } from "@/lib/csp/store";

// A first run with ?days=30 reads about 55 list pages, 3 seconds apart: under 3 minutes.
export const maxDuration = 300;

/**
 * Ontario completion notices (Certificates of Substantial Performance, Form 9)
 * from Ontario Construction News. Daily timer at 13:15 UTC.
 *
 * OFF until CSP_OCN_ENABLED=1 is set on the app (the publisher's terms bar
 * commercial reuse without their yes) and Dev applies
 * deploy/vps/csp-notices.sql. While off, the run fetches nothing and
 * feed_health shows "skipped".
 *
 * Options: ?dry=1 (fetch and parse, write nothing; at most 3 list pages while
 * the import is off), ?days=30 (back-fill the last month; default 7),
 * ?pages=N (cap list pages). Bearer CRON_SECRET, or a signed-in admin.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    const session = await getSession().catch(() => null);
    if (!session || !isAdminRole(session.profile.primary_role) || session.profile.status === "suspended") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }
  const q = new URL(request.url).searchParams;
  const dry = q.get("dry") === "1";
  const db = isVpsLiveCustomerAuth() ? vpsAppDatabase() : null;
  const report = await runCspImport({
    db,
    dry,
    today: new Date().toISOString().slice(0, 10),
    days: Number(q.get("days")) || undefined,
    maxPages: Number(q.get("pages")) || undefined,
  });
  if (!dry && report.written) revalidateTag(CSP_TAG, "max");
  return NextResponse.json(report, { status: report.error ? 500 : 200 });
}
