import type { Metadata } from "next";
import { AutoStore } from "@/components/platform/auto/auto-screens";
import { getT, setLangFrom } from "@/i18n/server";
import { getDictionary } from "@/i18n/dictionaries";
import { hasLocale } from "@/i18n/config";

/**
 * Canvas boards "D-Automations" (desktop) and "A-Store" (phone): the
 * automations store. A proposed product shown as a demo: nothing runs, and
 * every price reads "Price not set".
 */
export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  const t = getDictionary(hasLocale(lang) ? lang : "en").platformAuto;
  return { title: `${t.store.metaTitle} (${t.demo})` };
}

export default async function PlatformAutomationsPage({ params }: { params: Promise<object> }) {
  await setLangFrom(params);
  return <AutoStore t={getT("platformAuto")} />;
}
