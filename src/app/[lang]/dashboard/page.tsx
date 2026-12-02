import { redirect } from "next/navigation";
import Link from "@/i18n/link";
import { Camera, FileText } from "lucide-react";
import { requireRole, isDemoMode } from "@/lib/access/access";
import { listMyProjects, projectsReady } from "@/lib/projects/server";
import { portfolioReady } from "@/lib/projects/manage";
import { buttonVariants } from "@/components/ui/button";
import { listRfps } from "@/lib/data/rfps";
import { getCategories } from "@/lib/data/taxonomy";
import { HUB_DAYS, filterWins, hubWins } from "@/lib/gc/hub";
import { torontoToday } from "@/lib/data/monthly-winners-load";
import { DemoBanner } from "@/components/dashboard/stat-card";
import { DashHero, DashSection } from "@/components/dashboard/dash-hero";
import { OpportunityCard } from "@/components/platform/opportunity-card";
import { ActivateButton } from "@/components/dashboard/billing-actions";
import { ListingStatusBanner } from "@/components/dashboard/listing-status-banner";
import { ProfileCompletionCard } from "@/components/dashboard/profile-completion-card";
import { ReputationCard } from "@/components/karma/reputation-card";
import { RecentUpdates, TRADE_NOTICE_TYPES } from "@/components/pm-jobs/recent-updates";
import { createClient } from "@/lib/supabase/server";
import { vpsAppDatabase } from "@/lib/d1/http-binding";
import { isVpsLiveCustomerAuth } from "@/lib/d1/staging-config";
import { loadSavedRfpTitles } from "@/lib/d1/saved-page";
import { countVpsTradeInterests } from "@/lib/d1/vps-rfp-interest";
import type { Metadata } from "next";
import { getLang, getT, setLangFrom } from "@/i18n/server";
import { getDictionary } from "@/i18n/dictionaries";
import { hasLocale, localizePath } from "@/i18n/config";
import { fmt, formatNumber, plural } from "@/i18n/format";
import { tradeName } from "@/i18n/terms";
import { getVisitorCountry } from "@/lib/visitor-geo.server";
import { benchmarkView } from "@/lib/data/price-benchmarks";
import { benchmarkPath, benchmarksForTrades } from "@/lib/data/price-benchmarks-load";
import { PriceBenchmarkCard } from "@/components/benchmarks/price-benchmark-card";
import { getMemberMarket } from "@/lib/leads/load";
import { MarketPanel } from "@/components/leads/market-panel";
import { TrialFlash, TrialStartForm, TrialStatus, canStartTrial } from "@/components/leads/trial";
import { gateKit } from "@/components/trial/gate-kit";
import { MissedBidsCard } from "@/components/trial/missed-bids-card";
import { ProLedgerCard } from "@/components/trial/pro-ledger-card";
import { loadMissedBids } from "@/lib/entitlement/missed-bids-server";
import { loadTrialUsage } from "@/lib/entitlement/usage-server";
import { InsightsCard } from "@/components/insights/insights-card";
import { dashboardInsights } from "@/lib/insights/dashboard";
import { JoinRequestsCard } from "@/components/dashboard/join-requests-card";
import { BadgeInstallCard } from "@/components/dashboard/badge-install-card";
import { WebsiteLinkCard } from "@/components/dashboard/website-link-card";

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  return { title: getDictionary(hasLocale(lang) ? lang : "en").dash.meta.home };
}

