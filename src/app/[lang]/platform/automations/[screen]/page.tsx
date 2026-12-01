import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { autoScreen } from "@/components/platform/auto/auto-screens";
import { isAutoScreen } from "@/lib/platform/demo/automations";
import { getT, setLangFrom } from "@/i18n/server";
import { getDictionary } from "@/i18n/dictionaries";
import { hasLocale } from "@/i18n/config";

/**
 * The automations store's other demo screens (canvas boards A-*): one page
 * per automation, plus bundles, setup, checkout and the management screens.
 * Sample data only; an unknown slug is a 404.
 */
export async function generateMetadata({ params }: { params: Promise<{ lang: string; screen: string }> }): Promise<Metadata> {
  const { lang, screen } = await params;
  const t = getDictionary(hasLocale(lang) ? lang : "en").platformAuto;
  const s = isAutoScreen(screen) ? autoScreen(screen, t) : null;
  return s ? { title: `${s.title} (${t.demo})` } : {};
}

export default async function PlatformAutomationScreenPage({ params }: { params: Promise<{ lang: string; screen: string }> }) {
  await setLangFrom(params);
  const { screen } = await params;
  const s = isAutoScreen(screen) ? autoScreen(screen, getT("platformAuto")) : null;
  if (!s) notFound();
  return s.body;
}
