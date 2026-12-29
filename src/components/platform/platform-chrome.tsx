"use client";

/**
 * Platform redesign chrome: navy top bar (search, CA/US, language, account),
 * the role-based side menu, and on phones the bottom tab bar plus a full
 * menu. Strings arrive as props from the server shell, so no client
 * namespace is needed.
 */
import { useEffect, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { LogoMark } from "@/components/logo";
import { useLanguageLinks } from "@/components/language-switcher";
import { setMarket, useVisitorMarket } from "@/components/geo/use-visitor-market";
import { localizePath, type Locale } from "@/i18n/config";
import { useLocalePath, useT } from "@/i18n/provider";
import { NAV_ICON_PATH, PLATFORM_HOME, SECTION_ROOTS, type NavIcon } from "@/lib/platform/nav";
import { inPlatformShell, isFocusPage } from "@/lib/platform/real-pages";
import { fetchMe } from "@/lib/auth/me-client";

/** Where the Trade Pro link goes: the one page with every price. */
const PRO_PAGE = "/pricing";

export interface ChromeLink {
  href: string;
  label: string;
  icon?: NavIcon;
  /** Members only: shown with a lock to a signed-out visitor. */
  locked?: boolean;
  /** Where a locked link goes once the viewer turns out to be signed in. */
  memberHref?: string;
  /** A small label after the name, e.g. "Preview". */
  tag?: string;
}

export interface ChromeGroup {
  title?: string;
  items: ChromeLink[];
}

export interface ChromeText {
  home: string;
  searchLabel: string;
  searchPlaceholder: string;
  search: string;
  market: string;
  signIn: string;
  join: string;
  postJob: string;
  platformNav: string;
  mainNav: string;
  menu: string;
  openMenu: string;
  closeMenu: string;
  freeNote: string;
}

/**
 * Whether the viewer is signed in. Pages rendered per visit already know
 * (`known`); cached pages ask /api/me once per page load (`probe`), so a
 * member never sees the signed-out menu for longer than that request.
 */
function useSignedIn(known: boolean, probe: boolean): boolean {
  const [member, setMember] = useState(false);
  useEffect(() => {
    if (known || !probe) return;
    let live = true;
    void fetchMe().then((v) => { if (live && v.signedIn) setMember(true); });
    return () => { live = false; };
  }, [known, probe]);
  return known || member;
}

export function PfIcon({ name, size = 20 }: { name: NavIcon; size?: number }) {
  return (
    <svg aria-hidden width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d={NAV_ICON_PATH[name]} />
    </svg>
  );
}

function useCurrent() {
  const path = useLocalePath();
  return (href: string) => {
    const bare = href.split("?")[0];
    return path === bare || (!SECTION_ROOTS.has(bare) && path.startsWith(`${bare}/`)) ? ("page" as const) : undefined;
  };
}

function LangLinks() {
  const t = useT("common");
  const { links, onPick } = useLanguageLinks();
  if (links.length < 2) return null;
  return (
    <div role="group" aria-label={t.lang.label} className="pf-seg">
      {links.map((l) => (
        <a key={l.lang} href={l.href} lang={l.tag} hrefLang={l.lang} aria-current={l.current ? "true" : undefined} aria-label={l.name} title={l.title} onClick={(e) => onPick(e, l)} onAuxClick={(e) => onPick(e, l)}>
          {l.code}
        </a>
      ))}
    </div>
  );
}

function MarketSwitch({ label }: { label: string }) {
  const router = useRouter();
  const market = useVisitorMarket();
  const go = (m: "CA" | "US") => {
    if (m === (market ?? "CA")) return;
    setMarket(m);
    router.refresh();
  };
  return (
    <div role="group" aria-label={label} className="pf-seg">
      {(["CA", "US"] as const).map((m) => (
        <button key={m} type="button" aria-pressed={(market ?? "CA") === m} onClick={() => go(m)}>{m}</button>
      ))}
    </div>
  );
}

/** The Trade Pro link in the top bar goes away for a member who already has it (cached pages ask /api/me). */
function useProLink(show: boolean, probe: boolean): boolean {
  const [pro, setPro] = useState(false);
  useEffect(() => {
    if (!show || !probe) return;
    let live = true;
    void fetchMe().then((v) => { if (live && v.pro) setPro(true); });
    return () => { live = false; };
  }, [show, probe]);
  return show && !pro;
}

export function PlatformHeader({ t, lang, menu, signedIn: known, accountLabel, probe = false, tradePro = false }: { t: ChromeText; lang: Locale; menu: ChromeLink[]; signedIn: boolean; accountLabel: string; probe?: boolean; /** Offer Trade Pro in the bar and the phone menu. */ tradePro?: boolean }) {
  const signedIn = useSignedIn(known, probe);
  const showPro = useProLink(tradePro, probe);
  // The phone menu is open only on the page it was opened on, so it closes on navigation.
  const path = useLocalePath();
  const [openAt, setOpenAt] = useState<string | null>(null);
  const open = openAt === path;
  const L = (p: string) => localizePath(p, lang);
  return (
    <>
      <header className="pf-bar">
        <a href={L(PLATFORM_HOME)} aria-label={t.home} className="pf-logo">
          <LogoMark />
          <span>pmrfp.com</span>
        </a>
        <form action={L("/rfps")} role="search" className="pf-search">
          <label htmlFor="pf-q" className="pf-sr">{t.searchLabel}</label>
          <input id="pf-q" name="q" type="search" placeholder={t.searchPlaceholder} />
          <button type="submit" className="pf-btn">{t.search}</button>
        </form>
        <span className="pf-grow" />
        {showPro && <a href={L(PRO_PAGE)} className="pf-link pro">Trade Pro</a>}
        <MarketSwitch label={t.market} />
        <LangLinks />
        <div className="pf-bar-tools">
          {signedIn ? <a href={L("/platform/account")} className="pf-link">{accountLabel}</a> : <a href={L("/platform/sign-in")} className="pf-link">{t.signIn}</a>}
          {!signedIn && <a href={L("/sign-up")} className="pf-btn mint sm">{t.join}</a>}
          <a href={L("/rfps")} aria-label={t.search} className="pf-icon-btn"><PfIcon name="search" size={22} /></a>
          <button type="button" className="pf-icon-btn" aria-label={open ? t.closeMenu : t.openMenu} aria-expanded={open} aria-controls="pf-menu" onClick={() => setOpenAt(open ? null : path)}>
            <svg aria-hidden width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d={open ? "M6 6l12 12M18 6L6 18" : "M4 7h16M4 12h16M4 17h16"} /></svg>
          </button>
        </div>
      </header>
      <div id="pf-menu" role="dialog" aria-label={t.menu} className={`pf-menu${open ? " open" : ""}`}>
        <a href={L(signedIn ? "/platform/account" : "/platform/sign-in")} className="l me">{signedIn ? accountLabel : t.signIn}</a>
        {menu.map((m) => (
          <a key={m.label} href={L(m.href)} className="l">{showPro && m.href === PRO_PAGE ? "Trade Pro" : m.label}</a>
        ))}
        <div className="pf-menu-ctas">
          <a href={L("/platform/post-job")} className="pf-btn mint">{t.postJob}</a>
          {!signedIn && <a href={L("/sign-up")} className="pf-btn out-navy">{t.join}</a>}
        </div>
        <div className="pf-menu-foot">
          <MarketSwitch label={t.market} />
          <LangLinks />
        </div>
      </div>
    </>
  );
}

const LOCK = "M6 11h12v9H6v-9zM8.5 11V8a3.5 3.5 0 0 1 7 0v3";

/**
 * The shell around cached pages (the group layout). It steps aside on the
 * sections that bring their own full shell, and drops the side menu on
 * sign-up pages.
 */
export function CachedFrame({ top, side, tabs, children }: { top: ReactNode; side: ReactNode; tabs: ReactNode; children: ReactNode }) {
  const path = usePathname() ?? "/";
  if (inPlatformShell(path)) return <>{children}</>;
  const focus = isFocusPage(path);
  return (
    <div className="pf">
      <div className="pf-top">{top}</div>
      {focus ? <main id="main">{children}</main> : (
        <div className="pf-frame">
          {side}
          <main id="main" className="pf-main">{children}</main>
        </div>
      )}
      {tabs}
    </div>
  );
}

export function PlatformSideNav({ label, note, groups: given, lang, lockedLabel, join: joinCard, probe = false, signedIn = false, foot }: { label: string; note: string; groups: ChromeGroup[]; lang: Locale; lockedLabel: string; join: { title: string; body: string; cta: string; href: string } | null; probe?: boolean; signedIn?: boolean; foot?: ReactNode }) {
  const cur = useCurrent();
  // On a cached page the menu arrives in its signed-out form; a member gets the real links back.
  const member = useSignedIn(signedIn, probe);
  const groups = member ? given.map((g) => ({ ...g, items: g.items.map((n) => (n.locked && n.memberHref ? { ...n, href: n.memberHref, locked: false } : n)) })) : given;
  const join = member ? null : joinCard;
  return (
    <nav aria-label={label} className="pf-side">
      {groups.map((g, i) => (
        <div key={g.title ?? i} className="pf-side-group">
          {g.title && <div className="pf-side-title">{g.title}</div>}
          {g.items.map((n) => (
            <a key={n.label} href={localizePath(n.href, lang)} aria-current={n.locked ? undefined : cur(n.href)} className={n.locked ? "locked" : undefined}>
              {n.icon && <PfIcon name={n.icon} />}
              <span className="pf-grow">{n.label}{n.locked && <span className="pf-sr"> ({lockedLabel})</span>}</span>
              {n.locked && <svg aria-hidden width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d={LOCK} /></svg>}
              {n.tag && <span className="pf-tag">{n.tag}</span>}
            </a>
          ))}
        </div>
      ))}
      {join ? (
        <div className="pf-side-join">
          <strong>{join.title}</strong>
          <span>{join.body}</span>
          <a href={localizePath(join.href, lang)} className="pf-btn mint sm">{join.cta}</a>
        </div>
      ) : note && !member ? (
        // "Free to browse. No card required." is for visitors, not for a member who already pays (Dec 8).
        <div className="pf-side-note">{note}</div>
      ) : null}
      {foot}
    </nav>
  );
}

export function PlatformTabBar({ label, items, lang }: { label: string; items: ChromeLink[]; lang: Locale }) {
  const cur = useCurrent();
  return (
    <nav aria-label={label} className="pf-tabs">
      {items.map((n) => (
        <a key={n.label} href={localizePath(n.href, lang)} aria-current={cur(n.href)}>
          {n.icon && <PfIcon name={n.icon} />}
          {n.label}
        </a>
      ))}
    </nav>
  );
}
