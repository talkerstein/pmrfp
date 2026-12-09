import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { PLATFORM_MORE, PLATFORM_NAV, PLATFORM_TABS } from "@/lib/platform/nav";

/**
 * The site menu links to pages Google can index. These /platform/* pages are
 * noindex, nofollow previews with a public twin on the same shell, so the
 * menu links to the twin instead.
 */
const TWIN: Record<string, string> = {
  "/platform/winners": "/contract-winners",
  "/platform/buyers": "/buyers",
  "/platform/projects": "/major-projects",
  "/platform/jobs": "/jobs",
  "/platform/forum": "/forum",
  "/platform/for-trades": "/for-trades",
  "/platform/for-property-managers": "/for-property-managers",
  "/platform/trade-pro": "/pricing",
  "/platform/advertise": "/advertise",
};

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");

describe("menu links go to indexable pages", () => {
  it("side menu, phone tabs and the More groups use the public twin", () => {
    const hrefs = [
      ...Object.values(PLATFORM_NAV).flat().map((n) => n.href),
      ...PLATFORM_TABS.map((n) => n.href),
      ...PLATFORM_MORE.flatMap((g) => g.items.map((n) => n.href)),
    ];
    for (const h of hrefs) expect(Object.keys(TWIN), h).not.toContain(h);
    expect(hrefs).toEqual(expect.arrayContaining(["/contract-winners", "/jobs", "/forum", "/buyers", "/major-projects", "/advertise"]));
  });

  it("the top-bar menu, the dashboard menu and the home's Pro link use the public twin", () => {
    for (const file of ["src/components/platform/platform-shell-cached.tsx", "src/components/dashboard/dashboard-shell.tsx", "src/components/platform/visitor-home.tsx"]) {
      const src = read(file);
      for (const preview of Object.keys(TWIN)) expect(src, `${file} ${preview}`).not.toContain(`"${preview}"`);
    }
  });
});
