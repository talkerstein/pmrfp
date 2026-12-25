import Link from "@/i18n/link";
import { Gift, Users } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { ReferShare, type ReferShareLabels } from "@/components/referrals/refer-share";
import { vpsAppDatabase } from "@/lib/d1/http-binding";
import { growthAvailable } from "@/lib/growth/member-tables";
import { memberReferralStats, type MemberReferralStats } from "@/lib/referrals/store";
import { defaultInvite, inviteSubject, referralLink, type InviteLang } from "@/lib/referrals/rules";
import { SITE } from "@/lib/site";
import { getT } from "@/i18n/server";
import type { Locale } from "@/i18n/config";
import { formatDate, plural } from "@/i18n/format";

/** The member's referral stats, or null while the feature is switched off (tables not applied, preview, demo). */
export async function loadReferralStats(userId: string): Promise<MemberReferralStats | null> {
  if (!(await growthAvailable())) return null;
  try {
    return await memberReferralStats(userId, vpsAppDatabase());
  } catch {
    return null;
  }
}

function shareLabels(): ReferShareLabels {
  return getT("refer").share;
}

function inviteLang(lang: Locale): InviteLang {
  return lang === "fr" || lang === "es" ? lang : "en";
}

/** "3 people joined through your link · 2 finished their profiles · 14 visits" */
export function ReferralStatsLine({ stats, lang }: { stats: MemberReferralStats; lang: Locale }) {
  const t = getT("refer").stats;
  void lang;
  if (stats.joined === 0) {
    return (
      <p className="text-sm text-muted-foreground" data-stat="joined" data-value={0}>
        {t.none}
        {stats.clicks > 0 && <> {plural(stats.clicks, t.visits)}.</>}
      </p>
    );
  }
  return (
    <p className="text-sm" data-stat="joined" data-value={stats.joined}>
      <strong className="font-semibold text-foreground">{plural(stats.joined, t.joined)}</strong>
      {stats.profileComplete > 0 && <span className="text-muted-foreground"> · {plural(stats.profileComplete, t.complete)}</span>}
      {stats.clicks > 0 && <span className="text-muted-foreground"> · {plural(stats.clicks, t.visits)}</span>}
    </p>
  );
}

/**
 * "Refer a friend" on the trade and PM dashboards: the member's own link,
 * the editable invitation, one-tap sharing and how many joined. Hidden
 * until the growth tables exist on the live database.
 */
export async function ReferralCard({ userId, lang, pageHref }: { userId: string; lang: Locale; pageHref: string }) {
  const stats = await loadReferralStats(userId);
  if (!stats?.code) return null;
  const t = getT("refer");
  const il = inviteLang(lang);
  return (
    <section id="refer" className="mt-6 scroll-mt-24 rounded-lg border border-border bg-card p-6" data-section="refer-a-friend">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <Gift className="mt-0.5 size-5 shrink-0 text-teal-600" aria-hidden />
          <div>
            <h2 className="text-base font-semibold">{t.card.title}</h2>
            <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{t.card.body}</p>
          </div>
        </div>
        <Link href={pageHref} className={buttonVariants({ variant: "outline" })}>
          <Users className="size-4" aria-hidden /> {t.card.open}
        </Link>
      </div>
      <div className="mt-4">
        <ReferralStatsLine stats={stats} lang={lang} />
      </div>
      <div className="mt-4">
        <ReferShare link={referralLink(SITE.url, stats.code)} lang={il} defaultText={defaultInvite(il)} subject={inviteSubject(il)} labels={shareLabels()} />
      </div>
    </section>
  );
}

/** The full /dashboard/refer (and /pm-dashboard/refer) body. */
export async function ReferPageBody({ userId, lang }: { userId: string; lang: Locale }) {
  const t = getT("refer");
  const stats = await loadReferralStats(userId);
  if (!stats?.code) {
    return <p className="rounded-lg border border-dashed border-border p-6 text-sm text-muted-foreground">{t.card.notReady}</p>;
  }
  const il = inviteLang(lang);
  return (
    <div className="space-y-6">
      <section className="rounded-lg border border-border bg-card p-6" data-section="refer-share-page">
        <ReferralStatsLine stats={stats} lang={lang} />
        <div className="mt-4">
          <ReferShare link={referralLink(SITE.url, stats.code)} lang={il} defaultText={defaultInvite(il)} subject={inviteSubject(il)} labels={shareLabels()} />
        </div>
      </section>

      <section className="rounded-lg border border-border bg-card p-6">
        <h2 className="text-base font-semibold">{t.page.howTitle}</h2>
        <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-sm text-muted-foreground">
          <li>{t.page.how1}</li>
          <li>{t.page.how2}</li>
          <li>{t.page.how3}</li>
        </ol>
      </section>

      <section className="rounded-lg border border-border bg-card p-6" data-section="refer-recent">
        <h2 className="text-base font-semibold">{t.page.recentTitle}</h2>
        {stats.recent.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">{t.page.recentEmpty}</p>
        ) : (
          <table className="mt-3 w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wide text-muted-foreground">
                <th className="py-2 font-medium">{t.page.colName}</th>
                <th className="py-2 font-medium">{t.page.colJoined}</th>
                <th className="py-2 font-medium">{t.page.colProfile}</th>
              </tr>
            </thead>
            <tbody>
              {stats.recent.map((r, i) => (
                <tr key={i} className="border-t border-border">
                  <td className="py-2">{r.name || t.page.someone}</td>
                  <td className="py-2 text-muted-foreground">{formatDate(r.joinedAt, lang)}</td>
                  <td className="py-2">{r.profileComplete ? <span className="text-teal-700">{t.page.profileDone}</span> : <span className="text-muted-foreground">{t.page.profilePending}</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
