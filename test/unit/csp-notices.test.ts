import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { cityFromPremises, cityFromTitle, cspCity, cspDate, cspOwner, cspWindowStart, foldCsp, toCspNotice, type RawCspNotice } from "@/lib/csp/notice";
import { collectOcn, cspImportEnabled, ocnListUrl, OCN_SOURCE, parseOcnList, type Fetcher } from "@/lib/csp/ocn";
import { DRY_PAGES_WHILE_OFF, runCspImport } from "@/lib/csp/run";
import { countCsp, readCspPage, writeCspNotices } from "@/lib/csp/store";
import { IMPORT_JOBS } from "@/lib/feeds/schedule";
import { sqliteD1 } from "./fixtures/sqlite-d1";

const LIST = readFileSync(new URL("./fixtures/ocn-form9-list.html", import.meta.url), "utf8");
const SQL = readFileSync(new URL("../../deploy/vps/csp-notices.sql", import.meta.url), "utf8");
const TODAY = "2026-12-09";
const ROBOTS_OK = "User-agent: *\nDisallow: /wp-admin/\nAllow: /wp-admin/admin-ajax.php\n";

/** A fake publisher: robots.txt, then the same list page for every page number unless told otherwise. */
function publisher(pages: Record<number, string> | string, robots: string | null = ROBOTS_OK, status = 200) {
  const calls: string[] = [];
  const fetcher: Fetcher = async (url) => {
    calls.push(url);
    if (url.endsWith("/robots.txt")) return { ok: robots !== null, status: robots === null ? 404 : 200, text: async () => robots ?? "" };
    const page = Number(new URL(url).searchParams.get("certificates_page") ?? 1);
    const html = typeof pages === "string" ? pages : (pages[page] ?? "<p>Total 0 certificates found.</p>");
    return { ok: status < 400, status, text: async () => html };
  };
  return { fetcher, calls };
}

describe("OCN list page", () => {
  it("reads every notice and the list total", () => {
    const page = parseOcnList(LIST);
    expect(page.total).toBe(211);
    expect(page.notices).toHaveLength(5);
    expect(page.notices[0]).toEqual({
      source: OCN_SOURCE,
      number: "90001",
      url: "https://ontarioconstructionnews.com/certificates/example-builders-90001-2-2-2-3",
      title: "Example Builders Ltd. - #90001 - 100 Sample Street - City Of Niagara Falls",
      premises: "100 Sample Street, Niagara Falls, ON",
      published: "26/12/08",
      owner: "Regional Municipality Of Niagara",
      contractor: "Example Builders Ltd.",
    });
    expect(page.notices[2].premises).toBe("YCC300-50&60 Example Blvd, Thornhill, ON");
  });

  it("asks only for Form 9 in the chosen window", () => {
    expect(ocnListUrl("last_seven_days", 1)).toBe("https://ontarioconstructionnews.com/forms?form_id=form-9&date_published=last_seven_days");
    expect(ocnListUrl("last_thirty_days", 3)).toContain("certificates_page=3");
  });
});

