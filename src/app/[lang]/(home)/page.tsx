import type { Metadata } from "next";
import { ServerMarketProvider } from "@/components/geo/server-market";
import { PlatformShell } from "@/components/platform/platform-shell";
import { getSession } from "@/lib/access/access";
import { getUsdPerCad } from "@/lib/fx";
import { newHomeAtRoot } from "@/lib/home-v2/config";
import { SITE } from "@/lib/site";
import { getVisitorMarket } from "@/lib/visitor-geo.server";
import { setLangFrom } from "@/i18n/server";
import { getDictionary } from "@/i18n/dictionaries";
import { hasLocale } from "@/i18n/config";
import { alternatesFor } from "@/i18n/metadata";
import PlatformHomePage from "../platform/page";
import HomeV2Page from "./home-v2/page";

/**
 * Homepage. Two pages share the address (newHomeAtRoot, lib/home-v2/config):
 *
 * - Signed out, in English: the scroll story into the live marketplace
 *   (./home-v2/page), since Dec 21, 2026.
 * - Members, and everyone in French or Spanish: the platform home feed
 *   (../platform/page), the home since Dec 1, 2026. Members keep their matched
 *   tenders, saves and first steps there, and /?setup=tailor opens the trade
 *   and area picker. The new page is not translated yet.
 *
 * Either way it is indexable, with the same title, description, canonical and
 * hreflang as before. Organization + WebSite JSON-LD come from the root layout.
 * The home before both is kept at /classic.
 */
// Production reads the current board at request time, and the feed is matched to the visitor.
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  const l = hasLocale(lang) ? lang : "en";
  const t = getDictionary(l).home.meta;
  return {
    title: { absolute: `${SITE.name} — ${t.title}` },
    description: t.description,
    alternates: alternatesFor(l, "/"),
  };
}

export default async function HomePage({ params, searchParams }: { params: Promise<object>; searchParams: Promise<{ setup?: string }> }) {
  const lang = await setLangFrom(params);
  const [market, fx, session] = await Promise.all([getVisitorMarket(), getUsdPerCad(), getSession().catch(() => null)]);
  if (newHomeAtRoot({ lang, signedIn: !!session })) return <HomeV2Page params={params} />;
  return (
    <ServerMarketProvider value={{ market, usdPerCad: fx.usdPerCad }}>
      <PlatformShell lang={lang}>
        <PlatformHomePage params={params} searchParams={searchParams} />
      </PlatformShell>
    </ServerMarketProvider>
  );
}
