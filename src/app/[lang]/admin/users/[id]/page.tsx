import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "@/i18n/link";
import { requireRole, isDemoMode } from "@/lib/access/access";
import { PageHeader, DemoBanner } from "@/components/dashboard/stat-card";
import { StatusBadge } from "@/components/status-badge";
import { EmptyState } from "@/components/public/empty-state";
import { fmtDate } from "@/lib/admin/queries";
import { setLangFrom } from "@/i18n/server";
import { isVpsLiveCustomerAuth } from "@/lib/d1/staging-config";
import { LEAD_ID, loadLeadRecord, type LeadDetail } from "@/lib/registration/record";
import { leadFacts, missingLabel, qualifyLead, stageLabel, type LeadStage } from "@/lib/registration/lead";

export const metadata: Metadata = { title: "Account · Admin · PMRFP", robots: { index: false, follow: false } };

/** Synthetic record for demo mode only (no database). Fictional people and companies. */
const DEMO_LEAD_ID = "00000000-0000-4000-8000-000000000001";
const DEMO_LEAD: LeadDetail = {
  userId: DEMO_LEAD_ID, email: "alex@example.com", emailVerified: true, fullName: "Alex Morgan",
  role: "trade", buyerKind: null, company: "Example Electrical",
  categories: [{ slug: "electrical", name: "Electrical" }], regions: [{ slug: "york-region", name: "York Region" }],
  city: "Vaughan", province: "ON", country: "Canada", website: "https://example.com", phone: null,
  listingStatus: "approved", source: "Google (organic)", marketingConsent: false, method: "email",
  onboardingCompleted: true, status: "active", createdAt: "2026-11-29T12:00:00Z",
  orgId: null, orgSlug: null, orgType: "trade_company",
};

const STAGE_TONE: Record<LeadStage, string> = {
  qualified: "bg-teal-50 text-teal-900 border-teal-200",
  review: "bg-amber-50 text-amber-900 border-amber-200",
  pending: "bg-slate-50 text-slate-800 border-slate-200",
  not_applicable: "bg-slate-50 text-slate-600 border-slate-200",
};

/**
 * Admin: one account as a lead. The admin email's "Open this lead" button
 * lands here (lib/registration/lead adminLeadLink). Admin-only on the server;
 * an unknown or malformed id is a 404, never another account.
 */
export default async function AdminUserRecordPage({ params }: { params: Promise<{ lang: string; id: string }> }) {
  await setLangFrom(params);
  const admin = await requireRole(["admin", "super_admin"]);
  if (isVpsLiveCustomerAuth() && admin.profile.status !== "active") notFound();
  const { id } = await params;
  if (!LEAD_ID.test(id)) notFound();

  let lead: LeadDetail | null = null;
  let unavailable = false;
  if (isDemoMode()) {
    lead = id === DEMO_LEAD_ID ? DEMO_LEAD : null;
  } else {
    try {
      lead = await loadLeadRecord(id, admin.userId);
    } catch {
      unavailable = true;
    }
  }
  if (unavailable) {
    return (
      <>
        <PageHeader title="Account" description="One account and what PMRFP knows about it." />
        <EmptyState title="This account could not be loaded" description="Refresh to try again." />
      </>
    );
  }
  if (!lead) notFound();

  const q = qualifyLead(lead);
  const facts = leadFacts(lead, q);

  return (
    <>
      <PageHeader title={facts.who} description={facts.what} />
      {isDemoMode() && <DemoBanner />}
      <div className="mb-6 flex flex-wrap items-center gap-2 text-sm">
        <span className={`rounded-full border px-3 py-1 font-medium ${STAGE_TONE[q.stage]}`}>{stageLabel(q.stage)}</span>
        <StatusBadge status={lead.status} />
        <span className="text-muted-foreground">Joined {fmtDate(lead.createdAt)}</span>
      </div>

      {q.missing.length > 0 && (
        <section className="mb-6 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
          <h2 className="mb-1 font-semibold">Not a qualified lead yet. Missing:</h2>
          <ul className="list-disc pl-5">{q.missing.map((m) => <li key={m}>{missingLabel(m)}</li>)}</ul>
        </section>
      )}

      <section className="mb-6 overflow-x-auto rounded-lg border border-border">
        <table className="w-full text-sm">
          <tbody>
            {facts.rows.map(([k, v]) => (
              <tr key={k} className="border-b border-border last:border-0">
                <th scope="row" className="w-48 px-4 py-2 text-left align-top font-normal text-muted-foreground">{k}</th>
                <td className="px-4 py-2 break-words">{v}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <p className="mb-2 text-sm text-muted-foreground">{facts.status}</p>
      <p className="mb-6 text-xs text-muted-foreground">
        Qualified means: email verified, a person&apos;s name, setup finished, and for trades and suppliers a company, a category and a region.
        It does not mean a licence, insurance or a business registration was checked, or that they agreed to marketing.
      </p>

      <div className="flex flex-wrap gap-3 text-sm">
        {lead.orgSlug && lead.listingStatus === "approved" && (
          <Link href={`/directory/${lead.orgSlug}`} className="font-medium text-teal-700 underline">Public listing</Link>
        )}
        <Link href="/admin/users" className="font-medium text-teal-700 underline">All users</Link>
      </div>
    </>
  );
}
