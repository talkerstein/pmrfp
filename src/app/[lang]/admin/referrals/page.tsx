import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/access/access";
import { vpsAppDatabase } from "@/lib/d1/http-binding";
import { isVpsLiveCustomerAuth } from "@/lib/d1/staging-config";
import { PageHeader, StatCard } from "@/components/dashboard/stat-card";
import { EmptyState } from "@/components/public/empty-state";
import { AdminTable } from "@/components/admin/admin-table";
import { TableCell, TableRow } from "@/components/ui/table";
import { setLangFrom } from "@/i18n/server";
import { adminReferralReport, type AdminReferralReport } from "@/lib/referrals/store";

export const metadata: Metadata = { title: "Referrals · Admin · PMRFP" };

type SP = Promise<Record<string, string | undefined>>;

const SOURCE: Record<string, string> = { link: "Referral link", collaborator_invite: "Collaborator invite" };
const FLAG: Record<string, string> = { same_company_domain: "Same company domain (not counted)" };

const pct = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : "—");

/**
 * Admin: member referrals. Visits to /r/<code>, accounts credited to a
 * member's link, how many finished their profile and how many pay. Paid and
 * profile status are read live from subscriptions and the company profile,
 * so they are never stale. No rewards are attached (rewards stay off).
 */
export default async function AdminReferralsPage({ params, searchParams }: { params: Promise<object>; searchParams: SP }) {
  await setLangFrom(params);
  const session = await requireRole(["admin", "super_admin"]);
  if (isVpsLiveCustomerAuth() && session.profile.status !== "active") notFound();
  const sp = await searchParams;
  const days = sp.days === "7" ? 7 : sp.days === "90" ? 90 : 30;

  let report: AdminReferralReport | null = null;
  let error = false;
  if (isVpsLiveCustomerAuth()) {
    try {
      report = await adminReferralReport(vpsAppDatabase(), days);
    } catch {
      error = true;
    }
  }

  const header = <PageHeader title="Referrals" description="Member referral links: visits, sign-ups credited to a member, completed profiles and paid conversions. No reward is attached to a referral." />;
  if (!report) {
    return (
      <div>
        {header}
        <p className="mb-4 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
          {error ? "Couldn't read the referral tables." : "Referral tables are not on the database yet (deploy/vps/member-growth.sql, applied by Dev). Until then the dashboard card is hidden and /r/<code> goes straight to sign-up."}
        </p>
      </div>
    );
  }

  const { totals } = report;
  const maxDay = Math.max(1, ...report.clicksByDay.map((d) => d.clicks));
  return (
    <div>
      {header}
      <div className="mb-6 grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <StatCard label="Members with a link" value={totals.codes} />
        <StatCard label="Link visits (all time)" value={totals.clicks} />
        <StatCard label="Joined" value={totals.joined} hint={`${pct(totals.joined, totals.clicks)} of visits`} />
        <StatCard label="Finished profile" value={totals.profileComplete} hint={`${pct(totals.profileComplete, totals.joined)} of joined`} />
        <StatCard label="Paying" value={totals.paid} hint={`${pct(totals.paid, totals.joined)} of joined`} />
        <StatCard label="Flagged (not counted)" value={totals.flagged} hint="Same company domain as the member" />
      </div>

      <section className="mb-8">
        <div className="mb-2 flex items-baseline justify-between">
          <h2 className="text-base font-semibold">Link visits by day</h2>
          <p className="text-xs text-muted-foreground">
            Last <a className="underline" href="?days=7">7</a> · <a className="underline" href="?days=30">30</a> · <a className="underline" href="?days=90">90</a> days (showing {days})
          </p>
        </div>
        {report.clicksByDay.length === 0 ? (
          <p className="text-sm text-muted-foreground">No visits in this window.</p>
        ) : (
          <div className="flex h-24 items-end gap-0.5 rounded-lg border border-border bg-card p-3" aria-label="Referral link visits by day">
            {report.clicksByDay.map((d) => (
              <div key={d.day} title={`${d.day}: ${d.clicks}`} className="flex-1 rounded-t bg-indigo-400" style={{ height: `${Math.max(4, (d.clicks / maxDay) * 100)}%` }} />
            ))}
          </div>
        )}
      </section>

      <section className="mb-8">
        <h2 className="mb-2 text-base font-semibold">Top referrers</h2>
        {report.top.length === 0 ? (
          <EmptyState title="No referrals yet" description="When a member's link brings in a new account, the member shows up here." />
        ) : (
          <AdminTable columns={["Member", "Email", "Visits", "Joined", "Finished profile", "Paying"]}>
            {report.top.map((r) => (
              <TableRow key={r.userId}>
                <TableCell>{r.name || "—"}</TableCell>
                <TableCell className="text-muted-foreground">{r.email}</TableCell>
                <TableCell>{r.clicks}</TableCell>
                <TableCell>{r.joined}</TableCell>
                <TableCell>{r.profileComplete}</TableCell>
                <TableCell>{r.paid}</TableCell>
              </TableRow>
            ))}
          </AdminTable>
        )}
      </section>

      <section>
        <h2 className="mb-2 text-base font-semibold">Recent referred accounts</h2>
        {report.recent.length === 0 ? (
          <p className="text-sm text-muted-foreground">None yet.</p>
        ) : (
          <AdminTable columns={["Joined", "New account", "Role", "Company", "Referred by", "Source", "Profile", "Paying", "Flag"]}>
            {report.recent.map((r) => (
              <TableRow key={r.referredUserId}>
                <TableCell className="whitespace-nowrap">{r.createdAt.slice(0, 10)}</TableCell>
                <TableCell>
                  {r.referredName || "—"}
                  <div className="text-xs text-muted-foreground">{r.referredEmail}</div>
                </TableCell>
                <TableCell>{r.referredRole}</TableCell>
                <TableCell>{r.orgSlug ? <a className="underline" href={`/directory/${r.orgSlug}`}>{r.orgName}</a> : r.orgName || "—"}</TableCell>
                <TableCell>
                  {r.referrerName || "—"}
                  <div className="text-xs text-muted-foreground">{r.referrerEmail}</div>
                </TableCell>
                <TableCell>{SOURCE[r.source] ?? r.source}</TableCell>
                <TableCell>{r.profileComplete ? "Complete" : "In progress"}</TableCell>
                <TableCell>{r.paid ? "Yes" : "No"}</TableCell>
                <TableCell className="text-amber-800">{r.flag ? FLAG[r.flag] ?? r.flag : ""}</TableCell>
              </TableRow>
            ))}
          </AdminTable>
        )}
      </section>
    </div>
  );
}
