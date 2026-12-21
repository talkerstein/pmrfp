import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { MAX_NEXT, carrySearch, withFilters } from "@/lib/home-v2/carry";
import { homeV2Enabled, sampleMode } from "@/lib/home-v2/config";
import { firstSteps } from "@/lib/home-v2/first-steps";
import { PREVIEW_PROJECTS } from "@/lib/home-v2/preview";
import { HOME_EVENTS, homeStepPath, shapeHomeUsage } from "@/lib/home-v2/steps";
import { deviceOf, eventFromData } from "@/lib/home-v2/track";
import { fetchHomeUsage } from "@/lib/home-v2/usage-server";
import { safeNextPath } from "@/lib/auth/next";
import { parseBeacon } from "@/lib/tracking/beacon";
import type { D1Binding } from "@/lib/d1/contracts";
import { fetchD1SiteReport } from "@/lib/tracking/d1-report";
import { trackablePath } from "@/lib/tracking/privacy";

const PROD = { NODE_ENV: "production" };
const params = (href: string) => new URLSearchParams(href.split("?")[1]);

describe("home v2 switches", () => {
  it("is on with no server setting, and off when the server says so", () => {
    expect(homeV2Enabled(PROD)).toBe(true);
    expect(homeV2Enabled({ ...PROD, PMRFP_HOME_V2: "" })).toBe(true);
    expect(homeV2Enabled({ ...PROD, PMRFP_HOME_V2: "on" })).toBe(true);
    for (const v of ["off", "0", "false", " Disabled "]) expect(homeV2Enabled({ ...PROD, PMRFP_HOME_V2: v })).toBe(false);
  });

  it("never shows sample rows in production, even with no database", () => {
    expect(sampleMode(true, PROD)).toBe("blank");
    expect(sampleMode(false, PROD)).toBe("real");
    expect(sampleMode(true, { NODE_ENV: "development" })).toBe("sample");
  });

  it("marks every localhost-only project as a sample", () => {
    expect(PREVIEW_PROJECTS.length).toBeGreaterThan(0);
    for (const p of PREVIEW_PROJECTS) expect(p.sample).toBe(true);
  });
});

describe("a search follows the visitor", () => {
  const pick = { q: "flat roof", category: "roofing", region: "ontario" };

  it("adds only the filters a page reads", () => {
    expect(Object.fromEntries(params(withFilters("/rfps", pick)))).toEqual(pick);
    expect(Object.fromEntries(params(withFilters("/major-projects", pick)))).toEqual({ q: "flat roof" });
    expect(Object.fromEntries(params(withFilters("/pm-dashboard/rfps/new", pick)))).toEqual({ category: "roofing", region: "ontario" });
    expect(withFilters("/gc-hub", pick)).toBe("/gc-hub");
    expect(withFilters("/fr/rfps", { category: "roofing" })).toBe("/fr/rfps?category=roofing");
  });

  it("carries it through sign-up and back to the same results", () => {
    const href = carrySearch("/sign-up?role=trade&next=%2Frfps", pick);
    const p = params(href);
    expect(p.get("role")).toBe("trade");
    expect(p.get("trade")).toBe("roofing");
    expect(p.get("region")).toBe("ontario");
    const next = p.get("next")!;
    expect(safeNextPath(next)).toBe(next);
    expect(Object.fromEntries(params(next))).toEqual(pick);
  });

  it("drops the words, not the trade, when the return path would be too long to keep", () => {
    const long = carrySearch("/sign-up?role=trade&next=%2Frfps", { ...pick, q: "\u00e9".repeat(120) });
    const next = params(long).get("next")!;
    expect(next.length).toBeLessThanOrEqual(MAX_NEXT);
    expect(next).toBe("/rfps?category=roofing&region=ontario");
  });

  it("ignores slugs that are not slugs, and leaves an empty search alone", () => {
    expect(carrySearch("/rfps", { category: "x\" onload=", region: "../admin" })).toBe("/rfps");
    expect(carrySearch("/sign-up?role=trade&next=%2Frfps", {})).toBe("/sign-up?role=trade&next=%2Frfps");
  });
});

