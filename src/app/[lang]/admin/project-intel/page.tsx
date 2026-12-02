import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/access/access";
import { PageHeader, StatCard } from "@/components/dashboard/stat-card";
import { AdminTable } from "@/components/admin/admin-table";
import { TableCell, TableRow } from "@/components/ui/table";
import { setLangFrom } from "@/i18n/server";
import { isVpsLiveCustomerAuth } from "@/lib/d1/staging-config";
import { intelAvailability } from "@/lib/project-intel/db";
import { listSourceStates, openReviews, type SourceState } from "@/lib/project-intel/store";
import { registryCounts, SOURCE_REGISTRY } from "@/lib/project-intel/sources/registry";
import { intelAdminSummary, type IntelAdminSummary } from "@/lib/project-intel/admin";
import { ASK_ALLOWANCE } from "@/lib/project-intel/ask/usage";

export const metadata: Metadata = { title: "Project intelligence · Admin · PMRFP" };
export const dynamic = "force-dynamic";

const day = (iso: string | null) => (iso ? `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC` : "never");

/**
 * Admin: the source registry (what is integrated, tested, configured,
 * proposed, blocked or manual, and why), each collector's state, the review
 * queue, matching conflicts, and Ask usage over the last 30 days.
 * English only (admin screen).
 */
