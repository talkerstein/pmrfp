import { redirect } from "next/navigation";
import Link from "@/i18n/link";
import { ArrowRight, Users } from "lucide-react";
import { requireRole, isDemoMode } from "@/lib/access/access";
import { JoinRequestsCard } from "@/components/dashboard/join-requests-card";
import { createClient } from "@/lib/supabase/server";
import { vpsAppDatabase } from "@/lib/d1/http-binding";
import { isVpsLiveCustomerAuth } from "@/lib/d1/staging-config";
import { DemoBanner } from "@/components/dashboard/stat-card";
import { DashHero } from "@/components/dashboard/dash-hero";
import { PaymentFailedNotice } from "@/components/dashboard/plan-status";
import { buttonVariants } from "@/components/ui/button";
import { gcFormPath } from "@/lib/gc/packages";
import { getMyTrustedList } from "@/lib/trusted/data";
import { hasAnyProperty, propertiesAvailable } from "@/lib/properties/store";
import { homeV2Enabled } from "@/lib/home-v2/config";
import { firstSteps } from "@/lib/home-v2/first-steps";
import { FirstStepsCard } from "@/components/dashboard/first-steps-card";
import { CommandCentreCard } from "@/components/properties/home-card";
import { ReputationCard } from "@/components/karma/reputation-card";
import { ReferralCard } from "@/components/referrals/referral-card";
import { POSTER_NOTICE_TYPES, RecentUpdates } from "@/components/pm-jobs/recent-updates";
import type { Metadata } from "next";
import { getLang, getT, setLangFrom } from "@/i18n/server";
import { getDictionary } from "@/i18n/dictionaries";
import { hasLocale, localizePath } from "@/i18n/config";
import { fmt, plural } from "@/i18n/format";

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  return { title: getDictionary(hasLocale(lang) ? lang : "en").pm.home.metaTitle };
}

