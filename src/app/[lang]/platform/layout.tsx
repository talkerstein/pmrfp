import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "@/i18n/link";
import { ServerMarketProvider } from "@/components/geo/server-market";
import { PlatformShell } from "@/components/platform/platform-shell";
import { getSession } from "@/lib/access/access";
import { getUsdPerCad } from "@/lib/fx";
import { platformAccess, platformPreviewEnabled } from "@/lib/platform/preview";
import { getVisitorMarket } from "@/lib/visitor-geo.server";
import { setLangFrom } from "@/i18n/server";

/**
 * The platform redesign (Claude Design canvas "PMRFP Platform Redesign").
 * Dark unless PMRFP_PLATFORM_PREVIEW=enabled: every /platform URL is a 404,
 * except for signed-in admins, who can review it on the live site. With the
 * switch on the pages still stay out of search engines. A page goes live by
 * moving out of /platform onto its real URL.
 */
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function PlatformLayout({ children, params }: { children: React.ReactNode; params: Promise<object> }) {
  // The session is only read when the preview has been switched off, to let admins through.
  const role = platformPreviewEnabled() ? null : ((await getSession().catch(() => null))?.profile.primary_role ?? null);
  const access = platformAccess(role);
  if (access === "hidden") notFound();
  const lang = await setLangFrom(params);
  // Every platform page is dynamic, so the country and currency are known on the server: one currency, never both.
  const [market, fx] = await Promise.all([getVisitorMarket(), getUsdPerCad()]);
  return (
    <ServerMarketProvider value={{ market, usdPerCad: fx.usdPerCad }}>
      {/* Admin-only screen text stays in English (src/i18n/README.md). */}
      {access === "admin" && (
        <div role="status" style={{ background: "#FFF1CC", color: "#6B3A00", padding: "8px 24px", fontSize: 14, fontWeight: 700 }}>
          Admin preview. Only signed-in admins can see these pages; everyone else gets a 404.{" "}
          <Link href="/platform/emails" style={{ color: "inherit" }}>Email previews</Link> · <Link href="/platform/activity" style={{ color: "inherit" }}>Activity</Link> · <Link href="/platform/feed" style={{ color: "inherit" }}>Live feed</Link> · <Link href="/platform/automations" style={{ color: "inherit" }}>Automations demo</Link> · <Link href="/platform/ads" style={{ color: "inherit" }}>Advertising</Link>
        </div>
      )}
      <PlatformShell lang={lang}>{children}</PlatformShell>
    </ServerMarketProvider>
  );
}
