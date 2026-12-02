import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "@/i18n/link";
import { requireRole, isDemoMode } from "@/lib/access/access";
import { isServiceConfigured } from "@/lib/supabase/config";
import { PageHeader, DemoBanner, StatCard } from "@/components/dashboard/stat-card";
import { EmptyState } from "@/components/public/empty-state";
import { AdminTable } from "@/components/admin/admin-table";
import { TableCell, TableRow } from "@/components/ui/table";
import { setLangFrom } from "@/i18n/server";
import { listStalledSignups, type StalledRow } from "@/lib/lifecycle/server";
// Not a React hook, despite the name: aliased so the hooks lint rule leaves it alone.
import { useD1Lifecycle as d1Lifecycle } from "@/lib/lifecycle/d1";
import { STEP_LABEL, isStepId } from "@/lib/lifecycle/config";
import { STAGE_LABEL, stallCounts } from "@/lib/onboarding/steps";
import { agoLabel, isStage, recoveryQueue } from "@/lib/onboarding/recovery";

export const metadata: Metadata = { title: "Sign-up recovery · Admin · PMRFP" };
export const dynamic = "force-dynamic";

const ROLE: Record<string, string> = {
  trade: "Trade",
  supplier: "Supplier",
  property_manager: "Property manager",
  general_contractor: "General contractor",
};

/**
 * Admin: the sign-up recovery queue. Accounts from the last 30 days that
 * started onboarding and stalled (no company yet): who, the step they
 * stopped at, how long ago, what they were already sent, and a link to
 * their admin record. Read from onboarding_steps and lifecycle_sends by the
 * same code as /admin/lifecycle. This page only reads: it sends nothing and
 * changes nothing.
 */
export default async function SignupRecoveryPage({ params, searchParams }: { params: Promise<object>; searchParams: Promise<Record<string, string | undefined>> }) {
  await setLangFrom(params);
  const session = await requireRole(["admin", "super_admin"]);
  const native = d1Lifecycle();
  if (native && session.profile.status !== "active") notFound();
  const demo = isDemoMode() || (!native && !isServiceConfigured());
  const sp = await searchParams;
  const stage = isStage(sp.stage) ? sp.stage : null;

  let stalled: StalledRow[] = [];
  let error: string | null = null;
  const now = new Date();
  if (!demo) {
    ({ rows: stalled, error } = await listStalledSignups(now).catch(() => ({ rows: [], error: "Onboarding history could not be loaded. Refresh to try again." })));
  }
  const counts = stallCounts(stalled.map((r) => r.stage));
  const queue = recoveryQueue(stalled, now, stage);
  const lastDay = recoveryQueue(stalled, now).filter((r) => r.stoppedHours <= 24).length;
  const untouched = stalled.filter((r) => r.rescueSent.length === 0).length;
  const chip = (active: boolean) =>
    `rounded-full border px-3 py-1 text-xs font-medium ${active ? "border-teal-600 bg-teal-50 text-teal-900" : "border-border hover:border-teal-400"}`;

  return (
    <div>
      {demo && <DemoBanner />}
      <PageHeader
        title="Sign-up recovery"
        description="People who started signing up in the last 30 days and stopped before adding a company. Most recently stopped first. This page only reads: nothing is sent from here."
      />

      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <StatCard label="Stalled, last 30 days" value={stalled.length} />
        <StatCard label="Stopped in the last 24 hours" value={lastDay} />
        <StatCard label="No rescue email sent yet" value={untouched} />
      </div>

      {error ? (
        <p className="mb-4 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">Couldn&apos;t load: {error}</p>
      ) : stalled.length === 0 ? (
        <EmptyState
          title={demo ? "Demo mode: no data" : "Nobody is stalled"}
          description={demo ? "Connect the database to see stalled sign-ups." : "Every account from the last 30 days either finished onboarding or is an internal address."}
        />
      ) : (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-muted-foreground">Stopped at:</span>
            <Link href="/admin/signup-recovery" className={chip(!stage)}>All ({stalled.length})</Link>
            {counts.map((c) => (
              <Link key={c.stage} href={`/admin/signup-recovery?stage=${c.stage}`} className={chip(stage === c.stage)}>
                {STAGE_LABEL[c.stage]} ({c.count})
              </Link>
            ))}
          </div>

          <AdminTable columns={["Who", "Role", "Stopped at", "Stopped", "Signed up", "Already sent", "Next automatic step", ""]}>
            {queue.map((r) => (
              <TableRow key={r.userId}>
                <TableCell className="text-xs">
                  <Link href={r.adminHref} className="font-medium text-teal-800 underline-offset-2 hover:underline">
                    {r.name?.trim() || "Name not given"}
                  </Link>
                  <span className="block text-muted-foreground">{r.email}</span>
                  {r.company && <span className="block text-muted-foreground">{r.company}</span>}
                </TableCell>
                <TableCell className="text-xs">{ROLE[r.role] ?? r.role}{r.provider === "google" ? " (Google)" : ""}</TableCell>
                <TableCell className="max-w-xs whitespace-normal text-xs">{r.stoppedAtStep}</TableCell>
                <TableCell className="text-xs" title={r.tracked ? "Since their last tracked onboarding step" : "No step tracked after sign-up: this is the account's age"}>
                  {agoLabel(r.stoppedHours)} ago{r.tracked ? "" : " *"}
                </TableCell>
                <TableCell className="text-xs text-muted-foreground">{agoLabel(r.signedUpHours)} ago</TableCell>
                <TableCell className="max-w-xs whitespace-normal text-xs">
                  {r.rescueSent.length ? r.rescueSent.map((s) => (isStepId(s) ? STEP_LABEL[s] : s)).join(", ") : "Nothing"}
                </TableCell>
                <TableCell className="max-w-xs whitespace-normal text-xs text-muted-foreground">{r.next}</TableCell>
                <TableCell className="text-xs">
                  <Link href={r.adminHref} className="font-medium text-primary hover:underline">Open record</Link>
                </TableCell>
              </TableRow>
            ))}
          </AdminTable>
          <p className="mt-3 text-xs text-muted-foreground">
            * No onboarding step was tracked after sign-up, so the time shown is the account&apos;s age. &quot;Next automatic step&quot; is what the
            rescue emails would do if they are switched on; this page does not send them. Internal and test addresses are hidden. To copy a
            personal note for someone, use{" "}
            <Link href="/admin/lifecycle" className="font-medium text-primary hover:underline">Lifecycle Emails</Link>.
          </p>
        </>
      )}
    </div>
  );
}
