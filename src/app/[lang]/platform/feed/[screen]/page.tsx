import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { FEED_SCREEN } from "@/components/platform/feed/feed-screens";
import { closingSoon } from "@/components/platform/platform-shell";
import { isFeedScreen } from "@/lib/platform/demo/feed";
import { getT, setLangFrom } from "@/i18n/server";
import { getDictionary } from "@/i18n/dictionaries";
import { hasLocale } from "@/i18n/config";

/**
 * The social feed's other demo screens (canvas boards S-*), one per slug in
 * FEED_SCREENS. Sample data only; an unknown slug is a 404.
 */
export async function generateMetadata({ params }: { params: Promise<{ lang: string; screen: string }> }): Promise<Metadata> {
  const { lang, screen } = await params;
  if (!isFeedScreen(screen)) return {};
  const t = getDictionary(hasLocale(lang) ? lang : "en").platformFeed;
  return { title: `${FEED_SCREEN[screen].title(t)} (${t.demo})` };
}

export default async function PlatformFeedScreenPage({ params }: { params: Promise<{ lang: string; screen: string }> }) {
  await setLangFrom(params);
  const { screen } = await params;
  if (!isFeedScreen(screen)) notFound();
  return FEED_SCREEN[screen].render({ t: getT("platformFeed"), tenders: await closingSoon(2) });
}
