import "./platform.css";
import "./platform-core.css";
import type { ReactNode } from "react";
import { MEMBER_ONLY, PLATFORM_MORE, PLATFORM_NAV, PLATFORM_TABS, SIGN_UP, type RoleKind } from "@/lib/platform/nav";
import type { Locale } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";
import { homeV2Enabled } from "@/lib/home-v2/config";
import { CachedFrame, PlatformHeader, PlatformSideNav, PlatformTabBar, type ChromeGroup, type ChromeLink } from "./platform-chrome";

/**
 * The menu, tabs and phone menu for one viewer. Kept in this file, which
 * reads nothing about the request, so cached pages can import it
 * (test/unit/isr-no-request-data.test.ts walks the imports).
 */
export function shellChrome(lang: Locale, kind: RoleKind, signedIn: boolean) {
  const t = getDictionary(lang).platform;
  const g = getDictionary(lang).platformGate.nav;
  // A signed-out visitor sees the member pages in the menu, locked, and the link goes to sign-up.
  const link = (href: string, icon: ChromeLink["icon"], label: string, tag?: string): ChromeLink =>
    !signedIn && MEMBER_ONLY.has(href) ? { href: SIGN_UP, icon, label, locked: true, memberHref: href } : { href, icon, label, tag };
  const side: ChromeGroup[] = [
    { items: PLATFORM_NAV[kind].map((n) => link(n.href, n.icon, t.nav[n.key])) },
    ...PLATFORM_MORE.map((m) => ({ title: g.groups[m.group], items: m.items.map((n) => link(n.href, n.icon, g[n.key], m.group === "soon" ? g.preview : undefined)) })),
  ];
  const tabs: ChromeLink[] = PLATFORM_TABS.map((n) => ({ href: n.href, icon: n.icon, label: t.tabs[n.key as keyof typeof t.tabs] }));
  const menu: ChromeLink[] = [
    { href: "/rfps", label: t.menu.findWork },
    { href: "/directory", label: t.menu.hireTrades },
    { href: "/contract-winners", label: t.menu.winners },
    { href: "/buyers", label: g.buyers },
    { href: "/major-projects", label: g.projects },
    { href: "/jobs", label: t.menu.jobs },
    { href: "/forum", label: t.menu.forum },
    { href: "/for-trades", label: t.menu.forTrades },
    { href: "/for-property-managers", label: t.menu.forPms },
    { href: "/platform/for-real-estate", label: t.menu.forRealEstate },
    { href: "/pricing", label: t.menu.pricing },
    { href: "/platform/saved", label: t.menu.saved },
    { href: "/platform/account", label: t.menu.account },
  ];
  const join = signedIn ? null : { title: g.joinTitle, body: g.joinBody, cta: g.joinCta, href: SIGN_UP };
  return { t, g, side, tabs, menu, join };
}

/**
 * The shell for pages that are built once and served to everyone. Nothing
 * about the visitor is read (no session, no country), so the page stays
 * cacheable. The menu is built signed-out and the browser asks /api/me once to
 * give a member their own menu back; there is no ticker.
 */
export function CachedPlatformShell({ lang, children }: { lang: Locale; children: ReactNode }) {
  const { t, g, side, tabs, menu, join } = shellChrome(lang, "work", false);
  return (
    <CachedFrame
      top={<PlatformHeader t={t.shell} lang={lang} menu={menu} signedIn={false} accountLabel={t.menu.account} tradePro={homeV2Enabled()} probe />}
      side={<PlatformSideNav label={t.shell.platformNav} note={t.shell.freeNote} groups={side} lang={lang} lockedLabel={g.locked} join={join} probe />}
      tabs={<PlatformTabBar label={t.shell.mainNav} items={tabs} lang={lang} />}
    >
      {children}
    </CachedFrame>
  );
}