export default async function TradeDashboardHome({
  params,
  searchParams,
}: {
  params: Promise<object>;
  searchParams?: Promise<{ trial?: string; join?: string; welcome?: string }>;
}) {
  await setLangFrom(params);
  const t = getT("dash").home;
  const tl = getT("leads").trial;
  const session = await requireRole(["trade", "supplier"]);
  const demo = isDemoMode();
  const org = session.organization;
  // Signed in before finishing sign-up: finish it, don't show an empty dashboard.
  if (!demo && !session.profile.onboarding_completed && !org) redirect(localizePath("/onboarding", getLang()));
  const sp = await searchParams;
  const flash = sp?.trial;
  // Country-first: the company's own country (its profile, else the CA|US switch / IP).
  const { country, province } = await getVisitorCountry({ session });
  const [rfps, photoProjects, tradeSlugs, market] = await Promise.all([
    listRfps({ country }),
    projectsReady(),
    orgTradeSlugs(org?.id ?? null, demo),
    demo ? Promise.resolve(null) : getMemberMarket(session, country).catch((e) => {
      console.warn("[leads] market unavailable", e instanceof Error ? e.message : e);
      return null;
    }),
  ]);
  const onTrial = !session.paid && session.trial?.status === "active";
  const trialOffer = !demo && canStartTrial({ paid: session.paid, trial: session.trial, organizationType: org?.organization_type, organizationStatus: org?.status, organizationProfileStatus: org?.profile_status, riskFlagged: org?.risk_flagged });
  // Trial-first (lib/entitlement/gate): every Pro gate on this page offers the free trial in one click when the company can still start one.
  const gate = await gateKit(demo ? null : session, { returnPath: "/dashboard", paidHref: "/dashboard/billing?plan=pro&interval=monthly" });
  // "Bids you may have missed" (free members) and "Pro this month" (trial or paid): real counts, or nothing.
  const missed = demo ? null : await loadMissedBids(session);
  const ledgerSince = ledgerStart(session.trial?.status === "active" ? session.trial.startedAt : null);
  const ledger = !demo && session.hasTradeAccess ? await loadTrialUsage(session.userId, org?.id ?? null, ledgerSince) : null;
  const matchingRfps = rfps.filter((r) => r.status === "open").length;
  // The three open tenders in this country that close next (today's date or later).
  const today = new Date().toISOString().slice(0, 10);
  const closing = rfps
    .filter((r) => r.status === "open" && r.deadline && r.deadline.slice(0, 10) >= today)
    .sort((a, b) => (a.deadline ?? "").localeCompare(b.deadline ?? ""))
    .slice(0, 3);
  const activity = demo ? { saved: 0, interests: 0 } : isVpsLiveCustomerAuth() ? await Promise.all([
    loadSavedRfpTitles(session.userId).then(rows => rows.length).catch(() => null),
    countVpsTradeInterests(session).catch(() => null),
  ]).then(([saved, interests]) => ({ saved, interests })) : await activityCounts(session.userId, org?.id ?? null);
  const recentWins = await gcWinsForTrades(rfps, tradeSlugs);
  // Price benchmarks for this company's trades, in its own country and province first.
  const benches = tradeSlugs.length ? await benchmarksForTrades(tradeSlugs, country, province).catch(() => []) : [];
  const tb = getT("benchmarks").dash;
  const lang = getLang();
  const tp = getT("portfolio").home;
  const nudge = photoProjects && org && !demo ? await projectNudge(org.id) : null;
  // "Insights for you": facts from the cached snapshots, gated on the session's entitlements.
  const insights = market
    ? await dashboardInsights(session, market, lang).catch((e) => {
        console.warn("[insights] unavailable", e instanceof Error ? e.message : e);
        return null;
      })
    : null;

  return (
    <div>
      {demo && <DemoBanner />}
      <DashHero
        eyebrow={t.heroEyebrow}
        title={org?.name ? fmt(t.welcomeName, { name: org.name }) : t.welcome}
        sub={t.heroSub}
        cta={{ href: "/dashboard/rfps", label: t.seeTenders }}
        secondary={org?.profile_status === "approved" && org.slug ? { href: `/directory/${org.slug}`, label: t.viewListing } : undefined}
        stats={[
          { label: t.matching, value: formatNumber(matchingRfps, lang), hint: t.openOpps, href: "/dashboard/rfps" },
          // Real counts or no tile: a number that never moves teaches people to stop looking.
          ...(activity.saved != null ? [{ label: t.saved, value: formatNumber(activity.saved, lang), href: "/dashboard/saved-rfps" }] : []),
          ...(activity.interests != null ? [{ label: t.interests, value: formatNumber(activity.interests, lang), href: "/dashboard/interests" }] : []),
          {
            label: t.subscription,
            value: onTrial ? tl.label : session.hasTradeAccess ? "Pro" : t.free,
            hint: onTrial ? plural(session.trial!.daysLeft, tl.active) : session.hasTradeAccess ? t.fullAccess : t.upgradeHint,
            href: "/dashboard/billing",
          },
        ]}
      />

      {!demo && <ListingStatusBanner status={org?.profile_status} name={org?.name} slug={org?.slug} welcome={sp?.welcome === "1"} />}
      {!demo && <JoinRequestsCard session={session} back="/dashboard" flash={sp?.join} />}
      <TrialFlash value={flash} />
      <TrialStatus trial={session.trial} paid={session.paid} country={country} />

      <MissedBidsCard missed={missed} offer={gate.offer("missed_bids")} />

      {market && <MarketPanel market={market} session={session} country={country} />}

      {ledger && <ProLedgerCard usage={ledger} />}

      {insights && (
        <InsightsCard insights={insights.insights} persona={insights.persona} lang={lang} isPro={insights.isPro} marketHref={insights.marketHref} />
      )}

      {/* Prominent profile-completion meter — single source of truth for "what
          to do next." Replaces the previous trio (stat / checklist / recommended-
          action) which were spread across the page and visually inconsistent. */}
      <ProfileCompletionCard org={org} />

      {!demo && <RecentUpdates userId={session.userId} types={TRADE_NOTICE_TYPES} />}

      {!demo && <ReputationCard orgId={org?.id} audience="trade" />}

      {closing.length > 0 && (
        <DashSection title={t.closingTitle} sub={t.closingSub} all={{ href: "/dashboard/rfps", label: t.closingAll }}>
          <div className="dash-opps">
            {closing.map((r) => <OpportunityCard key={r.slug} item={r} />)}
          </div>
        </DashSection>
      )}

      {recentWins.n > 0 && (
        <Link
          href={recentWins.trade ? `/gc-hub?trade=${recentWins.trade.slug}` : "/gc-hub"}
          className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-lg border border-border bg-card p-6 transition-colors hover:border-teal-300"
        >
          <div>
            <h2 className="text-base font-semibold">
              {recentWins.trade ? fmt(t.gcTitle, { trade: tradeName(recentWins.trade.name, lang) }) : t.gcTitleAny}
            </h2>
            <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
              {fmt(recentWins.trade ? t.gcBody : t.gcBodyAny, { n: formatNumber(recentWins.n, lang), days: HUB_DAYS })}
            </p>
          </div>
          <span className={buttonVariants({ variant: "outline" })}>{t.gcCta}</span>
        </Link>
      )}

      {benches.length > 0 && (
        <section className="mt-6" data-section="price-benchmarks">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold">{tb.title}</h2>
              <p className="mt-1 text-sm text-muted-foreground">{tb.body}</p>
            </div>
            <Link href="/benchmarks" className="text-sm font-medium text-teal-700 hover:underline">{tb.all} →</Link>
          </div>
          <div className="mt-3 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {benches.map(({ benchmark, tradeSlug }) => (
              <PriceBenchmarkCard
                key={tradeSlug}
                view={benchmarkView(benchmark, session.hasTradeAccess)}
                href={benchmarkPath(tradeSlug, benchmark.province)}
                upgradeHref="/dashboard/billing?plan=pro&interval=monthly"
                cta={gate.btn("benchmark", getT("benchmarks").card.ctaLocked, "inline-flex items-center gap-2 rounded-full bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-indigo-700", { plansClassName: "text-xs text-muted-foreground underline" })}
              />
            ))}
          </div>
        </section>
      )}

      {photoProjects && nudge?.kind === "build" && (
        <Link
          href={`/dashboard/projects/${nudge.project.id}/case-study`}
          className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-lg border border-teal-300 bg-teal-50/60 p-6 transition-colors hover:bg-teal-50"
        >
          <div className="flex items-start gap-4">
            <FileText className="mt-0.5 size-6 shrink-0 text-teal-600" />
            <div>
              <h2 className="text-base font-semibold">{fmt(tp.buildTitle, { title: nudge.project.title })}</h2>
              <p className="mt-1 max-w-xl text-sm text-muted-foreground">{tp.buildBody}</p>
            </div>
          </div>
          <span className={buttonVariants()}>{tp.buildCta}</span>
        </Link>
      )}

      {photoProjects && nudge?.kind === "sheet" && (
        <Link
          href="/dashboard/projects/capability-sheet"
          className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-lg border border-border bg-card p-6 transition-colors hover:border-teal-300"
        >
          <div className="flex items-start gap-4">
            <FileText className="mt-0.5 size-6 shrink-0 text-teal-600" />
            <div>
              <h2 className="text-base font-semibold">{tp.sheetTitle}</h2>
              <p className="mt-1 max-w-xl text-sm text-muted-foreground">{tp.sheetBody}</p>
            </div>
          </div>
          <span className={buttonVariants({ variant: "outline" })}>{tp.sheetCta}</span>
        </Link>
      )}

      {photoProjects && !nudge && (
        <Link
          href="/dashboard/projects/new"
          className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-lg border border-teal-300 bg-teal-50/60 p-6 transition-colors hover:bg-teal-50"
        >
          <div className="flex items-start gap-4">
            <Camera className="mt-0.5 size-6 shrink-0 text-teal-600" />
            <div>
              <h2 className="text-base font-semibold">{t.projectTitle}</h2>
              <p className="mt-1 max-w-xl text-sm text-muted-foreground">{t.projectBody}</p>
            </div>
          </div>
          <span className={buttonVariants()}>{t.addProject}</span>
        </Link>
      )}

      {org?.profile_status === "approved" && org.slug && (
        <BadgeInstallCard org={{ id: org.id, slug: org.slug, name: org.name, website: org.website }} lang={lang} paid={Boolean(session.paid)} />
      )}

      {org?.profile_status === "approved" && org.slug && (
        <WebsiteLinkCard org={org} lang={lang} paid={Boolean(session.paid)} />
      )}

      {!session.hasTradeAccess && (
        <div className="mt-6 rounded-lg border border-teal-300 bg-teal-50/60 p-6">
          <h2 className="text-base font-semibold">{t.upsellTitle}</h2>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{t.upsellBody}</p>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            {trialOffer && <TrialStartForm source="dashboard" label={getT("trialFirst").cta.start} lang={lang} returnTo="/dashboard" />}
            <ActivateButton variant={trialOffer ? "outline" : "default"} />
          </div>
          {trialOffer && <p className="mt-2 text-xs text-muted-foreground">{tl.note}</p>}
        </div>
      )}
    </div>
  );
}

