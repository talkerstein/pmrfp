import "@/components/platform/platform.css";
import "@/components/platform/platform-core.css";
import "./dashboard-v3.css";
import { InstallApp, type InstallAudience } from "@/components/pwa/install-app";
import { signOutAction } from "@/lib/auth/actions";
import { ForgetMeOnLeave } from "@/lib/auth/me-client";
import { AccountCountrySync } from "@/components/geo/account-country-sync";
import { PlatformHeader, PlatformSideNav, PlatformTabBar, PfIcon, type ChromeGroup, type ChromeLink } from "@/components/platform/platform-chrome";
import { DASH_ICONS } from "@/lib/platform/nav";
import { pickTabs, tabLabel } from "@/lib/pwa/tabs";
import { getDictionary, type Messages } from "@/i18n/dictionaries";
import { getLang } from "@/i18n/server";

type NavItem = { href: string; label: string; badge?: number };
type Shell = Messages["dash"]["shell"];

/** TRADE_NAV / PM_NAV hrefs (src/lib/site.ts) -> translated label. Admin stays English. */
const NAV_KEY: Record<string, keyof Shell["nav"]> = {
  "/dashboard": "home",
  "/dashboard/company": "company",
  "/dashboard/rfps": "rfps",
  "/dashboard/saved-rfps": "savedRfps",
  "/dashboard/following": "following",
  "/dashboard/interests": "interests",
  "/dashboard/projects": "projects",
  "/jobs/manage": "hiring",
  "/dashboard/billing": "billing",
  "/dashboard/settings": "settings",
  "/pm-dashboard": "home",
  "/pm-dashboard/rfps": "pmRfps",
  "/pm-dashboard/bid-comparisons": "pmBids",
  "/pm-dashboard/rfps/new": "pmPost",
  "/rfp-writer": "pmWriter",
  "/pm-dashboard/saved-vendors": "pmTrusted",
  "/pm-dashboard/roster": "pmRoster",
  "/pm-dashboard/vendor-insurance": "pmCerts",
  "/pm-dashboard/contracts": "pmContracts",
  "/pm-dashboard/properties": "pmProperties",
};

/** Phone tab-bar short names (src/lib/pwa/tabs.ts TAB_LABELS), by href. */
const TAB_KEY: Record<string, keyof Shell["tabs"]> = {
  "/dashboard": "home",
  "/dashboard/rfps": "feed",
  "/dashboard/saved-rfps": "saved",
  "/dashboard/interests": "interests",
  "/pm-dashboard": "home",
  "/pm-dashboard/rfps": "pmRfps",
  "/pm-dashboard/rfps/new": "pmPost",
  "/pm-dashboard/saved-vendors": "pmTrades",
};

const AREA_KEY: Record<string, keyof Shell["area"]> = {
  "Trade Dashboard": "trade",
  "Property Manager": "pm",
};

/** Who's looking at this shell, judged by its nav (for the install card's pitch). */
function audienceFor(nav: readonly NavItem[]): InstallAudience {
  if (nav.some((item) => item.href === "/dashboard")) return "trade";
  if (nav.some((item) => item.href === "/pm-dashboard")) return "pm";
  return "other";
}

/**
 * Every signed-in dashboard (trade, property manager, public buyer, admin) in
 * the platform look: the site's own navy top bar, the side menu with the
 * dashboard's pages and the public market under them, and on phones the
 * bottom tab bar plus the full menu behind the top bar's menu button. One
 * product from the home page to Billing, not a separate app.
 */
export function DashboardShell({
  nav,
  area,
  accountCountry = null,
  localized = false,
  children,
}: {
  nav: readonly NavItem[];
  area: string;
  /** The nav and area labels are already in the page language (the public-buyer dashboard): follow it instead of staying English. */
  localized?: boolean;
  /** The company's location as the account cookie value ("CA-ON"), so public pages follow it. */
  accountCountry?: string | null;
  children: React.ReactNode;
}) {
  const audience = audienceFor(nav);
  const admin = audience === "other" && !localized;
  // The admin area stays English; trade and PM dashboards follow the page language.
  const lang = admin ? "en" : getLang();
  const dict = getDictionary(lang);
  const t = dict.dash.shell;
  const p = dict.platform;
  const g = dict.platformGate.nav;
  // English keeps the labels from src/lib/site.ts as they are.
  const items = lang === "en" ? nav : nav.map((item) => ({ ...item, label: NAV_KEY[item.href] ? t.nav[NAV_KEY[item.href]] : item.label }));
  const areaLabel = lang !== "en" && AREA_KEY[area] ? t.area[AREA_KEY[area]] : area;

  const mine: ChromeLink[] = items.map((n) => ({
    href: n.href,
    label: n.label,
    icon: DASH_ICONS[n.href],
    tag: n.badge ? String(n.badge) : undefined,
  }));
  // The public market sits under the dashboard pages, so the whole site is one menu.
  const market: ChromeLink[] = admin
    ? []
    : [
        { href: "/rfps", label: p.nav.findWork, icon: "search" },
        { href: "/directory", label: p.nav.directory, icon: "users" },
        { href: "/contract-winners", label: p.nav.winners, icon: "cup" },
        { href: "/forum", label: p.nav.forum, icon: "chat" },
      ];
  const groups: ChromeGroup[] = [{ title: areaLabel, items: mine }, ...(market.length ? [{ title: g.groups.market, items: market }] : [])];
  const tabs: ChromeLink[] = pickTabs(items).map((n) => ({
    href: n.href,
    icon: DASH_ICONS[n.href] ?? "grid",
    label: lang === "en" ? tabLabel(n) : TAB_KEY[n.href] ? t.tabs[TAB_KEY[n.href]] : tabLabel(n),
  }));
  // Phones: the top bar's menu button opens every dashboard page, then the market.
  const menu: ChromeLink[] = [...mine, ...market];

  const signOut = (
    <form action={signOutAction} className="dash-out">
      <ForgetMeOnLeave />
      <button type="submit">
        <PfIcon name="out" />
        <span>{t.signOut}</span>
      </button>
    </form>
  );

  return (
    <div className="pf dash">
      <AccountCountrySync value={accountCountry} />
      <div className="pf-top">
        <PlatformHeader t={p.shell} lang={lang} menu={menu} signedIn accountLabel={p.menu.account} />
      </div>
      <div className="pf-frame">
        <PlatformSideNav
          label={areaLabel}
          note=""
          groups={groups}
          lang={lang}
          lockedLabel={g.locked}
          join={null}
          foot={
            <>
              <InstallApp variant="sidebar" audience={audience} className="dash-install" />
              {signOut}
            </>
          }
        />
        <main id="main" className="pf-main dash-main">
          <div className="dash-phone-only">
            <InstallApp variant="banner" audience={audience} className="mb-5" />
          </div>
          {children}
          <div className="dash-phone-only dash-phone-out">{signOut}</div>
        </main>
      </div>
      <PlatformTabBar label={t.tabsAria.replace("{area}", areaLabel)} items={tabs} lang={lang} />
    </div>
  );
}
