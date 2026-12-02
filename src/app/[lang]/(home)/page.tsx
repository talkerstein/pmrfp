import type { Metadata } from "next";
import { ServerMarketProvider } from "@/components/geo/server-market";
import { PlatformShell } from "@/components/platform/platform-shell";
import { getUsdPerCad } from "@/lib/fx";
import { SITE } from "@/lib/site";
import { getVisitorMarket } from "@/lib/visitor-geo.server";
import { setLangFrom } from "@/i18n/server";
import { getDictionary } from "@/i18n/dictionaries";
import { hasLocale } from "@/i18n/config";
import { alternatesFor } from "@/i18n/metadata";
import PlatformHomePage from "../platform/page";

/**
 * Homepage: the platform redesign's home feed (role picker, matched tenders,
 * winners, trades), inside the platform shell. It replaced the previous
 * homepage on Dec 1, 2026; that one is kept at /classic. Indexable, with the
 * same title, description, canonical and hreflang as before. Organization +
 * WebSite JSON-LD come from the root layout.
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
  const [market, fx] = await Promise.all([getVisitorMarket(), getUsdPerCad()]);
  return (
    <ServerMarketProvider value={{ market, usdPerCad: fx.usdPerCad }}>
      <PlatformShell lang={lang}>
        <PlatformHomePage params={params} searchParams={searchParams} />
      </PlatformShell>
    </ServerMarketProvider>
  );
}