describe("the row rule", () => {
  const batch = foldCsp(parseOcnList(LIST).notices, TODAY);

  it("keeps public bodies, condo corporations and companies; drops a person as owner", () => {
    expect(batch.read).toBe(5);
    expect(batch.notices.map((n) => n.source_key)).toEqual(["90001", "90002", "90003", "90005"]);
    expect(batch.skipped).toEqual({ "owner-not-a-company": 1 });
  });

  it("tidies names, places and dates", () => {
    const [niagara, toronto, condo, bank] = batch.notices;
    expect(niagara).toMatchObject({ id: "csp-ocn:90001", city: "Niagara Falls", published_on: "2026-12-08", province: "Ontario", form: "form-9" });
    expect(toronto).toMatchObject({
      owner: "Toronto Catholic District School Board",
      contractor: "Northwind Electrical Systems Inc.",
      city: "Toronto",
      premises: "20 Test Hills Drive, Toronto, Ontario. M3L 1A1",
    });
    expect(condo).toMatchObject({ owner: "YCC300 c/o Placeholder Property Management Inc.", city: "Thornhill" });
    expect(condo.owner_key).not.toContain("placeholder");
    // A contractor who may be a person is never named; the notice stays.
    expect(bank).toMatchObject({ owner: "Bank of Sample", contractor: null, contractor_key: null, city: "Mississauga" });
  });

  it("decides owners conservatively", () => {
    expect(cspOwner("Jane Q. Public")).toBeNull();
    expect(cspOwner("Smith, John")).toBeNull();
    expect(cspOwner("John Smith c/o Example Property Management Inc.")).toBeNull();
    expect(cspOwner("Owner 416-555-0199 Region")).toBeNull();
    expect(cspOwner("TSCC 2345")).toBe("TSCC 2345");
    expect(cspOwner("MTCC No. 1234 c/o Pat Smith")).toBe("MTCC No. 1234");
    expect(cspOwner("Toronto Standard Condominium Corporation No. 2120")).toBe("Toronto Standard Condominium Corporation No. 2120");
    expect(cspOwner("THE CORPORATION OF THE CITY OF HAMILTON")).toBe("The Corporation of the City of Hamilton");
    expect(cspOwner("2345678 Ontario Inc.")).toBe("2345678 Ontario Inc.");
    // From the Dec 9 live dry run: a Crown corporation, wrongly dropped before.
    expect(cspOwner("Ontario Power Generation")).toBe("Ontario Power Generation");
  });

  it("reads cities from the premises first, then the title", () => {
    // From the Dec 9 live dry run: "Burlington" came out as "Burlingt".
    for (const city of ["Burlington", "Hamilton", "Kingston", "Brampton", "Milton"]) expect(cspCity(city)).toBe(city);
    expect(cspCity("MARKHAM ON")).toBe("Markham");
    expect(cspCity("Sioux Lookout, Ontario")).toBe("Sioux Lookout");
    expect(cityFromTitle("A Ltd. - #1 - 181 Bay Street 4th floor - Toronto, ON")).toBe("Toronto, ON");
    expect(cityFromTitle("A Ltd. - #1 - 50 Example Blvd, Thornhill, ON")).toBeNull();
    expect(cityFromPremises("100 Sample Street, Niagara Falls, ON")).toBe("Niagara Falls");
    expect(cityFromPremises("155 Example Street West, Floor 29, Toronto")).toBe("Toronto");
    // The premises line wins over the title; the title is the fallback.
    const raw: RawCspNotice = { source: OCN_SOURCE, number: "7", url: "https://ontarioconstructionnews.com/certificates/y", title: "A Ltd. - #7 - 1 Sample Drive - City Of Simcoe County", premises: "1 Sample Drive, Barrie, ON", published: "26/12/08", owner: "Example Holdings Inc.", contractor: null };
    expect(toCspNotice(raw, TODAY)).toMatchObject({ city: "Barrie" });
    expect(toCspNotice({ ...raw, premises: "1 Sample Drive" }, TODAY)).toMatchObject({ city: "Simcoe County" });
    expect(cspCity("Toronto, ON")).toBe("Toronto");
    expect(cspCity("CITY OF TORONTO")).toBe("Toronto");
    expect(cspCity("Town of Oakville")).toBe("Oakville");
    expect(cspCity("123 Main St")).toBeNull();
  });

  it("reads OCN's yy/mm/dd dates and keeps only the window", () => {
    expect(cspDate("26/12/08")).toBe("2026-12-08");
    expect(cspDate("2026-1-5")).toBe("2026-01-05");
    expect(cspDate("08/12/26x")).toBeNull();
    expect(cspDate("26/13/01")).toBeNull();
    expect(cspWindowStart(TODAY)).toBe("2024-12-09");
    const raw: RawCspNotice = { source: OCN_SOURCE, number: "1", url: "https://ontarioconstructionnews.com/certificates/x", title: "", premises: null, published: "26/12/08", owner: "Example Holdings Inc.", contractor: null };
    expect(toCspNotice({ ...raw, published: "24/01/01" }, TODAY)).toBe("too-old");
    expect(toCspNotice({ ...raw, published: "26/12/31" }, TODAY)).toBe("future-date");
    expect(toCspNotice({ ...raw, number: null }, TODAY)).toBe("no-id");
    expect(toCspNotice({ ...raw, url: "http://example.com" }, TODAY)).toBe("no-url");
  });
});

