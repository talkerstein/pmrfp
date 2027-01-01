import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { emptyRoom, type Room } from "@/lib/bid-room/model";
import type { SaveResult } from "@/lib/bid-room/store";

const h = vi.hoisted(() => ({
  session: null as unknown,
  demo: false,
  db: {} as object | null,
  saved: [] as unknown[],
  result: { status: "saved", rev: 1 } as unknown,
  limited: null as unknown,
  tender: null as unknown,
  asked: [] as string[],
}));
vi.mock("@/lib/access/access", () => ({ getSession: async () => { h.asked.push("session"); return h.session; }, isDemoMode: () => h.demo }));
vi.mock("@/lib/bid-room/store", () => ({
  bidRoomDb: () => h.db,
  saveRoom: async (_db: unknown, a: unknown) => {
    h.saved.push(a);
    if (h.result instanceof Error) throw h.result;
    return h.result as SaveResult;
  },
}));
vi.mock("@/lib/rate-limit", async (original) => ({
  ...(await original<typeof import("@/lib/rate-limit")>()),
  checkRateLimit: async () => h.limited, checkPublicReadLimit: async () => h.limited,
}));
vi.mock("@/lib/data/rfps", () => ({ getRfpTeaser: async (slug: string) => { h.asked.push(slug); return h.tender; } }));

import { POST } from "@/app/api/bid-room/route";
import { GET } from "@/app/api/bid-room/calendar/route";

const member = { userId: "u1", hasTradeAccess: true, profile: { primary_role: "trade" } };
const room = (over: Partial<Room> = {}): Room => ({ ...emptyRoom(), ...over });
const post = (body: unknown, headers: Record<string, string> = {}) =>
  POST(new Request("https://pmrfp.com/api/bid-room", {
    method: "POST", body: typeof body === "string" ? body : JSON.stringify(body),
    headers: { origin: "https://pmrfp.com", "content-type": "application/json", ...headers },
  }));
const good = { owner: "u1", slug: "roof", rev: 0, by: "page-1", seq: 1, room: room({ notes: "Hello" }) };

beforeEach(() => {
  Object.assign(h, { session: member, demo: false, db: {}, saved: [], result: { status: "saved", rev: 1 }, limited: null, tender: null, asked: [] });
});

describe("POST /api/bid-room", () => {
  it("saves the member's own room, and only ever theirs", async () => {
    const res = await post({ ...good, userId: "somebody-else" });
    expect([res.status, await res.json()]).toEqual([200, { ok: true, rev: 1 }]);
    expect(h.saved).toEqual([{ userId: "u1", slug: "roof", rev: 0, by: "page-1", seq: 1, room: good.room }]);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
  });

  it("a page left open on a shared computer never writes into the next person's account", async () => {
    h.session = { ...member, userId: "u2" };
    const res = await post(good);
    expect([res.status, await res.json()]).toEqual([401, { error: "sign_in_required" }]);
    // Whoever is signed in now, on any plan: the answer is about the page's own member, and nothing was written.
    h.session = { ...member, userId: "u3", hasTradeAccess: false };
    expect((await post(good)).status).toBe(401);
    expect(h.saved).toEqual([]);
  });

  it.each([
    ["another site", good, { origin: "https://evil.example" }, 403], ["no origin", good, { origin: "" }, 403],
    ["a form", good, { "content-type": "text/plain" }, 415], ["broken JSON", "{", {}, 400], ["an empty body", "", {}, 400],
    ["far too much", { ...good, room: room({ notes: "x".repeat(60_000) }) }, {}, 413],
    ["a bad address", { ...good, slug: "../etc" }, {}, 400], ["no room", { ...good, room: undefined }, {}, 400], ["a room it can't read", { ...good, room: { ...room(), stage: "?" } }, {}, 400],
    ["a version that isn't one", { ...good, rev: -1 }, {}, 400], ["half a version", { ...good, rev: 1.5 }, {}, 400],
    ["nobody's room", { ...good, owner: undefined }, {}, 400], ["an owner that isn't a name", { ...good, owner: 1 }, {}, 400],
    ["a page with no name", { ...good, by: undefined }, {}, 400], ["a page with an odd name", { ...good, by: "a'b" }, {}, 400],
    ["a save without its number", { ...good, seq: undefined }, {}, 400], ["save number nought", { ...good, seq: 0 }, {}, 400],
  ])("turns away %s without asking who it is", async (_, body, headers, status) => {
    const res = await post(body, headers);
    expect(res.status).toBe(status);
    expect(h.saved).toEqual([]);
    expect(h.asked).toEqual([]);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
  });

  it.each([
    ["signed out", null, 401, "sign_in_required"],
    ["a property manager", { ...member, hasTradeAccess: false, profile: { primary_role: "property_manager" } }, 403, "trade_or_supplier_required"],
    ["a free member", { ...member, hasTradeAccess: false }, 403, "plan_required"],
  ])("%s can't write", async (_, session, status, error) => {
    h.session = session;
    const res = await post(good);
    expect([res.status, await res.json()]).toEqual([status, { error }]);
    expect(h.saved).toEqual([]);
  });

  it.each([
    [{ status: "changed", stored: { rev: 7, room: room({ notes: "Theirs" }) }, seen: 2 }, 409, { error: "changed", rev: 7, room: room({ notes: "Theirs" }), seen: 2 }],
    [{ status: "plan" }, 403, { error: "plan_required" }], [{ status: "missing" }, 404, { error: "not_found" }],
  ])("passes on what the database said: %j", async (result, status, body) => {
    h.result = result;
    const res = await post(good);
    expect([res.status, await res.json()]).toEqual([status, body]);
  });

  it("a database that is down goes in the log, without a word of what they wrote", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    h.result = new Error("database_query_unavailable");
    const res = await post({ ...good, room: room({ notes: "Dave wants 12,500", price: 12_500 }) });
    expect([res.status, await res.json()]).toEqual([503, { error: "try_again" }]);
    expect(log.mock.calls).toEqual([["[bid-room] save failed", "database_query_unavailable"]]);
    log.mockRestore();
  });

  it("says so where there is no database, and keeps nothing on a sample copy", async () => {
    h.db = null;
    expect((await post(good)).status).toBe(503);
    h.demo = true;
    const res = await post(good);
    expect([res.status, await res.json()]).toEqual([200, { ok: true, demo: true, rev: 1 }]);
    expect(h.saved).toEqual([]);
  });

  it("slows a runaway page down", async () => {
    h.limited = { retryAfter: 30 };
    const res = await post(good);
    expect(res.status).toBe(429);
    expect(h.saved).toEqual([]);
  });
});

