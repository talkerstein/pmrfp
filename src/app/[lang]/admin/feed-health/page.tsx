import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/access/access";
import { PageHeader, StatCard } from "@/components/dashboard/stat-card";
import { AdminTable } from "@/components/admin/admin-table";
import { RunImportButton } from "@/components/admin/run-import-button";
import { TableCell, TableRow } from "@/components/ui/table";
import { setLangFrom } from "@/i18n/server";
import { isVpsLiveCustomerAuth } from "@/lib/d1/staging-config";
import { vpsAppDatabase } from "@/lib/d1/http-binding";
import { readFeedHealth, type FeedHealthRow } from "@/lib/feeds/health";
import { IMPORT_JOBS, isStale } from "@/lib/feeds/schedule";

export const metadata: Metadata = { title: "Feed Health · Admin · PMRFP" };
export const dynamic = "force-dynamic";

const COUNTRY: Record<string, string> = { CA: "Canada", US: "United States" };
const day = (iso: string | null) => (iso ? `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC` : "never");

/**
 * Admin: one row per scheduled data feed (tenders, awards, permits, major
 * projects) from the feed_health table every import writes on the live D1
 * stack. Canada first, then the US. English only (admin screen).
 */
export default async function AdminFeedHealthPage({ params }: { params: Promise<object> }) {
  await setLangFrom(params);
  const session = await requireRole(["admin", "super_admin"]);
  const native = isVpsLiveCustomerAuth();
  if (native && session.profile.status !== "active") notFound();
  let rows: FeedHealthRow[] = [];
  let missing = !native;
  if (native) {
    try {
      rows = await readFeedHealth(vpsAppDatabase());
    } catch {
      missing = true;
    }
  }
  const now = new Date();
  const stale = rows.filter((row) => isStale(row, now));
  const failing = rows.filter((row) => row.last_status === "error");
  const neverRan = Object.keys(IMPORT_JOBS).filter((job) => !rows.some((row) => row.job === job));
  const groups = ["CA", "US", null].map((country) => ({
    country,
    rows: rows.filter((row) => (row.country ?? null) === country),
  })).filter((group) => group.rows.length);

  return (
    <>
      <PageHeader
        title="Feed health"
        description="Every scheduled import of tenders, contract awards, permits and major projects: when it last ran, when it last succeeded, what it added, changed or removed, and its last error."
      />
      {missing && (
        <p className="mb-4 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
          {native
            ? "Feed health could not be loaded. The feed_health table may not exist yet (deploy/vps/feed-health.sql)."
            : "Feed health is recorded on the live D1 stack only."}
        </p>
      )}
      <div className="mb-6 grid gap-4 sm:grid-cols-4">
        <StatCard label="Feeds reporting" value={rows.length} />
        <StatCard label="Stale (no good run in time)" value={stale.length} />
        <StatCard label="Failing now" value={failing.length} />
        <StatCard label="Jobs with no report yet" value={neverRan.length} />
      </div>
      {native && (
        <section className="mb-8">
          <h2 className="mb-1 text-lg font-semibold">Run an import now</h2>
          <p className="mb-3 text-sm text-muted-foreground">
            Starts the same run the server does on its schedule. It works in the background and can take a few
            minutes: reload this page to see the result in the tables below. These jobs only import data; none sends email.
          </p>
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {Object.entries(IMPORT_JOBS).map(([job, cadence]) => {
              const feeds = rows.filter((row) => row.job === job).map((row) => row.feed);
              return (
                <li key={job} className="flex items-start justify-between gap-3 rounded-lg border border-border bg-card px-3 py-2">
                  <div className="min-w-0">
                    <div className="text-sm font-medium">{job}</div>
                    <div className="truncate text-xs text-muted-foreground" title={feeds.join(", ")}>
                      {cadence}{feeds.length ? ` · ${feeds.join(", ")}` : " · no report yet"}
                    </div>
                  </div>
                  <RunImportButton job={job} />
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {groups.map((group) => (
        <section key={group.country ?? "other"} className="mb-8">
          <h2 className="mb-2 text-lg font-semibold">{group.country ? COUNTRY[group.country] : "Other"}</h2>
          <AdminTable columns={["Feed", "Job", "Last run", "Last success", "Seen", "Added", "Updated", "Removed", "Notes"]}>
            {group.rows.map((row) => {
              const late = isStale(row, now);
              return (
                <TableRow key={row.feed}>
                  <TableCell className="font-medium">{row.feed}</TableCell>
                  <TableCell className="text-xs">{row.job}</TableCell>
                  <TableCell className="whitespace-nowrap text-xs">
                    {day(row.last_run_at)}
                    <div className={row.last_status === "error" ? "font-medium text-red-700" : row.last_status === "partial" ? "text-amber-800" : "text-muted-foreground"}>
                      {row.last_status}{row.consecutive_failures > 1 ? ` · ${row.consecutive_failures} failures in a row` : ""}
                    </div>
                  </TableCell>
                  <TableCell className={`whitespace-nowrap text-xs ${late ? "font-medium text-red-700" : ""}`}>
                    {day(row.last_success_at)}{late ? " · stale" : ""}
                  </TableCell>
                  <TableCell>{row.rows_seen.toLocaleString("en-CA")}</TableCell>
                  <TableCell>{row.rows_added.toLocaleString("en-CA")}</TableCell>
                  <TableCell>{row.rows_updated.toLocaleString("en-CA")}</TableCell>
                  <TableCell>{row.rows_removed.toLocaleString("en-CA")}</TableCell>
                  <TableCell className="max-w-[320px] text-xs text-muted-foreground">
                    {row.last_note && row.last_status !== "error" && (
                      <div className="truncate" title={row.last_note}>{row.last_note}</div>
                    )}
                    {row.last_error && (
                      <div className="truncate" title={row.last_error}>
                        Last error{row.last_error_at ? ` (${row.last_error_at.slice(0, 10)})` : ""}: {row.last_error}
                      </div>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </AdminTable>
        </section>
      ))}
      {neverRan.length > 0 && (
        <>
          <h2 className="mb-2 mt-8 text-lg font-semibold">Jobs with no report yet</h2>
          <p className="text-sm text-muted-foreground">
            No feed has reported from these jobs. Either the VPS timer is off or the job has not reached its scheduled day:{" "}
            {neverRan.join(", ")}.
          </p>
        </>
      )}
    </>
  );
}
