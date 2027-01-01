import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Open and closed on the board, the tender page and the "our open bids" widget:
 * a listing closes when its closing date ends where the job is, not at midnight UTC.
 */
const h = vi.hoisted(() => ({
  board: new Map<string, unknown>(),
  bids: [] as Record<string, unknown>[],
  sql: [] as { text: string; binds: unknown[] }[],
  regions: [] as Record<string, unknown>[],
}));
vi.mock("@/lib/d1/staging-config", async (original) => ({
  ...(await original<typeof import("@/lib/d1/staging-config")>()),
  isVpsLiveCustomerAuth: () => true, isIsolatedD1Staging: () => false, isCustomerD1Staging: () => false, isHostingerCloudflareStaging: () => false,
}));
vi.mock("@/lib/supabase/config", () => ({ isSupabaseConfigured: () => true, isServiceConfigured: () => false }));
vi.mock("@/lib/data/board-snapshot", () => ({ getBoardIndex: async () => h.board, getBoardRows: async () => [...h.board.values()] }));
vi.mock("@/lib/data/taxonomy", () => ({ getTaxonomyRows: async (table: string) => (table === "regions" ? h.regions : []) }));
vi.mock("@/lib/data/closing-day", async (original) => {
  const real = await original<typeof import("@/lib/data/closing-day")>();
  return { ...real, localDays: vi.fn(real.localDays) };
});
vi.mock("@/lib/d1/http-binding", () => ({
  vpsAppDatabase: () => ({
    prepare: (text: string) => ({
      bind: (...binds: unknown[]) => {
        h.sql.push({ text, binds });
        return {
          first: async () => ({ id: "org1", name: "Fixture PM", slug: "fixture-pm", logoUrl: null, type: "property_manager" }),
          // What the database would do with the query's own cut-off.
          all: async () => ({ results: h.bids.filter((b) => b.deadline === null || String(b.deadline) >= String(binds[1])) }),
        };
      },
    }),
  }),
}));

import { daysLeft, localDays } from "@/lib/data/closing-day";
import { getRfpTeaser, listRfps } from "@/lib/data/rfps";
import { getOrgBids } from "@/lib/embed/data";

const DAY = "2026-12-31";
const listing = (slug: string, province: string | null, deadline: string | null = DAY) => ({
  id: slug, slug, title: `Roof work ${slug}`, summary: null, regionId: null, propertyTypeId: null, city: null, province, deadline,
  isDemo: false, sourceType: "public_source", gcProjectName: null, awardedRfpId: null, publishedAt: null, createdAt: null, categoryIds: [],
});
const at = (iso: string) => vi.setSystemTime(new Date(iso));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.mocked(localDays).mockClear();
  h.sql = [];
  h.regions = [];
});
afterEach(() => vi.useRealTimers());

/**
 * [place, closing day, its last minute there, the first minute after it], in UTC.
 * British Columbia is checked in summer, when old and new clock data agree on
 * UTC-7. Its winter clock is in closing-day.test.ts.
 */
const PLACES = [
  ["Newfoundland and Labrador", DAY, "2027-01-01T03:29:00Z", "2027-01-01T03:30:00Z"], // St. John's, UTC-3:30
  ["Ontario", DAY, "2027-01-01T04:59:00Z", "2027-01-01T05:00:00Z"], // Toronto, UTC-5
  ["British Columbia", "2027-07-15", "2027-07-16T06:59:00Z", "2027-07-16T07:00:00Z"], // Vancouver, UTC-7
] as const;

describe("a closing date ends where the job is", () => {
  it.each(PLACES)("%s: open to the last minute of the day, closed after it", async (province, day, lastMinute, after) => {
    h.board = new Map([["job", listing("job", province, day)]]);
    const both = async () => [(await listRfps())[0].status, (await getRfpTeaser("job"))?.status];
    at(lastMinute);
    expect(await both()).toEqual(["open", "open"]);
    at(after);
    expect(await both()).toEqual(["closed", "closed"]);
  });

  it("judges each listing on one board by its own place, on one clock", async () => {
    at("2027-01-01T04:00:00Z"); // 12:30 am in St. John's, 11 pm in Toronto, 8 pm in Vancouver
    h.board = new Map([
      ["nl", listing("nl", "Newfoundland and Labrador")], ["on", listing("on", "Ontario")], ["bc", listing("bc", "British Columbia")],
      ["federal", listing("federal", null)], ["ongoing", listing("ongoing", "Ontario", null)], ["old", listing("old", "British Columbia", "2026-12-30")],
    ]);
    const status = Object.fromEntries((await listRfps()).map((r) => [r.slug, r.status]));
    expect(status).toEqual({ nl: "closed", on: "open", bc: "open", federal: "open", ongoing: "open", old: "closed" });
    expect(localDays).toHaveBeenCalledTimes(1);
  });

  it("goes by Toronto's day when a listing names a region and no province, like the Bid Room, which sees the same item", async () => {
    h.regions = [{ id: "vic", slug: "victoria", name: "Victoria", province: "British Columbia" }];
    h.board = new Map<string, unknown>([["region-only", { ...listing("region-only", null), regionId: "vic" }]]);
    at("2027-01-01T05:30:00Z"); // 12:30 am in Toronto, 9:30 pm on the closing day in Victoria
    const [item] = await listRfps();
    expect([item.status, daysLeft(item.deadline, item.province)]).toEqual(["closed", -1]);
  });
});

describe("the open-bids widget", () => {
  const bid = (slug: string, province: string | null, deadline: string | null) =>
    ({ slug, title: slug, city: null, province, deadline, source_type: "pm_job", categoryNames: "[]" });

  it("drops a bid once its closing date has ended there, and not before", async () => {
    at("2027-01-01T05:30:00Z"); // past midnight in Toronto, 9:30 pm on the closing day in Vancouver
    h.bids = [bid("toronto", "Ontario", DAY), bid("vancouver", "British Columbia", DAY), bid("next", "Ontario", "2027-01-01"), bid("ongoing", "Ontario", null)];
    expect((await getOrgBids("fixture-pm"))?.bids.map((b) => b.slug)).toEqual(["vancouver", "next", "ongoing"]);
  });

  it("stays at 20 bids, from one bounded query", async () => {
    at("2026-12-31T17:00:00Z");
    h.bids = Array.from({ length: 40 }, (_, i) => bid(`b${i}`, "Ontario", "2027-02-01"));
    expect((await getOrgBids("fixture-pm"))?.bids).toHaveLength(20);
    const reads = h.sql.filter((q) => q.text.includes("FROM rfp_posts"));
    expect(reads).toHaveLength(1);
    expect(reads[0].text).toContain("LIMIT 40");
  });
});