describe("home events", () => {
  it("are sent as page views the live table takes today, never as new event names", () => {
    for (const e of HOME_EVENTS) {
      const path = homeStepPath(e, { place: "hero", role: "property_manager" });
      expect(path).toMatch(/^\/home-v2\/[a-z-]+\/hero-property-manager$/);
      expect(trackablePath(path)).toBe(true);
      const pv = parseBeacon(JSON.stringify({ v: 1, items: [{ t: "pv", p: path }] }));
      expect(pv.ok && pv.items).toEqual([{ t: "pv", path, ref: "" }]);
      const ev = parseBeacon(JSON.stringify({ v: 1, items: [{ t: "ev", e, p: "/home-v2" }] }));
      expect(ev.ok && ev.items).toEqual([]);
    }
  });

  it("say which button, and nothing a visitor typed", () => {
    expect(homeStepPath("home_card_clicked", { place: "hero", kind: "tenders" })).toBe("/home-v2/card/hero-tenders");
    expect(homeStepPath("home_search", { mode: "work", words: true, trade: false, q: "my secret job" })).toBe("/home-v2/search/work");
    expect(homeStepPath("home_pro_viewed")).toBe("/home-v2/pro-seen");
    expect(homeStepPath("home_cta_clicked", { place: "../../admin?x=1" })).toBe("/home-v2/button/admin-x-1");
    expect(homeStepPath("home_cta_clicked", { place: "a".repeat(300) }).length).toBeLessThan(90);
  });

  it("become one admin table: the page, then each action, most tapped first", () => {
    const rows = shapeHomeUsage([
      { path: "/home-v2", views: 10 },
      { path: "/fr/home-v2", views: 2 },
      { path: "/home-v2/button/pro", views: 1 },
      { path: "/home-v2/card/hero-tenders", views: 3 },
      { path: "/home-v2/card/board-tender", views: 7 },
      { path: "/home-v2/search/work", views: 4 },
      { path: "/home-v2/made-up/x", views: 99 },
      { path: "/pricing", views: 50 },
    ]);
    expect(rows.map((r) => [r.label, r.detail, r.taps])).toEqual([
      ["Opened the page", "", 12],
      ["Ran a search", "work", 4],
      ["Opened a card", "board tender", 7],
      ["Opened a card", "hero tenders", 3],
      ["Tapped a button", "pro", 1],
    ]);
  });

  /** A stand-in for the live database: the real query text runs on SQLite. */
  function d1(sqlite: DatabaseSync): D1Binding {
    const statement = (sql: string, args: (string | number)[] = []) => ({
      bind: (...a: (string | number)[]) => statement(sql, a),
      all: async () => ({ results: sqlite.prepare(sql).all(...args) }),
      first: async () => sqlite.prepare(sql).get(...args) ?? null,
    });
    return {
      prepare: (sql: string) => statement(sql),
      batch: (all: ReturnType<typeof statement>[]) => Promise.all(all.map((q) => q.all())),
    } as unknown as D1Binding;
  }

  it("are read back from the page-view table, inside the dates asked for", async () => {
    const db = new DatabaseSync(":memory:");
    db.exec(`CREATE TABLE site_page_views(day TEXT,path TEXT,country TEXT,views INTEGER);
      INSERT INTO site_page_views VALUES('2026-12-21','/home-v2','CA',5),('2026-12-21','/home-v2/search/work','CA',2),
        ('2026-12-22','/home-v2/search/work','US',1),('2026-11-01','/home-v2/search/work','CA',40),('2026-12-21','/rfps','CA',9)`);
    const rows = await fetchHomeUsage("2026-12-20", "2026-12-22", d1(db));
    expect(rows.map((r) => [r.label, r.taps])).toEqual([["Opened the page", 5], ["Ran a search", 3]]);
  });

  it("stay out of the site's page views and top pages", async () => {
    const db = new DatabaseSync(":memory:");
    db.exec(`CREATE TABLE site_visitors(day TEXT,visitor_hash TEXT,country TEXT);
      CREATE TABLE site_page_views(day TEXT,path TEXT,country TEXT,views INTEGER);
      CREATE TABLE site_referrers(day TEXT,referrer_host TEXT,country TEXT,visits INTEGER);
      CREATE TABLE signup_attribution(user_id TEXT,country TEXT,channel TEXT,method TEXT,role TEXT,signed_up_at TEXT);
      CREATE TABLE users_profile(id TEXT,primary_role TEXT,created_at TEXT);
      CREATE TABLE site_events(id INTEGER,event TEXT,country TEXT,role TEXT,user_id TEXT,anon_hash TEXT,props TEXT,created_at TEXT);
      INSERT INTO site_page_views VALUES('2026-12-21','/home-v2','CA',5),('2026-12-21','/home-v2/card/hero-tenders','CA',80),('2026-12-21','/rfps','CA',9)`);
    const report = await fetchD1SiteReport("2026-12-20", "2026-12-22", d1(db));
    expect(report.daily.map((r) => r.page_views)).toEqual([14]);
    expect(report.top_pages.map((r) => [r.path, r.views])).toEqual([["/rfps", 9], ["/home-v2", 5]]);
  });

  it("read the place, kind and role off a clicked element and nothing else", () => {
    expect(eventFromData({ ev: "home_card_clicked", evPlace: "hero", evKind: "tenders", other: "x" })).toEqual({ event: "home_card_clicked", props: { place: "hero", kind: "tenders" } });
    expect(eventFromData({ ev: "checkout_completed" })).toBeNull();
    expect(eventFromData({})).toBeNull();
  });

  it("know a phone from a desktop", () => {
    expect([375, 820, 1440].map(deviceOf)).toEqual(["phone", "tablet", "desktop"]);
  });
});

describe("a property manager's first steps", () => {
  it("lists only what the account can do today", () => {
    expect(firstSteps({ hasProperty: null, savedTrades: null, posted: 0 })!.map((s) => s.key)).toEqual(["post"]);
    expect(firstSteps({ hasProperty: false, savedTrades: 0, posted: 0 })!.map((s) => s.key)).toEqual(["property", "trade", "post"]);
  });

  it("ticks what is done and goes away at the end", () => {
    expect(firstSteps({ hasProperty: true, savedTrades: 0, posted: 2 })!.map((s) => s.done)).toEqual([true, false, true]);
    expect(firstSteps({ hasProperty: true, savedTrades: 3, posted: 1 })).toBeNull();
  });
});
