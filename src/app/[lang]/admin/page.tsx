import type { Metadata } from "next";
import Link from "@/i18n/link";
import { requireRole, isDemoMode } from "@/lib/access/access";
import { MONEY_ROWS_SQL, arrOf, monthlyPriceIdsFromEnv, summarizeSubscriptions, type SubscriptionRow } from "@/lib/admin/command-center/money";
import { vpsAppDatabase } from "@/lib/d1/http-binding";
import { isVpsLiveCustomerAuth } from "@/lib/d1/staging-config";
import { createClient } from "@/lib/supabase/server";
import { StatCard, PageHeader, DemoBanner } from "@/components/dashboard/stat-card";
import { PRICING } from "@/lib/site";
import { setLangFrom } from "@/i18n/server";

export const metadata: Metadata = { title: "Admin Overview · PMRFP" };

/** 30 days ago as an ISO timestamp (read once per request, outside render). */
const thirtyDaysAgo = () => new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();

export default async function AdminOverviewPage({ params }: { params: Promise<object> }) {
  await setLangFrom(params);
  await requireRole(["admin", "super_admin"]);

  let stats = {
    users: 0,
    activeSubs: 0,
    monthlySubs: 0,
    annualSubs: 0,
    pendingProfiles: 0,
    pendingRfps: 0,
    publishedRfps: 0,
    interests: 0,
    newSignups: 0,
  };
  // ARR comes from the same money helper as the command center (lib/admin/command-center/money):
  // monthly plans count 12 x their price, yearly plans their price; comped, CA$0 and Founding
  // lifetime (one-time) plans add nothing; demo companies and our own test addresses are left out.
  let arrCad = 0;

  if (isDemoMode()) {
    stats = {
      users: 342,
      activeSubs: 87,
      monthlySubs: 12,
      annualSubs: 75,
      pendingProfiles: 6,
      pendingRfps: 4,
      publishedRfps: 58,
      interests: 213,
      newSignups: 41,
    };
    arrCad = 75 * PRICING.proAnnual + 12 * PRICING.proMonthly * 12;
  } else {
    const since = thirtyDaysAgo();

    let rows: SubscriptionRow[];
    if (isVpsLiveCustomerAuth()) {
      const db = vpsAppDatabase();
      const [totals, subscriptions] = await db.batch([
        db.prepare(`SELECT
          (SELECT count(*) FROM users_profile) AS users,
          (SELECT count(*) FROM organizations WHERE profile_status='pending_review') AS pendingProfiles,
          (SELECT count(*) FROM rfp_posts WHERE status='pending_review') AS pendingRfps,
          (SELECT count(*) FROM rfp_posts WHERE status='published') AS publishedRfps,
          (SELECT count(*) FROM rfp_interests) AS interests,
          (SELECT count(*) FROM users_profile WHERE julianday(created_at)>=julianday(?)) AS newSignups`).bind(since),
        db.prepare(MONEY_ROWS_SQL),
      ]);
      if (!totals?.success || !subscriptions?.success || !totals.results[0]) throw new Error("Admin overview is unavailable");
      stats = { ...stats, ...(totals.results[0] as Partial<typeof stats>) };
      rows = subscriptions.results as unknown as SubscriptionRow[];
    } else {
      const supabase = await createClient();
      const [users, activeSubRows, pendingProfiles, pendingRfps, publishedRfps, interests, newSignups] = await Promise.all([
        supabase.from("users_profile").select("*", { count: "exact", head: true }),
        supabase.from("subscriptions").select("status,amount,stripe_price_id").in("status", ["active", "comped"]),
        supabase.from("organizations").select("*", { count: "exact", head: true }).eq("profile_status", "pending_review"),
        supabase.from("rfp_posts").select("*", { count: "exact", head: true }).eq("status", "pending_review"),
        supabase.from("rfp_posts").select("*", { count: "exact", head: true }).eq("status", "published"),
        supabase.from("rfp_interests").select("*", { count: "exact", head: true }),
        supabase.from("users_profile").select("*", { count: "exact", head: true }).gte("created_at", since),
      ]);
      stats = {
        ...stats,
        users: users.count ?? 0,
        pendingProfiles: pendingProfiles.count ?? 0,
        pendingRfps: pendingRfps.count ?? 0,
        publishedRfps: publishedRfps.count ?? 0,
        interests: interests.count ?? 0,
        newSignups: newSignups.count ?? 0,
      };
      rows = (activeSubRows.data ?? []) as SubscriptionRow[];
    }

    const money = summarizeSubscriptions(rows, monthlyPriceIdsFromEnv());
    arrCad = arrOf(money).CAD ?? 0;
    stats = { ...stats, activeSubs: money.withAccess, monthlySubs: money.monthly, annualSubs: money.yearly };
  }

  const arr = `$${Math.round(arrCad).toLocaleString("en-CA")} CAD`;
  const arrHint =
    stats.monthlySubs > 0
      ? `${stats.annualSubs} annual · ${stats.monthlySubs} monthly`
      : `@ $${PRICING.proAnnual}/yr each`;

  return (
    <>
      <PageHeader
        title="Admin Overview"
        description="Platform health at a glance — moderation queues, subscribers, and revenue."
        action={
          <Link
            href="/admin/command-center"
            className="rounded-md border border-teal-600 px-3 py-1.5 text-sm font-medium text-teal-700 hover:bg-teal-50 dark:text-teal-400 dark:hover:bg-teal-500/10"
          >
            Open the command center
          </Link>
        }
      />
      {isDemoMode() && <DemoBanner />}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Total users" value={stats.users} href="/admin/users" />
        <StatCard
          label="Active trade subscribers"
          value={stats.activeSubs}
          hint="active + comped"
          href="/admin/subscriptions"
        />
        <StatCard label="Annual recurring revenue" value={arr} hint={arrHint} />
        <StatCard label="New signups (30d)" value={stats.newSignups} />
        <StatCard
          label="Pending profiles"
          value={stats.pendingProfiles}
          hint="awaiting review"
          href="/admin/organizations"
        />
        <StatCard
          label="Pending RFPs"
          value={stats.pendingRfps}
          hint="awaiting review"
          href="/admin/rfps"
        />
        <StatCard label="Published RFPs" value={stats.publishedRfps} href="/admin/rfps" />
        <StatCard
          label="Interests submitted"
          value={stats.interests}
          href="/admin/interests"
        />
      </div>
    </>
  );
}
