import { isVpsLiveCustomerAuth } from "@/lib/d1/staging-config";
import { vpsAppDatabase } from "@/lib/d1/http-binding";
import { revalidateTag } from "next/cache";
import { MAJOR_PROJECTS_TAG } from "@/lib/supabase/public-cache";
import { NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { isServiceConfigured } from "@/lib/supabase/config";
import { fundingMinValue, permitMinValue, type MajorProjectInput } from "./model";
import { sourcesFor } from "./registry";
import type { SourceGroup } from "./sources";
import { refreshLinkGroups } from "./links";
import { applySync, loadExisting, loadRegionLookup, planSummary, planSync } from "./sync";
import { feedNote, recordFeedHealth, type FeedRun } from "@/lib/feeds/health";

/**
 * One weekly major-projects import run (Vercel cron), shared by
 * /api/cron/major-projects (core) and /api/cron/major-projects/<group>
 * (funding, local). Canada only. Each source is fetched once, filtered
 * (permits >= MAJOR_PROJECT_PERMIT_MIN, default C$3M; funding lists and
 * capital plans >= MAJOR_PROJECT_FUNDING_MIN, default C$3M), then upserted
 * in small sequential batches. Rows a source stops listing are marked
 * stale, never deleted; a feed that suddenly shrinks by half marks nothing
 * stale. After a real run, cross-source link groups are recomputed.
 *
 *   ?dry=1          fetch + parse + plan, write nothing (works without the
 *                   service key too: then it only reports parsed counts)
 *   ?source=<key>   one source only, from any group (e.g. apps-toronto)
 * Protect with CRON_SECRET if set.
 */
export async function runMajorProjectImport(request: Request, group: SourceGroup): Promise<NextResponse> {
  const secret = process.env.CRON_SECRET;
  if (secret && request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const params = new URL(request.url).searchParams;
  const dry = params.get("dry") === "1";
  const only = params.get("source");
  const service = isServiceConfigured();
  const d1 = isVpsLiveCustomerAuth();
  if (!service && !d1 && !dry) return NextResponse.json({ skipped: "no service client" });

  const today = new Date().toISOString().slice(0, 10);
  const minValue = permitMinValue();
  const fundingMin = fundingMinValue();
  const db = d1 ? vpsAppDatabase() : service ? createServiceClient() : null;
  const regions = db ? await loadRegionLookup(db) : null;
  const sources = sourcesFor(group, only);
  const report: Record<string, unknown>[] = [];
  const health: FeedRun[] = [];
  const job = group === "core" ? "major-projects" : `major-projects/${group}`;
  let failed = 0;

  for (const source of sources) {
    const started = Date.now();
    let rows: MajorProjectInput[];
    try {
      rows = await source.collect({ today, minValue, fundingMin });
    } catch (e) {
      failed++;
      report.push({ source: source.key, error: e instanceof Error ? e.message : String(e) });
      health.push({ feed: source.key, job, country: "CA", status: "error", note: `fetch failed: ${feedNote(e)}`, ms: Date.now() - started });
      continue;
    }
    const entry: Record<string, unknown> = {
      source: source.key,
      parsed: rows.length,
      byStatus: countBy(rows, (r) => r.status),
      byProvince: countBy(rows, (r) => r.province ?? "?"),
      withValue: rows.filter((r) => r.estValueCad != null).length,
      ms: Date.now() - started,
    };
    if (db && regions) {
      try {
        const existing = await loadExisting(db, source.key);
        const plan = planSync({
          source: source.key,
          incoming: rows,
          existing,
          today,
          now: new Date().toISOString(),
          regionIdBySlug: regions.bySlug,
          provinceRegionId: regions.provinceRegionId,
        });
        Object.assign(entry, planSummary(plan));
        if (!dry) {
          await applySync(db, plan, today);
          health.push({
            feed: source.key, job, country: "CA", status: plan.staleGuardTripped ? "partial" : "ok",
            seen: rows.length, added: plan.inserts.length, updated: plan.updates.length, removed: plan.stale.length,
            note: plan.staleGuardTripped ? "feed shrank by half or more: nothing marked stale" : null,
            ms: Date.now() - started,
          });
        }
      } catch (e) {
        failed++;
        entry.error = e instanceof Error ? e.message : String(e);
        if (!dry) health.push({ feed: source.key, job, country: "CA", status: "error", seen: rows.length, note: `write failed: ${feedNote(e)}`, ms: Date.now() - started });
      }
    }
    if (dry) entry.sample = rows.slice(0, 2).map((r) => ({ name: r.name, city: r.city, value: r.estValueCad, status: r.status, category: r.category }));
    report.push(entry);
  }

  let links: Record<string, unknown> | null = null;
  if (db && !dry && failed < sources.length) {
    try {
      links = await refreshLinkGroups(db);
    } catch (e) {
      links = { error: e instanceof Error ? e.message : String(e) };
    }
  }

  if (d1 && !dry && failed < sources.length) revalidateTag(MAJOR_PROJECTS_TAG, "max");
  const recorded = d1 && !dry ? await recordFeedHealth(db, health) : "skipped";

  return NextResponse.json({ dry, group: only ? null : group, today, minValue, fundingMin, sources: report, links, health: recorded }, { status: failed && failed === sources.length ? 500 : 200 });
}

function countBy<T>(rows: readonly T[], key: (r: T) => string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of rows) out[key(r)] = (out[key(r)] ?? 0) + 1;
  return out;
}
