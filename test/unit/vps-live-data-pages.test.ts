import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, readdirSync } from "node:fs";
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

/** Routes under /[lang]; the page may sit in any route group ((marketing), (v3) …). */
const LIVE_DATA_ROUTES = [
  "ontario",
  "alberta",
  "toronto-contracts",
  "toronto-contracts/[slug]",
  // Weekly permit imports (Dec 7, 2026).
  "building-permits",
  "building-permits/[city]",
  "trades/[category]/[city]",
  // The hubs above them, and the admin report on which ones are in search.
  "trades",
  "regions",
  "trades/[category]",
  "regions/[slug]",
  "admin/search-pages",
  // Showed "0 awarded contracts" on production Dec 4, 2026 (empty build copy).
  "reports/public-building-contracts",
  // Empty build copies on production Dec 6, 2026: the monthly index said no
  // month had a report while /2026-11 had 188 winners; /vs/merx and
  // /vs/biddingo lost their "open on PMRFP right now" tenders; /for/builders
  // and the other buyer pages lost their member showcase.
  "reports/contract-winners",
  "vs/[competitor]",
  "for/[vertical]",
  // Buyers, awards and town posts all come from the live database.
  "buyers",
  // Unlisted group page: live tender count, and its trial lines follow trialsOpen().
  "welcome/ejt",
];

/** The route's one page file, in whichever route group holds it. */
function pageFile(route: string): string {
  const groups = readdirSync(APP, { withFileTypes: true })
    .filter((d) => d.isDirectory() && /^\(.+\)$/.test(d.name))
    .map((d) => join(APP, d.name));
  const hits = [APP, ...groups].map((dir) => join(dir, route, "page.tsx")).filter((f) => existsSync(f));
  expect(hits, `exactly one page file for /${route}`).toHaveLength(1);
  return hits[0];
}

describe("live-data pages render per request on the VPS", () => {
  it.each(LIVE_DATA_ROUTES)("/%s is force-dynamic and sets no revalidate", (route) => {
    const src = readFileSync(pageFile(route), "utf8");
    expect(src).toMatch(/^export const dynamic = "force-dynamic";$/m);
    expect(src).not.toMatch(/^export const revalidate\b/m);
    expect(src).not.toMatch(/^export (async )?function generateStaticParams\b/m);
  });
});
