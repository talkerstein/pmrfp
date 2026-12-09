import Link from "@/i18n/link";
import { buttonVariants } from "@/components/ui/button";
import type { HeroStat } from "@/components/dashboard/dash-hero";
import { PROFILE_SERVICES_HREF } from "@/components/dashboard/matches-section";
import type { CompanyMatches } from "@/lib/alerts/match-server";
import { getLang, getT } from "@/i18n/server";
import { fmt, formatNumber, plural } from "@/i18n/format";

/** From this many trades up, nearly every tender matches and the list stops being a filter. */
export const BROAD_TRADES = 15;

/**
 * "Bid criteria" on the trade dashboard: the trades and regions the match
 * rule reads (lib/alerts/match, the same rule as the alert email). It is the
 * company profile's own trades and service areas, edited in the same form;
 * there is no second set of filters.
 *  - nothing saved yet: the first step on the page, with one button.
 *  - saved: one line saying what is set, with an edit link; when the company
 *    ticked so many trades that everything matches, it says so.
 * A minimum contract value is not offered: public tenders on the board do
 * not publish an estimate, so there is nothing to filter on.
 */
export function BidCriteriaCard({ result }: { result: CompanyMatches }) {
  const t = getT("dash").home;
  const lang = getLang();
  if (result.state === "unavailable") return null;

  if (result.state === "needs_profile") {
    return (
      <section className="mt-6 rounded-lg border border-teal-300 bg-teal-50/60 p-6" data-section="bid-criteria" data-state="setup">
        <p className="eyebrow text-teal-700">{t.criteriaStep}</p>
        <h2 className="mt-1 text-lg font-semibold tracking-tight">{t.criteriaTitle}</h2>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{t.criteriaBody}</p>
        <Link href={PROFILE_SERVICES_HREF} className={buttonVariants({ className: "mt-4" })}>
          {t.criteriaCta}
        </Link>
      </section>
    );
  }

  const { trades, regions } = result.criteria;
  const broad = trades >= BROAD_TRADES;
  return (
    <section className="mt-6 rounded-lg border border-border bg-card px-5 py-4" data-section="bid-criteria" data-state={broad ? "broad" : "set"}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p className="text-sm">
          <span className="font-semibold text-foreground">{t.criteriaLabel}:</span>{" "}
          <span className="text-muted-foreground">
            {plural(trades, t.criteriaTrades, { n: formatNumber(trades, lang) })} · {plural(regions, t.criteriaRegions, { n: formatNumber(regions, lang) })}
          </span>
        </p>
        {broad ? (
          <Link href={PROFILE_SERVICES_HREF} className={buttonVariants({ size: "sm", variant: "outline" })}>{t.criteriaNarrow}</Link>
        ) : (
          <Link href={PROFILE_SERVICES_HREF} className="text-sm font-medium text-teal-700 hover:underline">{t.criteriaEdit}</Link>
        )}
      </div>
      {broad && <p className="mt-2 max-w-3xl text-sm text-muted-foreground">{fmt(t.criteriaBroad, { n: formatNumber(trades, lang) })}</p>}
    </section>
  );
}

/**
 * The hero's activity tiles: saved tenders and interests sent. A new account
 * has neither, and two big zeros are the first thing it would read, so a
 * tile shows only once its number is above zero (or can't be read: none).
 */
export function activityTiles(
  activity: { saved: number | null; interests: number | null },
  labels: { saved: string; interests: string },
  lang: Parameters<typeof formatNumber>[1],
): HeroStat[] {
  const out: HeroStat[] = [];
  if (activity.saved) out.push({ label: labels.saved, value: formatNumber(activity.saved, lang), href: "/dashboard/saved-rfps" });
  if (activity.interests) out.push({ label: labels.interests, value: formatNumber(activity.interests, lang), href: "/dashboard/interests" });
  return out;
}