export default async function PmDashboardHome({
  params,
  searchParams,
}: {
  params: Promise<object>;
  searchParams?: Promise<{ join?: string; welcome?: string }>;
}) {
  await setLangFrom(params);
  const t = getT("pm").home;
  const session = await requireRole(["property_manager", "real_estate_agent"]);
  const demo = isDemoMode();
  // Signed in before finishing sign-up: finish it, don't show an empty dashboard.
  if (!demo && !session.profile.onboarding_completed && !session.organization) redirect(localizePath("/onboarding", getLang()));
  const sp = await searchParams;
  const nav = getT("dash").shell.nav;
  const home = getT("dash").home;
  // General contractors share this dashboard; they post sub-trade packages.
  const gc = session.organization?.organization_type === "builder";
  const realtor = session.profile.primary_role === "real_estate_agent";
  const trusted = demo ? null : await getMyTrustedList(session.userId);
  const propertiesOn = !demo && (await propertiesAvailable());

  let activeRfps = 0;
  let pendingReview = 0;
  let interestedVendors = 0;
  // Everything sent in, whatever became of it.
  let posted = 0;

  if (isVpsLiveCustomerAuth()) {
    const counts = await vpsAppDatabase().prepare(`
      SELECT
        (SELECT count(*) FROM rfp_posts WHERE posted_by_user_id=?1 AND status='published') AS active,
        (SELECT count(*) FROM rfp_posts WHERE posted_by_user_id=?1 AND status='pending_review') AS pending,
        (SELECT count(*) FROM rfp_posts WHERE posted_by_user_id=?1 AND status<>'draft') AS posted,
        (SELECT count(*) FROM rfp_interests i INNER JOIN rfp_posts p ON p.id=i.rfp_id
          WHERE p.posted_by_user_id=?1) AS interested
    `).bind(session.userId).first<{ active: number; pending: number; posted: number; interested: number }>();
    activeRfps = counts?.active ?? 0;
    pendingReview = counts?.pending ?? 0;
    interestedVendors = counts?.interested ?? 0;
    posted = counts?.posted ?? 0;
  } else if (!demo) {
    const supabase = await createClient();
    const { data: posts } = await supabase
      .from("rfp_posts")
      .select("id,status")
      .eq("posted_by_user_id", session.userId);
    const rows = (posts as { id: string; status: string }[] | null) ?? [];
    activeRfps = rows.filter((r) => r.status === "published").length;
    pendingReview = rows.filter((r) => r.status === "pending_review").length;
    posted = rows.filter((r) => r.status !== "draft").length;
    if (rows.length > 0) {
      const { count } = await supabase
        .from("rfp_interests")
        .select("id", { count: "exact", head: true })
        .in("rfp_id", rows.map((r) => r.id));
      interestedVendors = count ?? 0;
    }
  } else {
    activeRfps = 2;
    pendingReview = 1;
    interestedVendors = 5;
  }

  // First steps for a new property manager or condo board, from their real records.
  // Ships with the new home (PMRFP_HOME_V2); builders and realtors have their own first win below.
  const orgId = session.organization?.id;
  const steps = !demo && !gc && !realtor && orgId && homeV2Enabled()
    ? firstSteps({
        hasProperty: propertiesOn ? await hasAnyProperty({ userId: session.userId, orgId }).catch(() => null) : null,
        savedTrades: trusted?.ready ? trusted.trades.length : null,
        posted,
      })
    : null;

  return (
    <div>
      {demo && <DemoBanner />}
      <DashHero
        eyebrow={gc ? t.titleGc : t.title}
        title={session.organization?.name ? fmt(home.welcomeName, { name: session.organization.name }) : home.welcome}
        sub={gc ? t.post.bodyGc : t.post.body}
        cta={{ href: gc ? gcFormPath() : "/pm-dashboard/rfps/new", label: gc ? t.post.ctaGc : t.post.cta }}
        secondary={{ href: "/directory", label: getT("platform").nav.findContractors }}
        stats={[
          { label: t.stats.active, value: activeRfps, href: "/pm-dashboard/rfps" },
          { label: t.stats.pending, value: pendingReview, href: "/pm-dashboard/rfps" },
          { label: t.stats.interested, value: interestedVendors, href: "/pm-dashboard/rfps" },
          { label: t.stats.trusted, value: trusted?.trades.length ?? 0, href: "/pm-dashboard/saved-vendors" },
        ]}
      />

      {/* Realtor Pro. A manager can belong to a trade company, whose plan is not theirs. */}
      {session.paymentFailed && !["trade_company", "supplier"].includes(session.organization?.organization_type ?? "") && (
        <PaymentFailedNotice href="/pm-dashboard/saved-vendors" />
      )}

      {!demo && sp?.welcome === "1" && (
        <div role="status" className="mb-4 rounded-md bg-teal-50 px-4 py-3 text-sm text-teal-900">
          <p className="font-semibold">{t.welcome.title}</p>
          <p className="mt-1">{gc ? t.welcome.bodyGc : realtor && trusted?.ready ? t.welcome.bodyRealtor : t.welcome.body}</p>
        </div>
      )}

      {steps && <FirstStepsCard steps={steps} />}

      {!demo && <JoinRequestsCard session={session} back="/pm-dashboard" flash={sp?.join} />}

      {!demo && <RecentUpdates userId={session.userId} types={POSTER_NOTICE_TYPES} />}

      {!demo && <ReputationCard orgId={session.organization?.id} audience={gc ? "trade" : "pm"} />}

      {/* Realtors' first win is their shareable page, not an RFP. */}
      {realtor && trusted?.ready && (
        <div className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-lg bg-indigo p-6 text-white">
          <div className="flex items-start gap-3">
            <span className="flex size-10 items-center justify-center rounded-md bg-teal-300 text-indigo">
              <Users className="size-5" />
            </span>
            <div>
              <h2 className="text-base font-semibold text-white">
                {trusted.trades.length ? t.trusted.titleHas : t.trusted.titleEmpty}
              </h2>
              <p className="mt-1 max-w-xl text-sm text-indigo-100/80">
                {trusted.trades.length ? plural(trusted.trades.length, t.trusted.bodyHas) : t.trusted.bodyEmpty}
              </p>
            </div>
          </div>
          <Link
            href={trusted.trades.length ? "/pm-dashboard/saved-vendors" : "/directory"}
            className={buttonVariants({ size: "lg", variant: "accent" })}
          >
            {trusted.trades.length ? t.trusted.ctaHas : t.trusted.ctaEmpty} <ArrowRight className="size-4" />
          </Link>
        </div>
      )}


      {/* Property managers' Command Centre, once its tables exist (realtors and GCs keep their own first win). */}
      {!gc && !realtor && !demo && session.organization && propertiesOn && (
        <CommandCentreCard userId={session.userId} orgId={session.organization.id} />
      )}

      {!gc && (
        <section className="mt-6 rounded-lg border border-border bg-card p-6">
          <h2 className="text-base font-semibold">{t.tools.title}</h2>
          <p className="mt-1 max-w-xl text-sm text-muted-foreground">{t.tools.body}</p>
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            <Link href="/pm-dashboard/vendor-insurance" className="text-sm font-medium text-teal-700 hover:underline">{nav.pmCerts} →</Link>
            <Link href="/pm-dashboard/bid-comparisons" className="text-sm font-medium text-teal-700 hover:underline">{nav.pmBids} →</Link>
            <Link href="/pm-dashboard/contracts" className="text-sm font-medium text-teal-700 hover:underline">{nav.pmContracts} →</Link>
            <Link href="/pm-dashboard/roster" className="text-sm font-medium text-teal-700 hover:underline">{nav.pmRoster} →</Link>
          </div>
        </section>
      )}

      {!demo && <ReferralCard userId={session.userId} lang={getLang()} pageHref="/pm-dashboard/refer" />}
    </div>
  );
}
