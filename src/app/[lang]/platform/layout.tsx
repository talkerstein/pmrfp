import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ServerMarketProvider } from "@/components/geo/server-market";
import { PlatformShell } from "@/components/platform/platform-shell";
import { getUsdPerCad } from "@/lib/fx";
import { platformPreviewEnabled } from "@/lib/platform/preview";
import { getVisitorMarket } from "@/lib/visitor-geo.server";
import { setLangFrom } from "@/i18n/server";

/**
 * The platform redesign (Claude Design canvas "PMRFP Platform Redesign").
 * Dark unless PMRFP_PLATFORM_PREVIEW=enabled: every /platform URL is a 404,
 * and with the switch on the pages still stay out of search engines. A page
 * goes live by moving out of /platform onto its real URL.
 */
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function PlatformLayout({ children, params }: { children: React.ReactNode; params: Promise<object> }) {
  if (!platformPreviewEnabled()) notFound();
  const lang = await setLangFrom(params);
  // Every platform page is dynamic, so the country and currency are known on the server: one currency, never both.
  const [market, fx] = await Promise.all([getVisitorMarket(), getUsdPerCad()]);
  return (
    <ServerMarketProvider value={{ market, usdPerCad: fx.usdPerCad }}>
      <PlatformShell lang={lang}>{children}</PlatformShell>
    </ServerMarketProvider>
  );
}
