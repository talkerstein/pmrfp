import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AD_SCREEN } from "@/components/platform/ads/ads-screens";
import { isAdScreen } from "@/lib/platform/demo/ads";
import { mediaKitCounts } from "@/lib/platform/demo/ads-data";
import { getLang, getT, setLangFrom } from "@/i18n/server";
import { getDictionary } from "@/i18n/dictionaries";
import { hasLocale } from "@/i18n/config";

/**
 * The other "Advertise with us" screens (canvas boards X-*): the ad formats,
 * the boost flow, the ad manager, billing, specs and the media kit. An
 * unknown slug is a 404.
 */
export async function generateMetadata({ params }: { params: Promise<{ lang: string; screen: string }> }): Promise<Metadata> {
  const { lang, screen } = await params;
  if (!isAdScreen(screen)) return {};
  return { title: AD_SCREEN[screen].title(getDictionary(hasLocale(lang) ? lang : "en").platformAds) };
}

export default async function PlatformAdScreenPage({ params }: { params: Promise<{ lang: string; screen: string }> }) {
  await setLangFrom(params);
  const { screen } = await params;
  if (!isAdScreen(screen)) notFound();
  const k = await mediaKitCounts(screen === "media-kit");
  return AD_SCREEN[screen].render({ t: getT("platformAds"), feed: getT("platformFeed"), lang: getLang(), kit: { open: k.open, winners: k.winners, country: getT("platformCore").home.country[k.market] } });
}