describe("collecting the list", () => {
  it("reads robots.txt first and fetches nothing more when it bars the list", async () => {
    const { fetcher, calls } = publisher(LIST, "User-agent: *\nDisallow: /forms\n");
    const got = await collectOcn({ fetcher, delayMs: 0 });
    expect(got.blocked).toMatch(/robots/);
    expect(calls).toHaveLength(1);
  });

  it("names PMRFP's own user agent in a pmrfp group", async () => {
    const { fetcher, calls } = publisher(LIST, "User-agent: pmrfp\nDisallow: /\n\nUser-agent: *\nAllow: /\n");
    expect((await collectOcn({ fetcher, delayMs: 0 })).blocked).toBeTruthy();
    expect(calls).toHaveLength(1);
  });

  it("stops at the list's own total, a repeated page, or the page cap", async () => {
    const small = LIST.replace("Total 211 certificates found", "Total 9 certificates found");
    const byTotal = publisher(small);
    expect((await collectOcn({ fetcher: byTotal.fetcher, delayMs: 0 })).pages).toBe(2);
    const repeat = publisher(LIST);
    const got = await collectOcn({ fetcher: repeat.fetcher, delayMs: 0 });
    expect(got.pages).toBe(2); // page 2 repeats page 1: nothing new, stop
    expect(got.raws).toHaveLength(5);
    const capped = publisher({ 1: LIST, 2: LIST.replaceAll("#9000", "#9100"), 3: LIST.replaceAll("#9000", "#9200") });
    expect((await collectOcn({ fetcher: capped.fetcher, delayMs: 0, maxPages: 2 })).pages).toBe(2);
  });

  it("fails loudly on a server error", async () => {
    const { fetcher } = publisher(LIST, ROBOTS_OK, 503);
    await expect(collectOcn({ fetcher, delayMs: 0 })).rejects.toThrow(/HTTP 503/);
  });
});

describe("one import run", () => {
  const on = { CSP_OCN_ENABLED: "1" };

  it("is off unless CSP_OCN_ENABLED is exactly 1", () => {
    expect(cspImportEnabled({})).toBe(false);
    expect(cspImportEnabled({ CSP_OCN_ENABLED: "true" })).toBe(false);
    expect(cspImportEnabled(on)).toBe(true);
  });

  it("switched off: fetches nothing and writes nothing", async () => {
    const { db } = sqliteD1(SQL);
    const pub = publisher(LIST);
    const r = await runCspImport({ db, today: TODAY, dry: false, env: {}, fetcher: pub.fetcher, delayMs: 0 });
    expect(r.skipped).toMatch(/switched off/);
    expect(pub.calls).toHaveLength(0);
    expect(await countCsp(db, OCN_SOURCE)).toBe(0);
  });

  it("a dry run while off is a spot check of a few pages", async () => {
    const pages = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [i + 1, LIST.replaceAll("#9000", `#${i + 1}000`)]));
    const pub = publisher(pages);
    const r = await runCspImport({ db: null, today: TODAY, dry: true, env: {}, fetcher: pub.fetcher, delayMs: 0, maxPages: 50 });
    expect(r.pages).toBe(DRY_PAGES_WHILE_OFF);
    expect(r.written).toBeNull();
  });

  it("table missing: reports it and fetches nothing", async () => {
    const { db } = sqliteD1("CREATE TABLE unrelated(x)");
    const pub = publisher(LIST);
    const r = await runCspImport({ db, today: TODAY, dry: false, env: on, fetcher: pub.fetcher, delayMs: 0 });
    expect(r.skipped).toMatch(/tables_missing/);
    expect(pub.calls).toHaveLength(0);
  });

  it("writes kept notices once, and a second run adds nothing", async () => {
    const { db } = sqliteD1(SQL);
    const first = await runCspImport({ db, today: TODAY, dry: false, env: on, fetcher: publisher(LIST).fetcher, delayMs: 0 });
    expect(first.written).toEqual({ written: 4, added: 4, pruned: 0 });
    const second = await runCspImport({ db, today: TODAY, dry: false, env: on, fetcher: publisher(LIST).fetcher, delayMs: 0 });
    expect(second.written).toEqual({ written: 4, added: 0, pruned: 0 });
    expect(await countCsp(db, OCN_SOURCE)).toBe(4);
  });

  it("records an error instead of throwing", async () => {
    const { db } = sqliteD1(SQL);
    const r = await runCspImport({ db, today: TODAY, dry: false, env: on, fetcher: publisher(LIST, ROBOTS_OK, 500).fetcher, delayMs: 0 });
    expect(r.error).toMatch(/HTTP 500/);
  });
});

