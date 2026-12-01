import "./platform.css";
import "./platform-core.css";
import type { ReactNode } from "react";
import { getSession } from "@/lib/access/access";
import { listRfps } from "@/lib/data/rfps";
import { isOpenListing } from "@/lib/data/site-counters";
import { MEMBER_ONLY, PLATFORM_MORE, PLATFORM_NAV, PLATFORM_TABS, SIGN_UP, roleKind } from "@/lib/platform/nav";
import { getVisitorMarket } from "@/lib/visitor-geo.server";
import type { RfpListItem } from "@/lib/data/types";
import type { Locale } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";
import { fmt, formatDate } from "@/i18n/format";
import { regionName, tradeName } from "@/i18n/terms";
import { PlatformHeader, PlatformSideNav, PlatformTabBar, type ChromeGroup, type ChromeLink } from "./platform-chrome";

/** Open tenders in the visitor's country, soonest closing first. Empty when the board can't be read. */
export async function closingSoon(limit: number): Promise<RfpListItem[]> {
  try {
    const country = await getVisitorMarket();
    const rows = await listRfps({ country });
    return rows
      .filter((r) => isOpenListing(r) && r.deadline)
      .sort((a, b) => (a.deadline ?? "").localeCompare(b.deadline ?? ""))
      .slice(0, limit);
  } catch {
    return [];
  }
}

/**
 * The strip of real tenders closing next, under the top bar. Rendered twice
 * so the loop is seamless; hidden from assistive tech (the same tenders are
 * on the board).
 */
function Ticker({ items, lang, closesOn }: { items: RfpListItem[]; lang: Locale; closesOn: string }) {
  if (items.length === 0) return null;
  const row = (r: RfpListItem, i: number) => (
    <span key={`${r.slug}-${i}`}>
      <span className="k">{[r.categories[0] ? tradeName(r.categories[0], lang) : null, regionName(r.city ?? r.regionName ?? r.province ?? "", lang)].filter(Boolean).join(" - ")}</span>
      <strong>{r.title.length > 70 ? `${r.title.slice(0, 68)}…` : r.title}</strong>
      <span className="w">{fmt(closesOn, { date: formatDate(`${(r.deadline ?? "").slice(0, 10)}T12:00:00Z`, lang, { month: "short", day: "numeric" }) })}</span>
    </span>
  );
  return (
    <div aria-hidden className="pf-tick">
      <div className="pf-tick-run">{[...items, ...items].map(row)}</div>
    </div>
  );
}

/**
 * Server frame for every page of the platform redesign: top bar, ticker,
 * role-based side menu, phone tab bar and menu around one <main>.
 * `bare` drops the side menu for full-width pages (landings, checkout).
 */
export async function PlatformShell({ lang, bare = false, children }: { lang: Locale; bare?: boolean; children: ReactNode }) {
  const t = getDictionary(lang).platform;
  const [session, ticker] = await Promise.all([getSession().catch(() => null), closingSoon(6)]);
  const kind = roleKind(session?.profile?.primary_role ?? null);
  const g = getDictionary(lang).platformGate.nav;
  // A signed-out visitor sees the member pages in the menu, locked, and the link goes to sign-up.
  const link = (href: string, icon: ChromeLink["icon"], label: string, tag?: string): ChromeLink =>
    !session && MEMBER_ONLY.has(href) ? { href: SIGN_UP, icon, label, locked: true } : { href, icon, label, tag };
  const side: ChromeGroup[] = [
    { items: PLATFORM_NAV[kind].map((n) => link(n.href, n.icon, t.nav[n.key])) },
    ...PLATFORM_MORE.map((m) => ({ title: g.groups[m.group], items: m.items.map((n) => link(n.href, n.icon, g[n.key], m.group === "soon" ? g.preview : undefined)) })),
  ];
  const tabs: ChromeLink[] = PLATFORM_TABS.map((n) => ({ href: n.href, icon: n.icon, label: t.tabs[n.key as keyof typeof t.tabs] }));
  const menu: ChromeLink[] = [
    { href: "/platform/search", label: t.menu.findWork },
    { href: "/platform/directory", label: t.menu.hireTrades },
    { href: "/platform/winners", label: t.menu.winners },
    { href: "/platform/buyers", label: g.buyers },
    { href: "/platform/projects", label: g.projects },
    { href: "/platform/jobs", label: t.menu.jobs },
    { href: "/platform/forum", label: t.menu.forum },
    { href: "/platform/for-trades", label: t.menu.forTrades },
    { href: "/platform/for-property-managers", label: t.menu.forPms },
    { href: "/platform/for-real-estate", label: t.menu.forRealEstate },
    { href: "/platform/trade-pro", label: t.menu.pricing },
    { href: "/platform/saved", label: t.menu.saved },
    { href: "/platform/account", label: t.menu.account },
  ];
  return (
    <div className="pf">
      <div className="pf-top">
        <PlatformHeader t={t.shell} lang={lang} menu={menu} signedIn={!!session} accountLabel={t.menu.account} />
      </div>
      <Ticker items={ticker} lang={lang} closesOn={t.shell.closesOn} />
      {bare ? (
        <main>{children}</main>
      ) : (
        <div className="pf-frame">
          <PlatformSideNav label={t.shell.platformNav} note={t.shell.freeNote} groups={side} lang={lang} lockedLabel={g.locked} join={session ? null : { title: g.joinTitle, body: g.joinBody, cta: g.joinCta, href: SIGN_UP }} />
          <main className="pf-main">{children}</main>
        </div>
      )}
      <PlatformTabBar label={t.shell.mainNav} items={tabs} lang={lang} />
    </div>
  );
}
