import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { D1Binding } from "@/lib/d1/contracts";
import { sqliteD1 } from "./fixtures/sqlite-d1";

/** The app's list of open jobs drops a job when its closing day ends where the job is, as the board does. */
const h = vi.hoisted(() => ({ db: null as unknown, trips: 0 }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/d1/staging-config", async (original) => ({ ...(await original<object>()), isVpsLiveCustomerAuth: () => true }));
vi.mock("@/lib/d1/http-binding", async (original) => ({ ...(await original<object>()), vpsAppDatabase: () => h.db }));
vi.mock("@/lib/rate-limit", () => ({ checkRateLimit: async () => null, rateLimitResponse: () => new Response(null, { status: 429 }) }));

import { GET } from "@/app/api/mobile/rfps/route";

let add: (id: string, province: string | null, deadline: string | null) => void;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  const { sqlite, db } = sqliteD1(`
    CREATE TABLE _customer_app_authority(id INTEGER PRIMARY KEY,mode TEXT);
    INSERT INTO _customer_app_authority VALUES(1,'native-v1');
    CREATE TABLE rfp_posts(id TEXT,title TEXT,slug TEXT,summary TEXT,city TEXT,province TEXT,deadline TEXT,published_at TEXT,source_type TEXT,status TEXT,is_demo INTEGER);
  `);
  h.trips = 0;
  h.db = { ...db, prepare: (sql: string) => { h.trips++; return db.prepare(sql); } } satisfies D1Binding;
  add = (id, province, deadline) => void sqlite.prepare("INSERT INTO rfp_posts VALUES(?,?,?,NULL,NULL,?,?,NULL,'public_source','published',0)").run(id, `Roof ${id}`, id, province, deadline);
});
afterEach(() => vi.useRealTimers());

const ids = async (now: string, limit = 50) => {
  vi.setSystemTime(new Date(now));
  const rows = (await (await GET(new Request(`https://pmrfp.com/api/mobile/rfps?limit=${limit}`))).json()) as { id: string }[];
  return rows.map((r) => r.id);
};

describe("GET /api/mobile/rfps", () => {
  it("lists a job until its closing day is over there, and not before or after", async () => {
    for (const [id, province] of [["nl", "Newfoundland and Labrador"], ["on", "Ontario"], ["bc", "British Columbia"], ["federal", null]] as const) add(id, province, "2026-12-31");
    add("next", "Ontario", "2027-01-01");
    add("ongoing", "Ontario", null);
    expect(await ids("2027-01-01T00:30:00Z")).toEqual(["bc", "federal", "nl", "on", "next", "ongoing"]); // 7:30 pm in Toronto
    expect(await ids("2027-01-01T04:00:00Z")).toEqual(["bc", "federal", "on", "next", "ongoing"]); // 12:30 am in St. John's
    expect(await ids("2027-01-01T05:30:00Z")).toEqual(["bc", "next", "ongoing"]); // 12:30 am in Toronto
    expect(await ids("2027-01-01T08:30:00Z")).toEqual(["next", "ongoing"]);
  });

  it("still fills the page when the first rows have just closed in the east, in one query", async () => {
    for (let n = 0; n < 60; n++) add(`a${n}`, "Ontario", "2026-12-31");
    for (let n = 0; n < 9; n++) add(`b${n}`, "Ontario", "2027-01-20");
    expect(await ids("2027-01-01T05:30:00Z", 5)).toEqual(["b0", "b1", "b2", "b3", "b4"]);
    expect(h.trips).toBe(1);
  });
});