describe("the table and the page", () => {
  it("refuses rows that break the schema (only Ontario, only https links)", async () => {
    const { db } = sqliteD1(SQL);
    const [row] = foldCsp(parseOcnList(LIST).notices, TODAY).notices;
    await expect(writeCspNotices(db, OCN_SOURCE, [{ ...row, notice_url: "http://x" }], TODAY)).rejects.toThrow();
    await expect(writeCspNotices(db, OCN_SOURCE, [{ ...row, province: "Quebec" as "Ontario" }], TODAY)).rejects.toThrow();
  });

  it("drops notices older than the window on write", async () => {
    const { db } = sqliteD1(SQL);
    const [row] = foldCsp(parseOcnList(LIST).notices, TODAY).notices;
    await writeCspNotices(db, OCN_SOURCE, [{ ...row, id: "csp-ocn:old", source_key: "old", published_on: "2024-01-02" }], "2024-02-01");
    const w = await writeCspNotices(db, OCN_SOURCE, [row], TODAY);
    expect(w).toEqual({ written: 1, added: 1, pruned: 1 });
    expect(await countCsp(db, OCN_SOURCE)).toBe(1);
  });

  it("counts the last 90 days, newest first, by city", async () => {
    const { db } = sqliteD1(SQL);
    await writeCspNotices(db, OCN_SOURCE, foldCsp(parseOcnList(LIST).notices, TODAY).notices, TODAY);
    const page = await readCspPage(db, TODAY);
    expect(page).toMatchObject({ count: 4, recent: 4, newest: "2026-12-08", sources: [OCN_SOURCE] });
    expect(page.latest.map((r) => r.published_on)).toEqual(["2026-12-08", "2026-12-07", "2026-12-07", "2026-12-05"]);
    expect(page.cities.map((c) => c.city).sort()).toEqual(["Mississauga", "Niagara Falls", "Thornhill", "Toronto"]);
    expect((await readCspPage(db, TODAY, "Toronto")).count).toBe(1);
  });

  it("a missing table reads as an empty page", async () => {
    const { db } = sqliteD1("CREATE TABLE unrelated(x)");
    expect((await readCspPage(db, TODAY)).count).toBe(0);
  });
});

describe("scheduling", () => {
  it("has a daily timer and shows on the feed-health page", () => {
    const crons = (JSON.parse(readFileSync(new URL("../../vercel.json", import.meta.url), "utf8")) as { crons: { path: string }[] }).crons;
    expect(crons.some((c) => c.path === "/api/cron/csp-notices")).toBe(true);
    expect(IMPORT_JOBS["csp-notices"]).toBe("daily");
  });
});

vi.mock("@/lib/d1/http-binding", () => ({ vpsAppDatabase: () => null }));