export default async function AdminProjectIntelPage({ params }: { params: Promise<object> }) {
  await setLangFrom(params);
  const session = await requireRole(["admin", "super_admin"]);
  if (isVpsLiveCustomerAuth() && session.profile.status !== "active") notFound();
  const avail = await intelAvailability();
  let states: SourceState[] = [];
  let reviews: Awaited<ReturnType<typeof openReviews>> = [];
  let summary: IntelAdminSummary | null = null;
  if (avail.ok) {
    const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
    [states, reviews, summary] = await Promise.all([listSourceStates(avail.db), openReviews(avail.db), intelAdminSummary(avail.db, since)]);
  }
  const counts = registryCounts();

  return (
    <>
      <PageHeader
        title="Project intelligence"
        description="Sources, collectors, the review queue, matching conflicts and Ask usage. A source counts as integrated only after real records have passed through the whole pipeline in production."
      />
      {!avail.ok && (
        <p className="mb-4 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
          {avail.reason === "tables_missing"
            ? "The project intelligence tables are not in the live database yet (deploy/vps/project-intelligence.sql, applied by Dev). The registry below is static."
            : "Project intelligence runs on the live D1 stack only."}
        </p>
      )}
      <div className="mb-6 grid gap-4 sm:grid-cols-6">
        {(["integrated", "tested", "configured", "proposed", "blocked", "manual"] as const).map((s) => <StatCard key={s} label={`Sources ${s}`} value={counts[s] ?? 0} />)}
      </div>

      {summary && (
        <>
          <div className="mb-6 grid gap-4 sm:grid-cols-4">
            <StatCard label="Projects" value={summary.projects} />
            <StatCard label="Ask questions (30 days)" value={summary.totals.questions} />
            <StatCard label="Units charged (30 days)" value={summary.totals.units} />
            <StatCard label="Units per useful answer" value={summary.totals.costPerUseful == null ? "–" : summary.totals.costPerUseful.toFixed(2)} />
          </div>
          <section className="mb-8">
            <h2 className="mb-2 text-lg font-semibold">Collectors</h2>
            <AdminTable columns={["Source", "Status", "Last success", "Resource version", "Seen / new / changed / missing / rejected", "Last error"]}>
              {states.map((s) => (
                <TableRow key={s.sourceId}>
                  <TableCell className="font-medium">{s.sourceId}</TableCell>
                  <TableCell className={s.status === "error" || s.status === "blocked" ? "font-medium text-red-700" : ""}>{s.status}{s.consecutiveFailures > 1 ? ` · ${s.consecutiveFailures} failures` : ""}</TableCell>
                  <TableCell className="whitespace-nowrap text-xs">{day(s.lastSuccessAt)}</TableCell>
                  <TableCell className="text-xs">{s.resourceVersion ?? "–"}</TableCell>
                  <TableCell className="text-xs">{[s.rowsSeen, s.rowsNew, s.rowsChanged, s.rowsMissing, s.rowsRejected].join(" / ")}</TableCell>
                  <TableCell className="max-w-[320px] truncate text-xs" title={s.lastError ?? ""}>{s.lastError ? `${day(s.lastErrorAt)}: ${s.lastError}` : ""}</TableCell>
                </TableRow>
              ))}
            </AdminTable>
          </section>
          <section className="mb-8">
            <h2 className="mb-2 text-lg font-semibold">Review queue ({reviews.length})</h2>
            <AdminTable columns={["Opened", "Source", "Kind", "Detail"]}>
              {reviews.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="whitespace-nowrap text-xs">{day(r.created_at)}</TableCell>
                  <TableCell className="text-xs">{r.source_id}</TableCell>
                  <TableCell className="text-xs font-medium">{r.kind}</TableCell>
                  <TableCell className="max-w-[480px] text-xs">{r.detail}</TableCell>
                </TableRow>
              ))}
            </AdminTable>
          </section>
          <section className="mb-8">
            <h2 className="mb-2 text-lg font-semibold">Matching</h2>
            <p className="mb-2 text-sm text-muted-foreground">
              Records: {summary.records.map((r) => `${r.kind} ${r.n.toLocaleString("en-CA")}`).join(" · ")}. Links: {summary.links.map((l) => `${l.role} ${l.relation} ${l.n}`).join(" · ")}.
            </p>
            <AdminTable columns={["Project", "Linked document", "Method", "Open"]}>
              {summary.conflicts.map((c) => (
                <TableRow key={`${c.slug}-${c.reference}`}>
                  <TableCell className="font-medium">{c.title}</TableCell>
                  <TableCell className="text-xs">{c.reference}</TableCell>
                  <TableCell className="text-xs">{c.method}</TableCell>
                  <TableCell className="text-xs"><a className="underline" href={`/project-intel/${c.slug}`}>view</a></TableCell>
                </TableRow>
              ))}
            </AdminTable>
          </section>
          <section className="mb-8">
            <h2 className="mb-2 text-lg font-semibold">Ask usage, last 30 days</h2>
            <p className="mb-2 text-sm text-muted-foreground">
              Allowance: {ASK_ALLOWANCE.paid} units a month on paid plans, {ASK_ALLOWANCE.trial} on a trial. Reused, clarifying, limited, insufficient and failed answers cost 0.
              Feedback: {summary.feedback.map((f) => `${f.label} ${f.n}`).join(" · ") || "none yet"}.
            </p>
            <AdminTable columns={["Organization", "Questions", "Answered", "Limited", "Insufficient", "Failed", "Clarify", "Reused", "Units", "City calls", "Useful", "Negative"]}>
              {summary.usage.map((u) => (
                <TableRow key={u.organizationId}>
                  <TableCell className="text-xs">{u.organizationId}</TableCell>
                  <TableCell>{u.questions}</TableCell>
                  <TableCell>{u.answered}</TableCell>
                  <TableCell>{u.limited}</TableCell>
                  <TableCell>{u.insufficient}</TableCell>
                  <TableCell className={u.failed ? "font-medium text-red-700" : ""}>{u.failed}</TableCell>
                  <TableCell>{u.clarifications}</TableCell>
                  <TableCell>{u.cached}</TableCell>
                  <TableCell>{u.units}</TableCell>
                  <TableCell>{u.externalCalls}</TableCell>
                  <TableCell>{u.useful}</TableCell>
                  <TableCell>{u.negative}</TableCell>
                </TableRow>
              ))}
            </AdminTable>
          </section>
        </>
      )}

      <section className="mb-8">
        <h2 className="mb-2 text-lg font-semibold">Source registry ({SOURCE_REGISTRY.length})</h2>
        <AdminTable columns={["Source", "Jurisdiction", "Status", "Method", "Licence", "Cadence", "Gaps / why"]}>
          {SOURCE_REGISTRY.map((s) => (
            <TableRow key={s.id}>
              <TableCell className="font-medium">{s.name}<div className="text-xs text-muted-foreground">{s.publisher}</div></TableCell>
              <TableCell className="text-xs">{s.jurisdiction}</TableCell>
              <TableCell className={s.status === "blocked" ? "font-medium text-red-700" : s.status === "tested" || s.status === "integrated" ? "font-medium text-emerald-800" : ""}>{s.status}</TableCell>
              <TableCell className="text-xs">{s.method}</TableCell>
              <TableCell className="text-xs">{s.licence.name}</TableCell>
              <TableCell className="text-xs">{s.cadence}</TableCell>
              <TableCell className="max-w-[420px] text-xs">{[s.note, ...s.gaps].filter(Boolean).join(" · ")}</TableCell>
            </TableRow>
          ))}
        </AdminTable>
      </section>
    </>
  );
}
