import Link from "@/i18n/link";
import { provinceFirst } from "@/lib/visitor-geo";
import { getVisitorCountry } from "@/lib/visitor-geo.server";
import { Lock } from "lucide-react";
import { requireRole, isDemoMode } from "@/lib/access/access";
import { listRfps, withPublicRfpPhotos } from "@/lib/data/rfps";
import { isOpenListing } from "@/lib/data/site-counters";
import { loadCompanyMatches } from "@/lib/alerts/match-server";
import { FEED_ALL_HREF, PROFILE_SERVICES_HREF } from "@/components/dashboard/matches-section";
import { PageHeader, DemoBanner } from "@/components/dashboard/stat-card";
import { RfpCard } from "@/components/public/rfp-card";
import { EmptyState } from "@/components/public/empty-state";
import { buttonVariants } from "@/components/ui/button";
import { getLang, getT, setLangFrom } from "@/i18n/server";
import { fmt, formatNumber } from "@/i18n/format";
import { regionName } from "@/i18n/terms";
import { gateKit } from "@/components/trial/gate-kit";
import type { Metadata } from "next";
import { getDictionary } from "@/i18n/dictionaries";
import { hasLocale } from "@/i18n/config";

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  return { title: getDictionary(hasLocale(lang) ? lang : "en").dash.meta.rfps };
}

/**
 * The trade's tender feed. By default: the open tenders that match the
 * company (its trades and regions, by the daily alert email's rule in
 * lib/alerts/match), closing soonest first. "?show=all": every open tender
 * in the company's country, its own province or state first. One country
 * only, never Canada and the U.S. together.
 */
export default async function RfpFeedPage({
  params,
  searchParams,
}: {
  params: Promise<object>;
  searchParams?: Promise<{ show?: string }>;
}) {
  await setLangFrom(params);
  const t = getT("dash").rfps;
  const lang = getLang();
  const session = await requireRole(["trade", "supplier"]);
  const demo = isDemoMode();
  const { country, province } = await getVisitorCountry({ session });
  const wantAll = (await searchParams)?.show === "all";
  // Read even on the "all" view, so the switch can say how many match.
  const result = await loadCompanyMatches(session, country);
  // Matches that can't be read fall back to every open tender, and say so.
  const showAll = wantAll || result.state === "unavailable";
  const listed = showAll
    ? provinceFirst((await listRfps({ country })).filter(isOpenListing), province, (r) => r.province)
    : result.state === "ready"
      ? result.matches.map((m) => m.item)
      : [];
  // Photos: only PMRFP-posted listings can have them, so this stays one small query.
  const rfps = await withPublicRfpPhotos(listed).catch(() => listed);
  const locked = !session.hasTradeAccess && !demo;
  // Trial-first: "Activate" is a free trial in one click for a company that can still start one.
  const gate = await gateKit(demo ? null : session, { returnPath: "/dashboard/rfps", paidHref: "/dashboard/billing" });

  const description = !showAll
    ? t.matchDesc[country]
    : province
      ? fmt(t.allDescLocal[country], { province: regionName(province, lang) })
      : t.allDesc[country];
  const matchesTab = result.state === "ready" ? fmt(t.tabMatchesN, { n: formatNumber(result.matches.length, lang) }) : t.tabMatches;

  return (
    <div>
      {demo && <DemoBanner />}
      <PageHeader title={t.title} description={description} />

      <nav aria-label={t.switchLabel} className="dash-switch">
        <Link href="/dashboard/rfps" className={`pf-chip${showAll ? "" : " on"}`} aria-current={showAll ? undefined : "page"}>
          {matchesTab}
        </Link>
        <Link href={FEED_ALL_HREF} className={`pf-chip${showAll ? " on" : ""}`} aria-current={showAll ? "page" : undefined}>
          {t.tabAll[country]}
        </Link>
      </nav>

      {!wantAll && result.state === "unavailable" && <p className="mb-4 text-sm text-muted-foreground">{t.unavailable}</p>}

      {locked && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-teal-300 bg-teal-50/60 p-4">
          <div className="flex items-center gap-2 text-sm">
            <Lock className="size-4 text-teal-600" />
            <span className="text-muted-foreground">
              <strong className="text-foreground">{t.lockedTitle}</strong> {t.lockedBody}
            </span>
          </div>
          {gate.btn("gate", t.activate, buttonVariants(), { plansClassName: "text-sm text-muted-foreground underline" })}
        </div>
      )}

      {!showAll && result.state === "needs_profile" ? (
        <EmptyState title={t.setupTitle} description={t.setupBody}>
          <div className="flex flex-col items-center gap-3">
            <Link href={PROFILE_SERVICES_HREF} className={buttonVariants()}>
              {t.setupCta}
            </Link>
            <Link href={FEED_ALL_HREF} className="text-sm font-medium text-teal-700 hover:underline">
              {t.seeAll[country]} →
            </Link>
          </div>
        </EmptyState>
      ) : rfps.length === 0 ? (
        showAll ? (
          <EmptyState title={t.allEmptyTitle} />
        ) : (
          <EmptyState title={t.matchEmptyTitle} description={t.matchEmptyBody}>
            <div className="flex flex-col items-center gap-3">
              <Link href={FEED_ALL_HREF} className={buttonVariants({ variant: "outline" })}>
                {t.seeAll[country]}
              </Link>
              <Link href={PROFILE_SERVICES_HREF} className="text-sm font-medium text-teal-700 hover:underline">
                {t.setupCta}
              </Link>
            </div>
          </EmptyState>
        )
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {rfps.map((rfp) => (
            <RfpCard key={rfp.slug} rfp={rfp} locked={locked} />
          ))}
        </div>
      )}
    </div>
  );
}
