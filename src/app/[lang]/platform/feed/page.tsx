import type { Metadata } from "next";
import { FeedHome } from "@/components/platform/feed/feed-screens";
import { closingSoon } from "@/components/platform/platform-shell";
import { getT, setLangFrom } from "@/i18n/server";
import { getDictionary } from "@/i18n/dictionaries";
import { hasLocale } from "@/i18n/config";

/**
 * Canvas boards "D-Feed" (desktop) and "S-Feed" (phone): the social feed
 * home. A demo on sample data: there is no feed backend, so nothing is
 * posted, followed or stored. The one tender card is a real open tender.
 */
export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  const t = getDictionary(hasLocale(lang) ? lang : "en").platformFeed;
  return { title: `${t.home.metaTitle} (${t.demo})` };
}

export default async function PlatformFeedPage({ params }: { params: Promise<object> }) {
  await setLangFrom(params);
  return <FeedHome t={getT("platformFeed")} tenders={await closingSoon(2)} />;
}
