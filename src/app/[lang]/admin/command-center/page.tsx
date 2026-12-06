import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "@/i18n/link";
import { setLangFrom } from "@/i18n/server";
import { isDemoMode, requireRole } from "@/lib/access/access";
import { loadCommandCenter } from "@/lib/admin/command-center/load";
import { sampleCommandCenter } from "@/lib/admin/command-center/sample";
import { isVpsLiveCustomerAuth } from "@/lib/d1/staging-config";
import { PageHeader } from "@/components/dashboard/stat-card";
import { CommandCenter, LiveDatabaseOnly } from "@/components/admin/command-center/command-center";

// Live numbers on every load; nothing on this page is cached except Stripe's figures (15 minutes).
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Command center · Admin · PMRFP" };

/**
 * The founder's command center: money, this week, the funnel, what's broken,
 * what needs him, the biggest constraint, automations, a revenue calculator
 * and costs. Read-only. Live D1 data only; demo mode shows labelled samples.
 * Every number is defined in docs/pmrfp/METRICS.md.
 */
export default async function CommandCenterPage({ params }: { params: Promise<object> }) {
  await setLangFrom(params);
  const session = await requireRole(["admin", "super_admin"]);
  const live = isVpsLiveCustomerAuth();
  if (live && session.profile.status !== "active") notFound();
  const demo = isDemoMode();
  const now = new Date();

  return (
    <>
      <PageHeader
        title="Command center"
        description="How much we make, what changed this week, where people drop off, what is broken and what needs you."
        action={<Link href="/admin" className="text-sm font-medium text-teal-700 underline-offset-2 hover:underline dark:text-teal-400">Admin overview</Link>}
      />
      {demo ? <CommandCenter data={sampleCommandCenter(now)} />
        : live ? <CommandCenter data={await loadCommandCenter(now)} />
          : <LiveDatabaseOnly />}
    </>
  );
}
