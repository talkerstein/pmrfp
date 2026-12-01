import type { Metadata } from "next";
import { AdsMenu } from "@/components/platform/ads/ads-screens";
import { mediaKitCounts } from "@/lib/platform/demo/ads-data";
import { getLang, getT, setLangFrom } from "@/i18n/server";
import { getDictionary } from "@/i18n/dictionaries";
import { hasLocale } from "@/i18n/config";

/**
 * Canvas boards "D-AdvertiseMenu" (desktop) and "X-Menu" (phone): every way
 * to advertise. Two are live and link to the real pages; the rest are
 * proposed formats shown as a demo with no rate.
 */
export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  return { title: getDictionary(hasLocale(lang) ? lang : "en").platformAds.menu.metaTitle };
}

export default async function PlatformAdsPage({ params }: { params: Promise<object> }) {
  await setLangFrom(params);
  const k = await mediaKitCounts(false);
  return <AdsMenu t={getT("platformAds")} feed={getT("platformFeed")} lang={getLang()} kit={{ open: k.open, winners: k.winners, country: getT("platformCore").home.country[k.market] }} />;
}