/**
 * Public contracts awarded in the last HUB_DAYS days — in this company's busiest
 * listed trade when it has any, else all of them — for the GC Hub card.
 */
async function gcWinsForTrades(
  rfps: Awaited<ReturnType<typeof listRfps>>,
  tradeSlugs: string[],
): Promise<{ n: number; trade: { slug: string; name: string } | null }> {
  const wins = hubWins(rfps, [], { today: torontoToday() });
  const categories = tradeSlugs.length ? await getCategories().catch(() => []) : [];
  const best = categories
    .filter((c) => tradeSlugs.includes(c.slug))
    .map((c) => ({ trade: { slug: c.slug, name: c.name }, n: filterWins(wins, { trade: c.name }).length }))
    .sort((a, b) => b.n - a.n)[0];
  return best && best.n > 0 ? best : { n: wins.length, trade: null };
}

/**
 * The next portfolio step for a company that already has projects: finish
 * the newest project's case study, or (all done) print a capability sheet.
 * Null = no projects yet, which keeps the "Add a project" card.
 */
async function projectNudge(
  orgId: string,
): Promise<{ kind: "build"; project: { id: string; title: string } } | { kind: "sheet" } | null> {
  const [projects, ready] = await Promise.all([listMyProjects(orgId), portfolioReady()]);
  const live = projects.filter((p) => p.status !== "rejected" && p.status !== "archived");
  if (live.length === 0) return null;
  const todo = ready ? live.find((p) => !p.progress.complete) : undefined;
  if (todo) return { kind: "build", project: { id: todo.id, title: todo.title } };
  return live.some((p) => p.status === "published") ? { kind: "sheet" } : null;
}

