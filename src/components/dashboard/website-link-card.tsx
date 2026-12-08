import Link from "@/i18n/link";
import { CircleDashed, Globe, Link2 } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { getOrgClickStats } from "@/lib/links/clicks";
import { linkStatus } from "@/lib/links/policy";
import { websiteDomain } from "@/lib/badge/install";
import { getT } from "@/i18n/server";
import type { Locale } from "@/i18n/config";
import { fmt, formatDate, formatNumber } from "@/i18n/format";
import type { Organization } from "@/types/db";

/**
 * "Your website link" on the trade dashboard: how PMRFP links to the
 * company's own website (lib/links/policy: nofollow ugc for every company,
 * followed only for a listing PMRFP marks trusted) and how many visits PMRFP
 * sent (lib/links/clicks). Server component: reads the company's own columns
 * and click counts with the service role for THIS company only (the caller
 * passes the signed-in member's own organization). No plan and no badge
 * changes the link, so the card never offers one as a way to a followed link.
 */
export async function WebsiteLinkCard({ org, lang }: { org: Organization; lang: Locale }) {
  const t = getT("dash").linkCard;
  const clicks = await getOrgClickStats(org.id);
  const domain = websiteDomain(org.website);
  const link = linkStatus({ profileStatus: org.profile_status, status: org.status, linkTrusted: org.link_trusted, riskFlagged: org.risk_flagged });

  return (
    <section className="mt-6 rounded-lg border border-border bg-card p-6" data-section="website-link" data-status={!domain ? "no-website" : link.earned ? "followed" : "nofollow"}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <Link2 className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden />
          <div>
            <h2 className="text-base font-semibold">{t.title}</h2>
            <p className="mt-1 flex items-center gap-1.5 text-sm font-medium">
              {!domain ? (
                <>
                  <Globe className="size-4 text-amber-600" aria-hidden />
                  <span className="text-amber-700">{t.statusNoSite}</span>
                </>
              ) : link.earned ? (
                <span className="text-teal-700">{t.statusFollowed}</span>
              ) : link.approved ? (
                <span className="text-teal-700">{t.statusNofollow}</span>
              ) : (
                <>
                  <CircleDashed className="size-4 text-muted-foreground" aria-hidden />
                  <span className="text-muted-foreground">{t.statusHidden}</span>
                </>
              )}
            </p>
          </div>
        </div>
        {!domain && (
          <Link href="/dashboard/company" className={buttonVariants({ variant: "outline" })}>
            {t.addWebsite}
          </Link>
        )}
      </div>

      {!domain ? (
        <p className="mt-3 text-sm text-muted-foreground">{t.noSiteBody}</p>
      ) : link.earned ? (
        <div className="mt-3 space-y-1 text-sm text-muted-foreground">
          <p>{fmt(t.followedBody, { domain })}</p>
          <p>
            {t.reasonTrusted}
            {org.link_earned_at ? ` ${fmt(t.followedSince, { date: formatDate(org.link_earned_at, lang, { year: "numeric", month: "long", day: "numeric" }) })}` : ""}
          </p>
        </div>
      ) : !link.approved ? (
        <p className="mt-3 text-sm text-muted-foreground">{t.stepApproval}</p>
      ) : (
        <div className="mt-3 space-y-2 text-sm text-muted-foreground">
          <p>{fmt(t.nofollowBody, { domain })}</p>
          {link.underReview && <p>{t.stepReview}</p>}
        </div>
      )}
      {domain && <p className="mt-2 text-xs text-muted-foreground">{t.note}</p>}

      {domain && (
        <div className="mt-4 border-t border-border pt-3 text-sm" data-clicks={clicks ? clicks.last30 : "n/a"}>
          {clicks && clicks.total > 0 ? (
            <p className="font-medium">
              {fmt(t.clicks, { n: formatNumber(clicks.last30, lang) })}
              <span className="ml-2 font-normal text-muted-foreground">{fmt(t.clicksTotal, { total: formatNumber(clicks.total, lang) })}</span>
            </p>
          ) : (
            <p className="text-muted-foreground">{t.clicksNone}</p>
          )}
        </div>
      )}
    </section>
  );
}
