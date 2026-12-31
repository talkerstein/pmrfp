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
import { getCategories, getRegions } from "@/lib/data/taxonomy";
import { regionCountry } from "@/lib/visitor-geo";
import { adminCreateCompanyAction } from "@/lib/admin/company-actions";
import { readVpsCompanyBlockers } from "@/lib/d1/vps-admin-company";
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
const COMPANY_NOTE: Record<string, { tone: string; text: string }> = {
  created: { tone: "border-teal-200 bg-teal-50 text-teal-900", text: "Company created. The member can now sign in and edit it on their Company Profile page." },
  created_detached: { tone: "border-teal-200 bg-teal-50 text-teal-900", text: "Company created, and the account's leftover link to a merged-away or removed listing was cleared. The member can now sign in and edit it on their Company Profile page." },
  has_company: { tone: "border-slate-200 bg-slate-50 text-slate-800", text: "Nothing changed: this account already belongs to a live company." },
  pending_join: { tone: "border-slate-200 bg-slate-50 text-slate-800", text: "Nothing changed: this account asked to join a company. Approve or decline that on Duplicates first." },
  already: { tone: "border-slate-200 bg-slate-50 text-slate-800", text: "Nothing changed: the account changed while saving (they may have finished set-up themselves). Refresh to see it." },
  invalid: { tone: "border-amber-200 bg-amber-50 text-amber-950", text: "Not created: check the company name, trade and region, and that this is a trade or supplier account." },
  error: { tone: "border-red-200 bg-red-50 text-red-900", text: "Not created: the save did not go through. Refresh this page and try again." },
};

const FIELD = "mt-1 w-full rounded-md border border-border bg-background px-3 py-2 text-sm";

export default async function AdminUserRecordPage({ params, searchParams }: {
  params: Promise<{ lang: string; id: string }>;
  searchParams?: Promise<{ company?: string }>;
}) {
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

  // A trade or supplier account with no company: staff can create it here
  // (lib/d1/vps-admin-company), for members who got stuck in set-up.
  const note = COMPANY_NOTE[(await searchParams)?.company ?? ""];
  const noCompany = isVpsLiveCustomerAuth() && lead.status === "active" && !lead.orgId && !lead.company &&
    (lead.role === "trade" || lead.role === "supplier");
  // What the create step would refuse on, so the form only shows when it can work.
  const blockers = noCompany && !isDemoMode() ? await readVpsCompanyBlockers(lead.userId, admin.userId).catch(() => null) : null;
  const canCreateCompany = noCompany && !blockers?.pendingJoin;
  const [categories, regions] = canCreateCompany ? await Promise.all([getCategories(), getRegions()]) : [[], []];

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

      {note && <p role="status" className={`mb-6 rounded-lg border p-4 text-sm ${note.tone}`}>{note.text}</p>}

      {blockers?.pendingJoin && (
        <section className="mb-6 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
          <h2 className="mb-1 font-semibold">Waiting on a request to join a company</h2>
          <p>
            On {fmtDate(blockers.pendingJoin.createdAt)} this account asked to join{" "}
            {blockers.pendingJoin.name ? <strong>{blockers.pendingJoin.name}</strong> : "a company that is gone"}.
            Their own company can&apos;t be made while that is open: approve or decline it on{" "}
            <Link href="/admin/duplicates" className="font-medium underline">Duplicates</Link>, then come back here.
          </p>
        </section>
      )}

      {noCompany && blockers && blockers.dead.length > 0 && (
        <section className="mb-6 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-800">
          <h2 className="mb-1 font-semibold">Still attached to a listing that is no longer live</h2>
          <ul className="list-disc pl-5">
            {blockers.dead.map((d, i) => (
              <li key={i}>
                <strong>{d.name}</strong>
                {d.mergedInto ? <>, merged into {d.mergedInto.listed
                  ? <Link href={`/directory/${d.mergedInto.slug}`} className="font-medium underline">{d.mergedInto.name}</Link>
                  : d.mergedInto.name}</> : ", removed"}
              </li>
            ))}
          </ul>
          <p className="mt-2">
            The site ignores that link, so their set-up could never make a company. Creating the company below clears it.
            {blockers.dead.some((d) => d.mergedInto?.listed) && " If the listing it was merged into is their business, a new company makes a second listing for them."}
          </p>
        </section>
      )}

      {canCreateCompany && (
        <section className="mb-6 rounded-lg border border-border p-4">
          <h2 className="font-semibold">Create this member&apos;s company</h2>
          <p className="mb-4 mt-1 text-sm text-muted-foreground">
            This account has no company, so it cannot save a profile. Fill this in and the company is created with them as owner,
            their set-up is marked finished, and the listing goes live in the directory right away. They can edit everything after. No email is sent.
          </p>
          <form action={adminCreateCompanyAction} className="grid gap-4 sm:grid-cols-2">
            <input type="hidden" name="userId" value={lead.userId} />
            <label className="text-sm sm:col-span-2">Company name
              <input name="name" required minLength={2} maxLength={160} className={FIELD} />
            </label>
            <label className="text-sm">Trade
              <select name="category" required defaultValue="" className={FIELD}>
                <option value="" disabled>Choose one</option>
                {categories.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
              </select>
            </label>
            <label className="text-sm">Service area
              <select name="region" required defaultValue="" className={FIELD}>
                <option value="" disabled>Choose one</option>
                {/* Country first, never mixed. */}
                {(["Canada", "United States"] as const).map((country) => (
                  <optgroup key={country} label={country}>
                    {regions.filter((r) => (regionCountry(r) === "US" ? "United States" : "Canada") === country)
                      .map((r) => <option key={r.slug} value={r.slug}>{r.name}</option>)}
                  </optgroup>
                ))}
              </select>
            </label>
            <label className="text-sm">Website (optional)
              <input name="website" type="url" maxLength={300} placeholder="https://" className={FIELD} />
            </label>
            <label className="text-sm">Phone (optional)
              <input name="phone" maxLength={40} className={FIELD} />
            </label>
            <label className="text-sm">Company email (blank = {lead.email})
              <input name="email" type="email" maxLength={254} className={FIELD} />
            </label>
            <label className="text-sm">City (optional)
              <input name="city" maxLength={80} className={FIELD} />
            </label>
            <label className="text-sm">Province or state (optional)
              <input name="province" maxLength={80} placeholder="Ontario" className={FIELD} />
            </label>
            <div className="sm:col-span-2">
              <button type="submit" className="rounded-md bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800">Create company</button>
            </div>
          </form>
        </section>
      )}

      <div className="flex flex-wrap gap-3 text-sm">
        {lead.orgSlug && lead.listingStatus === "approved" && (
          <Link href={`/directory/${lead.orgSlug}`} className="font-medium text-teal-700 underline">Public listing</Link>
        )}
        <Link href="/admin/users" className="font-medium text-teal-700 underline">All users</Link>
      </div>
    </>
  );
}
