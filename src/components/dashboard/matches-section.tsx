import Link from "@/i18n/link";
import { buttonVariants } from "@/components/ui/button";
import { OpportunityCard } from "@/components/platform/opportunity-card";
import { DashSection, type HeroStat } from "@/components/dashboard/dash-hero";
import type { CompanyMatches, MatchedTender } from "@/lib/alerts/match-server";
import { getLang, getT } from "@/i18n/server";
import { fmt, formatDate, formatNumber, plural } from "@/i18n/format";
import { regionName, tradeName } from "@/i18n/terms";

/** How many matches the dashboard home lists; the feed has the rest. */
export const TOP_MATCHES = 5;
/** Trades and regions are edited in the company form's "services" section. */
export const PROFILE_SERVICES_HREF = "/dashboard/company#services";
export const FEED_ALL_HREF = "/dashboard/rfps?show=all";

/** Which of trades / regions a company still has to add. */
export function missingKey(missing: { trades: boolean; regions: boolean }): "both" | "trades" | "regions" {
  return missing.trades && missing.regions ? "both" : missing.trades ? "trades" : "regions";
}

/**
 * The hero tile: the true number of open tenders that match, a prompt to add
 * trades or regions when nothing can match yet, or no tile when the count
 * can't be read (never a 0 that isn't real).
 */
export function matchTile(result: CompanyMatches): HeroStat | null {
  const t = getT("dash").home;
  if (result.state === "ready") {
    return { label: t.matchTile, value: formatNumber(result.matches.length, getLang()), hint: t.matchTileHint, href: "/dashboard/rfps" };
  }
  if (result.state === "needs_profile") {
    return { label: t.matchTile, value: t.setupTitle[missingKey(result.missing)], hint: t.matchTileSetupHint, href: PROFILE_SERVICES_HREF, prompt: true };
  }
  return null;
}

/** "Your trade: Roofing", "Your region: Toronto", "Closes Dec 12". */
export function MatchReasons({ match }: { match: MatchedTender }) {
  const t = getT("dash").home;
  const lang = getLang();
  const deadline = match.item.deadline;
  return (
    <ul className="dash-why" aria-label={t.whyLabel}>
      {match.trades.map((name) => (
        <li key={`t:${name}`}>{fmt(t.whyTrade, { trade: tradeName(name, lang) })}</li>
      ))}
      {match.region && <li>{fmt(t.whyRegion, { region: regionName(match.region, lang) })}</li>}
      {deadline && (
        <li className="when">
          {/* Same day as the deadline tile: the date part, at noon UTC. */}
          {fmt(t.whyCloses, { date: formatDate(`${deadline.slice(0, 10)}T12:00:00Z`, lang, { month: "short", day: "numeric" }) })}
        </li>
      )}
    </ul>
  );
}

/**
 * "Tenders that match you" on the dashboard home: the top matches with why
 * each one matched, a plain "none right now" with a link to every open
 * tender in the company's country, or a prompt to add trades and regions.
 * Nothing at all when the matches can't be read.
 */
export function MatchesSection({ result }: { result: CompanyMatches }) {
  const t = getT("dash").home;
  const lang = getLang();
  if (result.state === "unavailable") return null;

  if (result.state === "needs_profile") {
    return (
      <section className="mt-6 rounded-lg border border-teal-300 bg-teal-50/60 p-6" data-section="matches">
        <h2 className="text-base font-semibold">{t.setupTitle[missingKey(result.missing)]}</h2>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{t.setupBody}</p>
        <Link href={PROFILE_SERVICES_HREF} className={buttonVariants({ className: "mt-4" })}>
          {t.setupCta}
        </Link>
      </section>
    );
  }

  const n = result.matches.length;
  if (n === 0) {
    return (
      <DashSection title={t.matchTitle} sub={t.matchSub[result.country]}>
        <div className="rounded-lg border border-border bg-card p-6" data-section="matches">
          <p className="text-sm">{t.noMatch}</p>
          <div className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-sm font-medium">
            <Link href={FEED_ALL_HREF} className="text-teal-700 hover:underline">
              {t.noMatchAll[result.country]} →
            </Link>
            <Link href={PROFILE_SERVICES_HREF} className="text-muted-foreground hover:underline">
              {t.noMatchEdit}
            </Link>
          </div>
        </div>
      </DashSection>
    );
  }

  return (
    <DashSection
      title={t.matchTitle}
      sub={t.matchSub[result.country]}
      all={{ href: "/dashboard/rfps", label: plural(n, t.matchAll, { n: formatNumber(n, lang) }) }}
    >
      <div className="dash-opps" data-section="matches">
        {result.matches.slice(0, TOP_MATCHES).map((m) => (
          <OpportunityCard key={m.item.slug} item={m.item} reasons={<MatchReasons match={m} />} />
        ))}
      </div>
    </DashSection>
  );
}
