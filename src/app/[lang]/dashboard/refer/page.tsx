import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Link from "@/i18n/link";
import { PageHeader } from "@/components/dashboard/stat-card";
import { ReferPageBody } from "@/components/referrals/referral-card";
import { requireUser } from "@/lib/access/access";
import { getLang, getT, setLangFrom } from "@/i18n/server";
import { getDictionary } from "@/i18n/dictionaries";
import { hasLocale, localizePath } from "@/i18n/config";

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  return { title: getDictionary(hasLocale(lang) ? lang : "en").refer.meta.title, robots: { index: false, follow: false } };
}

/** /dashboard/refer: the member's referral link, sharing and who joined. Property managers have their own copy under /pm-dashboard. */
export default async function ReferPage({ params }: { params: Promise<object> }) {
  await setLangFrom(params);
  const lang = getLang();
  const session = await requireUser();
  if (session.profile.primary_role === "property_manager" || session.profile.primary_role === "real_estate_agent") {
    redirect(localizePath("/pm-dashboard/refer", lang));
  }
  const t = getT("refer").page;
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={t.title} description={t.intro} action={<Link href="/dashboard" className="text-sm text-muted-foreground underline underline-offset-2">{t.back}</Link>} />
      <ReferPageBody userId={session.userId} lang={lang} />
    </div>
  );
}
