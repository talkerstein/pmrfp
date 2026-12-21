import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { MAX_NEXT, carrySearch, withFilters } from "@/lib/home-v2/carry";
import { homeEventsEnabled, homeV2Enabled, sampleMode } from "@/lib/home-v2/config";
import { firstSteps } from "@/lib/home-v2/first-steps";
import { PREVIEW_PROJECTS } from "@/lib/home-v2/preview";
import { deviceOf, eventFromData } from "@/lib/home-v2/track";
import { safeNextPath } from "@/lib/auth/next";
import { parseBeacon } from "@/lib/tracking/beacon";
import { BOARD_EVENTS, HOME_EVENTS, SITE_EVENTS } from "@/lib/tracking/events";

const PROD = { NODE_ENV: "production" };
const params = (href: string) => new URLSearchParams(href.split("?")[1]);

describe("home v2 switches", () => {
  it("is off in production until the server turns it on", () => {
    expect(homeV2Enabled(PROD)).toBe(false);
    expect(homeV2Enabled({ ...PROD, PMRFP_HOME_V2: "off" })).toBe(false);
    expect(homeV2Enabled({ ...PROD, PMRFP_HOME_V2: "on" })).toBe(true);
    expect(homeV2Enabled({ NODE_ENV: "development" })).toBe(true);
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
  const body = JSON.stringify({ v: 1, items: HOME_EVENTS.map((e) => ({ t: "ev", e, p: "/home-v2", x: { place: "hero" } })) });

  it("are dropped until PMRFP_HOME_EVENTS is on (the live table would refuse the whole batch)", () => {
    expect(homeEventsEnabled({ NODE_ENV: "development" })).toBe(false);
    expect(homeEventsEnabled({ PMRFP_HOME_EVENTS: "1" })).toBe(true);
    const off = parseBeacon(body);
    expect(off.ok && off.items).toEqual([]);
    const on = parseBeacon(body, { homeEvents: true });
    expect(on.ok && on.items.map((i) => (i.t === "ev" ? i.event : i.t))).toEqual([...HOME_EVENTS]);
  });

  it("read the place, kind and role off a clicked element and nothing else", () => {
    expect(eventFromData({ ev: "home_card_clicked", evPlace: "hero", evKind: "tenders", other: "x" })).toEqual({ event: "home_card_clicked", props: { place: "hero", kind: "tenders" } });
    expect(eventFromData({ ev: "checkout_completed" })).toBeNull();
    expect(eventFromData({})).toBeNull();
  });

  it("know a phone from a desktop", () => {
    expect([375, 820, 1440].map(deviceOf)).toEqual(["phone", "tablet", "desktop"]);
  });

  it("are all in the SQL file for Dev, next to every name in use today", () => {
    const sql = readFileSync(join(process.cwd(), "deploy/vps/home-v2-events.sql"), "utf8");
    const check = sql.slice(sql.indexOf('"site_events_event_check"'));
    for (const e of [...SITE_EVENTS, ...BOARD_EVENTS, ...HOME_EVENTS]) expect(check).toContain(`'${e}'`);
    expect(sql).not.toContain("site_events_board");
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
