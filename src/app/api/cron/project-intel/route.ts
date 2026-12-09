import { NextResponse } from "next/server";
import { intelAvailability } from "@/lib/project-intel/db";
import { collectSource, type CollectReport } from "@/lib/project-intel/collect/run";
import { COLLECTED_SOURCES } from "@/lib/project-intel/sources/registry";

/**
 * Project intelligence collector: every source in COLLECTED_SOURCES, one
 * after another, each incremental and restartable (a run that hits its time
 * budget saves a checkpoint and the next run resumes there). A source the
 * publisher restricts is stopped, not retried. Bearer CRON_SECRET.
 *
 * Off until Dev applies deploy/vps/project-intelligence.sql: the route then
 * reports tables_missing and writes nothing.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const avail = await intelAvailability();
  if (!avail.ok) return NextResponse.json({ skipped: avail.reason });
  const only = new URL(request.url).searchParams.get("source");
  const reports: CollectReport[] = [];
  for (const def of COLLECTED_SOURCES) {
    if (only && def.id !== only) continue;
    reports.push(await collectSource(def, { db: avail.db, timeBudgetMs: 50_000 }));
  }
  const failed = reports.some((r) => r.outcome === "error");
  return NextResponse.json({ reports }, { status: failed ? 500 : 200 });
}