describe("GET /api/bid-room/calendar", () => {
  const tender = { slug: "roof-tor-1", title: "Roof repair", deadline: "2027-01-05", sourceType: "public_source", status: "open", summary: null };
  const get = (query: string) => GET(new Request(`https://pmrfp.com/api/bid-room/calendar?${query}`));
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-23T17:00:00Z"));
  });
  afterEach(() => vi.useRealTimers());

  it("lasts until the closing day ends where the job is", async () => {
    vi.setSystemTime(new Date("2027-01-06T05:30:00Z")); // 12:30 am on January 6 in Toronto, 9:30 pm on January 5 in Victoria
    h.tender = { ...tender, province: "British Columbia" };
    expect((await get("bid=roof-tor-1")).status).toBe(200);
    h.tender = { ...tender, province: "Ontario" };
    expect((await get("bid=roof-tor-1")).status).toBe(404);
  });

  it("hands over the closing date in the reader's language, and asks nobody to sign in", async () => {
    h.tender = tender;
    const res = await get("bid=roof-tor-1&lang=fr");
    const text = (await res.text()).replace(/\r\n /g, "");
    expect(res.headers.get("content-type")).toContain("text/calendar");
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(text).toContain("SUMMARY:Clôture demain\u00a0: Roof repair");
    expect(text).toContain("URL:https://pmrfp.com/fr/rfps/roof-tor-1");
    expect(h.asked).toEqual(["roof-tor-1"]);
    h.tender = { ...tender };
    expect((await (await get("bid=roof-tor-1&lang=xx")).text())).toContain("Bid closes: Roof repair");
  });

  it.each([["en", "official notice", "the job's page"], ["fr", "avis officiel", "la page de la demande"], ["es", "aviso oficial", "la página del trabajo"]])("speaks of an official notice only when there is one (%s)", async (lang, notice, own) => {
    const text = async () => (await (await get(`bid=roof-tor-1&lang=${lang}`)).text()).replace(/\r\n /g, "");
    h.tender = tender;
    expect(await text()).toContain(notice);
    for (const sourceType of ["property_manager_direct", "public_buyer_direct"]) {
      h.tender = { ...tender, sourceType };
      expect(await text()).not.toContain(notice);
      expect(await text()).toContain(own);
    }
  });

  it.each([
    ["an address that isn't one", "bid=../x", tender], ["no address", "", tender], ["a job that isn't there", "bid=roof-tor-1", null],
    ["a job that closed", "bid=roof-tor-1", { ...tender, deadline: "2026-12-01" }], ["a job with no date", "bid=roof-tor-1", { ...tender, deadline: null }],
    ["somebody's finished contract", "bid=past-roof-tora-1", { ...tender, slug: "past-roof-0-tora-901000" }],
  ])("has no file for %s", async (_, query, found) => {
    h.tender = found;
    const res = await get(query);
    expect(res.status).toBe(404);
    expect(res.headers.get("x-robots-tag")).toBe("noindex");
  });
});
