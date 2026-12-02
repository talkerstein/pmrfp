import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { REAL_PAGES, inPlatformShell } from "@/lib/platform/real-pages";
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

  it("sends the menu and the phone tabs to the real addresses", () => {
    const hrefs = [...Object.values(PLATFORM_NAV).flat(), ...PLATFORM_TABS].map((n) => n.href);
    expect(hrefs).toContain("/rfps");
    expect(hrefs).toContain("/directory");
    expect(hrefs).not.toContain("/platform/search");
    expect(hrefs).not.toContain("/platform/directory");
    expect(readFileSync(join(process.cwd(), "src", "components", "platform", "opportunity-card.tsx"), "utf8")).toContain("`/rfps/${item.slug}`");
  });
});