/**
 * How many RFPs this person saved and how many interests their company sent:
 * the same rows /dashboard/saved-rfps and /dashboard/interests list. A count
 * that can't be read is null, and its card is left out rather than shown as 0.
 */
async function activityCounts(userId: string, orgId: string | null): Promise<{ saved: number | null; interests: number | null }> {
  try {
    const supabase = await createClient();
    const [savedRows, interests] = await Promise.all([
      supabase.from("saved_rfps").select("rfp_id").eq("user_id", userId).limit(500),
      orgId ? supabase.from("rfp_interests").select("id", { count: "exact", head: true }).eq("trade_organization_id", orgId) : null,
    ]);
    // The saved page only lists RFPs still on the public board, so count those.
    const ids = ((savedRows.data as { rfp_id: string }[] | null) ?? []).map((r) => r.rfp_id);
    const visible = ids.length ? await supabase.from("rfp_public").select("id", { count: "exact", head: true }).in("id", ids) : null;
    return {
      saved: savedRows.error || visible?.error ? null : visible ? visible.count ?? 0 : 0,
      interests: !interests || interests.error ? null : interests.count ?? 0,
    };
  } catch {
    return { saved: null, interests: null };
  }
}

/** The trades this company lists under, for picking a relevant sponsor. */
async function orgTradeSlugs(orgId: string | null, demo: boolean): Promise<string[]> {
  if (!orgId || demo) return [];
  if (isVpsLiveCustomerAuth()) {
    const { results } = await vpsAppDatabase().prepare(`
      SELECT t.slug FROM organization_categories c
      JOIN trade_categories t ON t.id=c.category_id WHERE c.organization_id=?
    `).bind(orgId).all<{ slug: string }>();
    return results.map(({ slug }) => slug).filter(Boolean);
  }
  const supabase = await createClient();
  const { data } = await supabase
    .from("organization_categories")
    .select("trade_categories(slug)")
    .eq("organization_id", orgId);
  return ((data as unknown as { trade_categories: { slug: string } | null }[] | null) ?? [])
    .map((r) => r.trade_categories?.slug)
    .filter((s): s is string => Boolean(s));
}

/**
 * Where "Pro this month" starts counting: the first of this month (UTC), or
 * the day an active trial began when that is later (nothing before Pro).
 */
function ledgerStart(trialStartedAt: string | null, now: Date = new Date()): string {
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
  return trialStartedAt && trialStartedAt > monthStart ? trialStartedAt : monthStart;
}
