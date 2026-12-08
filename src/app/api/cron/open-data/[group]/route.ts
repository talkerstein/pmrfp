import { isVpsLiveCustomerAuth } from "@/lib/d1/staging-config";
import { vpsAppDatabase } from "@/lib/d1/http-binding";
import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { getSession, isAdminRole } from "@/lib/access/access";
import { createServiceClient } from "@/lib/supabase/service";
import { isServiceConfigured } from "@/lib/supabase/config";
import { jobsFor, runJobs } from "@/lib/open-data/run";

// Weekly: 6 cities x a few requests each, Chicago (3 requests, ~30 s: the last 35 days), plus Calgary (~27 requests at one a
// second and ~22,000 rows to write) and Regina (3 files, 10 s apart). Monthly: 4 small requests.
export const maxDuration = 300;

/**
 * Open-data imports (Vercel cron), batch 1. Groups:
 *   weekly   city permit leads (ArcGIS pilot cities, Calgary on Socrata, Red Deer, Regina)
 *   monthly  Calgary contractor activity + Toronto capital project pipeline
 * Options: ?dry=1 (fetch and report, write nothing, works without the
 * service key), ?source=<source key or city key>, ?limit=N (raw rows per city).
 * Protect with CRON_SECRET if set (signed-in admins may also call it).
 * Vancouver and the federal contracts file are local scripts, not crons
 * (scripts/run-open-data.mjs, scripts/import-federal-contracts.mjs).
 */
export async function GET(request: Request, { params }: { params: Promise<{ group: string }> }) {
  const { group } = await params;
  if (group !== "weekly" && group !== "monthly") return NextResponse.json({ error: "Unknown group" }, { status: 404 });

  const secret = process.env.CRON_SECRET;
  if (secret && request.headers.get("authorization") !== `Bearer ${secret}`) {
    const session = await getSession().catch(() => null);
    if (!session || !isAdminRole(session.profile.primary_role) || session.profile.status === "suspended") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }
  const q = new URL(request.url).searchParams;
  const dry = q.get("dry") === "1";
  const d1 = isVpsLiveCustomerAuth();
  if (!isServiceConfigured() && !d1 && !dry) return NextResponse.json({ skipped: "no service client" });

  const today = new Date().toISOString().slice(0, 10);
  const db = dry ? null : d1 ? vpsAppDatabase() : createServiceClient();
  const { reports, failed } = await runJobs(jobsFor(group, q.get("source")), {
    today,
    db,
    only: q.get("source"),
    limit: Number(q.get("limit")) || undefined,
  });
  // Pages that show this data keep a 24 h cache; mark them stale so the next visit refreshes (stale-while-revalidate).
  if (db) revalidateTag("open-data", "max");
  return NextResponse.json({ dry, group, today, sources: reports }, { status: failed && failed === reports.length ? 500 : 200 });
}
