/**
 * OPT-IN live probe of the public feeds (read-only). Skipped in `npm test`.
 *
 *   PMRFP_LIVE_FEED_PROBE=1 npx vitest run test/live/feed-probe.test.ts
 *
 * Runs each listed cron route in dry mode (?dry=1) against the real public
 * endpoints, once, with each collector's own politeness rules (crawl delays,
 * request budgets). Nothing is written anywhere: the D1 calls go to an empty
 * in-memory copy of the production schema, and dry runs skip every write.
 * It prints one line per route with what each feed returned (vitest hides
 * console output of passing tests, so set PMRFP_LIVE_FEED_PROBE_OUT=<file>
 * to also append the lines to a file).
 *
 * Left out on purpose (large or slow downloads, or switched off):
 *   us-tenders (SAM.gov CSV, ~240 MB), sc-tenders (SCBO, 10 s crawl delay per
 *   page), unc-system-tenders and periscope-tenders (detail pages), the
 *   award-history jobs (USAspending zips, the ~640 MB federal contracts CSV),
 *   major-projects core/local/corridor (many paged permit queries), and
 *   every CanadaBuys feed (robots.txt disallows bots; off by default).
 */
import { appendFileSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const LIVE = process.env.PMRFP_LIVE_FEED_PROBE === "1";
const TRANSPORT = "https://pmrfp-vps-d1-transport.pmrfp.workers.dev/";
const log = (line: string) => {
  console.log(line);
  if (process.env.PMRFP_LIVE_FEED_PROBE_OUT) appendFileSync(process.env.PMRFP_LIVE_FEED_PROBE_OUT, `${line}\n`);
};

vi.mock("next/cache", async (importOriginal) => ({ ...await importOriginal<typeof import("next/cache")>(), revalidateTag: vi.fn() }));

describe.skipIf(!LIVE)("live public feeds, dry run (read-only)", () => {
  const sqlite = new DatabaseSync(":memory:");
  const realFetch = globalThis.fetch;
  const hosts = new Map<string, number>();

  beforeAll(() => {
    sqlite.exec(readFileSync("d1/production-staging-copy-2026-11-05.sql", "utf8"));
    sqlite.exec(readFileSync("deploy/vps/customer-app-authority.sql", "utf8"));
    sqlite.exec(`INSERT INTO _customer_app_authority VALUES(1,'native-v1');
      INSERT INTO regions(id,name,slug) VALUES('can','Canada','canada'),('usa','United States','united-states');`);
    for (const [name, value] of Object.entries({
      PMRFP_VPS_CUSTOMER_ENGINE: "d1", PMRFP_VPS_LIVE_AUTH: "enabled", PMRFP_VPS_D1_TRANSPORT_KEY: "a".repeat(64),
      FORUM_AUTO_THREADS: "0", CRON_SECRET: "", CANADABUYS_DIRECT_FETCH: "", SASKTENDERS_ENABLED: "",
    })) vi.stubEnv(name, value);
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input instanceof Request ? input.url : input);
      if (!url.startsWith(TRANSPORT)) {
        const host = new URL(url).host;
        hosts.set(host, (hosts.get(host) ?? 0) + 1);
        return realFetch(input, init);
      }
      const body = JSON.parse(String(init?.body));
      const queries = (body.batch ?? [body]) as { sql: string; params: (string | number | null)[] }[];
      // Dry runs must never write: any write statement fails the probe.
      if (queries.some(q => !/^\s*(SELECT|WITH)\b/i.test(q.sql))) throw new Error(`probe saw a write: ${queries[0].sql.slice(0, 80)}`);
      const result = queries.map(({ sql, params }) => ({ success: true, results: sqlite.prepare(sql).all(...params), meta: { changes: 0 } }));
      return Response.json({ success: true, result });
    });
  });
  afterAll(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    sqlite.close();
    log("[probe] requests per host: " + JSON.stringify(Object.fromEntries(hosts)));
  });

  const get = (path: string) => new Request(`https://pmrfp.com${path}`);
  const report = async (label: string, response: Response) => {
    const body = await response.json();
    log(`[probe] ${label} HTTP ${response.status} ${JSON.stringify(body, (key, value) =>
      key === "sample" || key === "archiveSample" ? undefined : value)}`);
    return body;
  };

  it("Canadian public tenders and awards (Toronto, SEAO, Nova Scotia, Yukon)", async () => {
    const { GET } = await import("@/app/api/cron/public-tenders/route");
    const body = await report("public-tenders", await GET(get("/api/cron/public-tenders?dry=1")));
    expect(body.dry).toBe(true);
  }, 600_000);

  it("Canadian buyer websites (Ontario Northland, Saanich, FVRD, Portage la Prairie, Guelph/Eramosa)", async () => {
    const { GET } = await import("@/app/api/cron/canada-local-tenders/route");
    const body = await report("canada-local-tenders", await GET(get("/api/cron/canada-local-tenders?dry=1")));
    expect(body.dry).toBe(true);
  }, 300_000);

  it("Yukon closed tenders", async () => {
    const { GET } = await import("@/app/api/cron/closed-tenders/route");
    const body = await report("closed-tenders", await GET(get("/api/cron/closed-tenders?dry=1")));
    expect(body.dry).toBe(true);
  }, 300_000);

  it("US state tenders (Florida VBS, LA County, Delaware, Washington WEBS and OMWBE)", async () => {
    const { GET } = await import("@/app/api/cron/us-state-tenders/route");
    const body = await report("us-state-tenders", await GET(get("/api/cron/us-state-tenders?dry=1")));
    expect(body.dry).toBe(true);
  }, 300_000);

  it("US local tenders (NC eVP, Los Angeles)", async () => {
    const { GET } = await import("@/app/api/cron/us-local-tenders/route");
    const body = await report("us-local-tenders", await GET(get("/api/cron/us-local-tenders?dry=1")));
    expect(body.dry).toBe(true);
  }, 300_000);

  it("Canadian permits (open-data weekly: 5 ArcGIS cities)", async () => {
    const { GET } = await import("@/app/api/cron/open-data/[group]/route");
    const body = await report("open-data/weekly", await GET(get("/api/cron/open-data/weekly?dry=1"), { params: Promise.resolve({ group: "weekly" }) }));
    expect(body.dry).toBe(true);
  }, 300_000);

  it("Canadian contractor lists and Toronto pipeline (open-data monthly)", async () => {
    const { GET } = await import("@/app/api/cron/open-data/[group]/route");
    const body = await report("open-data/monthly", await GET(get("/api/cron/open-data/monthly?dry=1"), { params: Promise.resolve({ group: "monthly" }) }));
    expect(body.dry).toBe(true);
  }, 300_000);

  it("Canadian major projects (funding: Quebec PQI, Edmonton capital, Manitoba capital)", async () => {
    const { GET } = await import("@/app/api/cron/major-projects/[group]/route");
    const response = await GET(get("/api/cron/major-projects/funding?dry=1"), { params: Promise.resolve({ group: "funding" }) });
    await report("major-projects/funding", response);
  }, 300_000);
});
