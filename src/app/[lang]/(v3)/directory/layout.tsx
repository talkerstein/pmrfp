import { ServerMarketProvider } from "@/components/geo/server-market";
import { PlatformShell } from "@/components/platform/platform-shell";
import { getUsdPerCad } from "@/lib/fx";
import { getVisitorMarket } from "@/lib/visitor-geo.server";
import { setLangFrom } from "@/i18n/server";

/** These pages wear the platform shell (lib/platform/real-pages); content, address and search tags are unchanged. */
export default async function Layout({ children, params }: { children: React.ReactNode; params: Promise<object> }) {
  const lang = await setLangFrom(params);
  const [market, fx] = await Promise.all([getVisitorMarket(), getUsdPerCad()]);
  return (
    <ServerMarketProvider value={{ market, usdPerCad: fx.usdPerCad }}>
      <PlatformShell lang={lang}>{children}</PlatformShell>
    </ServerMarketProvider>
  );
}
