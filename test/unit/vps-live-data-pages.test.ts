import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

/**
 * Regression for /ontario saying "0 open" on production (Dec 2, 2026) while
 * the board listed hundreds of open Ontario tenders.
 *
 * On the VPS, a page that sets `revalidate` is stuck with its build-time copy:
 * the GitHub build has no database, so that copy is empty, and the server
 * cannot save a re-render (the release folder is mounted read-only and
 * `cacheMaxMemorySize` is 0, see next.config.ts and deploy/vps). Every
 * response came back `x-nextjs-cache: STALE` with the empty build copy.
 *
 * Pages whose numbers come from the live board render per request instead,
 * as the Toronto contract and trade × place pages already do (Nov 27).
 */
const APP = resolve(__dirname, "../../src/app/[lang]");

const LIVE_DATA_PAGES = [
  "(marketing)/ontario/page.tsx",
  "(marketing)/alberta/page.tsx",
  "(marketing)/toronto-contracts/page.tsx",
  "(marketing)/toronto-contracts/[slug]/page.tsx",
  "(marketing)/trades/[category]/[city]/page.tsx",
];

describe("live-data pages render per request on the VPS", () => {
  it.each(LIVE_DATA_PAGES)("%s is force-dynamic and sets no revalidate", (page) => {
    const src = readFileSync(join(APP, page), "utf8");
    expect(src).toMatch(/^export const dynamic = "force-dynamic";$/m);
    expect(src).not.toMatch(/^export const revalidate\b/m);
    expect(src).not.toMatch(/^export (async )?function generateStaticParams\b/m);
  });
});
