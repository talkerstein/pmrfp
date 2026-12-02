import { splitLocale } from "@/i18n/config";

/**
 * Live, indexed pages that now sit inside the platform shell (new top bar,
 * side menu and phone tab bar) while keeping their own content, address and
 * search-engine tags. Each one has a layout.tsx that renders PlatformShell;
 * the old frame steps aside for these paths so the chrome is not doubled.
 */
export const REAL_PAGES = ["/rfps", "/directory"] as const;

/** Sign-up and its follow-on pages: one job each, so no side menu. */
export const FOCUS_PAGES = ["/sign-up", "/check-email", "/welcome"] as const;

const under = (list: readonly string[], pathname: string) => {
  const { path } = splitLocale(pathname);
  return list.some((p) => path === p || path.startsWith(`${p}/`));
};

export function isFocusPage(pathname: string): boolean {
  return under(FOCUS_PAGES, pathname);
}

export function inPlatformShell(pathname: string): boolean {
  const { path } = splitLocale(pathname);
  return REAL_PAGES.some((p) => path === p || path.startsWith(`${p}/`));
}
