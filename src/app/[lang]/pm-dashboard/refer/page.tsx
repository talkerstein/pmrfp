import type { Metadata } from "next";
import Link from "@/i18n/link";
import { PageHeader } from "@/components/dashboard/stat-card";
import { ReferPageBody } from "@/components/referrals/referral-card";
import { requireRole } from "@/lib/access/access";
import { getLang, getT, setLangFrom } from "@/i18n/server";
import { getDictionary } from "@/i18n/dictionaries";
import { hasLocale } from "@/i18n/config";

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  return { title: getDictionary(hasLocale(lang) ? lang : "en").refer.meta.title, robots: { index: false, follow: false } };
}

/** /pm-dashboard/refer: the property manager's referral link, sharing and who joined. */
export default async function PmReferPage({ params }: { params: Promise<object> }) {
  await setLangFrom(params);
  const lang = getLang();
  const session = await requireRole(["property_manager", "real_estate_agent"]);
  const t = getT("refer").page;
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={t.title} description={t.intro} action={<Link href="/pm-dashboard" className="text-sm text-muted-foreground underline underline-offset-2">{t.back}</Link>} />
      <ReferPageBody userId={session.userId} lang={lang} />
    </div>
  );
}
