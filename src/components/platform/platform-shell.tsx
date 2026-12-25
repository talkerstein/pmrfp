import "./platform.css";
import "./platform-core.css";
import type { ReactNode } from "react";
import { getSession } from "@/lib/access/access";
import { listRfps } from "@/lib/data/rfps";
import { isOpenListing } from "@/lib/data/site-counters";
import { roleKind } from "@/lib/platform/nav";
import { getVisitorMarket } from "@/lib/visitor-geo.server";
import type { RfpListItem } from "@/lib/data/types";
import type { Locale } from "@/i18n/config";
import { fmt, formatDate } from "@/i18n/format";
import { regionName, tradeName } from "@/i18n/terms";
import { PlatformHeader, PlatformSideNav, PlatformTabBar } from "./platform-chrome";
import { shellChrome } from "./platform-shell-cached";
import { homeV2Enabled } from "@/lib/home-v2/config";
import { canUpgrade, proViewer } from "@/lib/home-v2/pro";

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
export async function PlatformShell({ lang, bare = false, footer, children }: { lang: Locale; bare?: boolean; /** Below <main>, for a page whose layout does not add the site footer. */ footer?: ReactNode; children: ReactNode }) {
  const [session, ticker] = await Promise.all([getSession().catch(() => null), closingSoon(6)]);
  const { t, g, side, tabs, menu, join } = shellChrome(lang, roleKind(session?.profile?.primary_role ?? null), !!session);
  return (
    <div className="pf">
      <div className="pf-top">
        <PlatformHeader t={t.shell} lang={lang} menu={menu} signedIn={!!session} accountLabel={t.menu.account} tradePro={homeV2Enabled() && canUpgrade(proViewer(session))} />
      </div>
      <Ticker items={ticker} lang={lang} closesOn={t.shell.closesOn} />
      {bare ? (
        <main>{children}</main>
      ) : (
        <div className="pf-frame">
          <PlatformSideNav label={t.shell.platformNav} note={t.shell.freeNote} groups={side} lang={lang} lockedLabel={g.locked} join={join} signedIn={!!session} />
          <main className="pf-main">{children}</main>
        </div>
      )}
      {footer}
      <PlatformTabBar label={t.shell.mainNav} items={tabs} lang={lang} />
    </div>
  );
}
