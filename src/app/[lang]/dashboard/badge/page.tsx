import type { Metadata } from "next";
import Link from "@/i18n/link";
import { BadgeCheck, CircleDashed, Globe } from "lucide-react";
import { requireRole } from "@/lib/access/access";
import { PageHeader } from "@/components/dashboard/stat-card";
import { buttonVariants } from "@/components/ui/button";
import { BadgeKit } from "@/components/badge/badge-kit";
import { badgeEligible, isBadgePlatform, type BadgePlatform } from "@/lib/badge/kit";
import { badgeHtml } from "@/lib/badge/snippet";
import { getOrgBadgeStatus } from "@/lib/badge/server";
import { websiteDomain } from "@/lib/badge/install";
import { BADGE_STRINGS, mailtoUrl } from "@/lib/lifecycle/badge-copy";
import { SITE } from "@/lib/site";
import { getLang, getT, setLangFrom } from "@/i18n/server";
import { getDictionary } from "@/i18n/dictionaries";
import { hasLocale, localizePath } from "@/i18n/config";
import { fmt } from "@/i18n/format";

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  return { title: getDictionary(hasLocale(lang) ? lang : "en").partners.badge.kit.metaTitle };
}

/**
 * The member's own badge kit (the holiday email's "Get My Badge" lands here).
 * Approved, public companies get the code; anyone else is sent to finish
 * their listing first, since the badge links to the public profile.
 */
export default async function DashboardBadgePage({ params }: { params: Promise<object> }) {
  await setLangFrom(params);
  const lang = getLang();
  const t = getT("partners").badge;
  const k = t.kit;
  const card = getT("dash").badgeCard;
  const session = await requireRole(["trade", "supplier"]);
  const org = session.organization;

  if (!org || !badgeEligible(org)) {
    return (
      <div className="max-w-2xl">
        <PageHeader title={k.title} description={k.intro} />
        <div className="rounded-lg border border-dashed border-teal-300 bg-teal-50/60 p-5" data-section="badge-not-ready">
          <h2 className="text-base font-semibold">{k.notReady.title}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{k.notReady.body}</p>
          <Link href="/dashboard/company/finish" className={buttonVariants({ className: "mt-4" })}>
            {k.notReady.cta}
          </Link>
        </div>
      </div>
    );
  }

  const slug = org.slug!;
  const base = SITE.url.replace(/\/$/, "");
  const profileUrl = `${base}${localizePath(`/directory/${slug}`, lang)}`;
  const status = await getOrgBadgeStatus({ id: org.id, slug, website: org.website ?? null });
  const domain = websiteDomain(org.website ?? null);
  const detected = Boolean(status?.install.detected);
  const platforms = t.where
    .filter((w): w is typeof w & { id: BadgePlatform } => isBadgePlatform(w.id))
    .map((w) => ({ id: w.id, title: w.title, desc: w.desc }));
  const mail = BADGE_STRINGS[lang].mail;
  const codeFor = (theme: "light" | "dark") => badgeHtml({ kind: "listed", base, slug, pageUrl: profileUrl, name: org.name, lang, theme });
  const mailto = { light: mailtoUrl(mail.subject, mail.body(codeFor("light"), profileUrl)), dark: mailtoUrl(mail.subject, mail.body(codeFor("dark"), profileUrl)) };

  return (
    <div className="max-w-3xl">
      <PageHeader title={k.title} description={k.intro} />
      <p className="mb-6 flex items-center gap-1.5 text-sm font-medium" data-status={detected ? "detected" : domain ? "none" : "no-website"}>
        {detected ? (
          <>
            <BadgeCheck className="size-4 text-teal-600" aria-hidden />
            <span className="text-teal-700">{fmt(card.statusDetected, { domain: status!.install.domain ?? domain ?? "" })}</span>
          </>
        ) : domain ? (
          <>
            <CircleDashed className="size-4 text-muted-foreground" aria-hidden />
            <span className="text-muted-foreground">{card.statusNone}</span>
          </>
        ) : (
          <>
            <Globe className="size-4 text-amber-600" aria-hidden />
            <span className="text-amber-700">{card.statusNoSite}</span>
          </>
        )}
      </p>

      <BadgeKit
        base={base}
        slug={slug}
        profileUrl={profileUrl}
        name={org.name}
        lang={lang}
        platforms={platforms}
        mailto={mailto}
        strings={{
          themeLabel: k.themeLabel,
          light: k.light,
          dark: k.dark,
          preview: k.preview,
          getBadge: k.getBadge,
          copiedCode: k.copiedCode,
          copyFailed: k.copyFailed,
          codeLabel: k.codeLabel,
          codeLabelDark: k.codeLabelDark,
          textLinkLabel: k.textLinkLabel,
          platformsLabel: k.platformsLabel,
          emailWebPerson: k.emailWebPerson,
        }}
      />

      <p className="mt-8 text-xs leading-relaxed text-muted-foreground">{k.honest}</p>
      <p className="mt-3 text-sm">
        <Link href={`/directory/${slug}`} className="font-medium text-teal-700 hover:underline">
          {k.viewProfile} →
        </Link>
      </p>
    </div>
  );
}
