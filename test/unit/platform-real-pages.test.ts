import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { REAL_PAGES, inPlatformShell, isFocusPage } from "@/lib/platform/real-pages";
import { PLATFORM_NAV, PLATFORM_TABS } from "@/lib/platform/nav";

const APP = join(process.cwd(), "src", "app", "[lang]", "(v3)");

describe("platform shell on the live, indexed pages", () => {
  it("covers the board, tender pages, directory and company pages in every language, and nothing else", () => {
    for (const p of ["/rfps", "/rfps/some-tender", "/fr/rfps", "/es/directory/acme", "/directory"]) expect(inPlatformShell(p), p).toBe(true);
    for (const p of ["/", "/pricing", "/rfps-archive", "/fr/forum", "/directory-of-things"]) expect(inPlatformShell(p), p).toBe(false);
  });

  it("gives each one a layout with the shell, so the chrome is never missing or doubled", () => {
    for (const p of REAL_PAGES) {
      const file = join(APP, p.slice(1), "layout.tsx");
      expect(existsSync(file), p).toBe(true);
      expect(readFileSync(file, "utf8")).toContain("<PlatformShell");
    }
    const frame = readFileSync(join(process.cwd(), "src", "components", "home-v3", "chrome.tsx"), "utf8");
    expect(frame).toContain("if (inPlatformShell(path))");
  });

  it("wraps every other public template page in the cached shell, which reads nothing about the visitor", () => {
    const layout = readFileSync(join(APP, "layout.tsx"), "utf8");
    expect(layout).toContain("<CachedPlatformShell lang={lang}>");
    expect(layout).toContain("<V3Footer");
    for (const banned of ["getSession", "cookies(", "headers(", "getVisitorMarket"]) expect(layout).not.toContain(banned);
    const shell = readFileSync(join(process.cwd(), "src", "components", "platform", "platform-shell-cached.tsx"), "utf8");
    for (const banned of ["@/lib/access", "next/headers", "visitor-geo.server", "@/lib/data/rfps"]) expect(shell).not.toContain(banned);
    for (const p of ["/sign-up", "/fr/sign-up", "/check-email", "/welcome/ejt"]) expect(isFocusPage(p), p).toBe(true);
    for (const p of ["/pricing", "/sign-up-later", "/rfps"]) expect(isFocusPage(p), p).toBe(false);
  });

  it("gives a member their own menu back on cached pages: locked links keep their real address and the page asks once who is looking", () => {
    const cached = readFileSync(join(process.cwd(), "src", "components", "platform", "platform-shell-cached.tsx"), "utf8");
    expect(cached).toContain("locked: true, memberHref: href");
    expect(cached.match(/ probe \/>/g)).toHaveLength(2);
    const chrome = readFileSync(join(process.cwd(), "src", "components", "platform", "platform-chrome.tsx"), "utf8");
    expect(chrome).toContain('fetch("/api/me"');
    expect(chrome).toContain("href: n.memberHref, locked: false");
    const me = readFileSync(join(process.cwd(), "src", "app", "api", "me", "route.ts"), "utf8");
    expect(me).toContain("signedIn: !!(await getSession())");
    expect(me).toContain("private, no-store");
    // One boolean only: nothing about the account leaves the server.
    expect(me).not.toMatch(/email|userId|profile|organization/);
  });

  it("sends the menu and the phone tabs to the real addresses", () => {
    const hrefs = [...Object.values(PLATFORM_NAV).flat(), ...PLATFORM_TABS].map((n) => n.href);
    expect(hrefs).toContain("/rfps");
    expect(hrefs).toContain("/directory");
    expect(hrefs).not.toContain("/platform/search");
    expect(hrefs).not.toContain("/platform/directory");
    expect(readFileSync(join(process.cwd(), "src", "components", "platform", "opportunity-card.tsx"), "utf8")).toContain("`/rfps/${item.slug}`");
  });
});
