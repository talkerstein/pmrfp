import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const all = vi.fn();
const prepare = vi.fn((sql: string) => ({ sql, all }));
vi.mock("@/lib/d1/http-binding", () => ({ vpsAppDatabase: () => ({ prepare }) }));

import { allReadSince, forgetFeedDates, lastReadOn, publicFeedDates } from "@/lib/feeds/freshness";

const ROWS = [
  { feed: "toronto", last_success_at: "2026-12-31T12:00:09.000Z" },
  { feed: "seao", last_success_at: "2026-12-30T12:00:09.000Z" },
  { feed: "late", last_success_at: "2027-01-01T03:00:00.000Z" },
  { feed: "bad", last_success_at: "never" },
];

describe("publicFeedDates", () => {
  beforeEach(() => {
    vi.stubEnv("PMRFP_VPS_LIVE_AUTH", "enabled");
    vi.useFakeTimers({ now: new Date("2026-12-31T20:00:00Z"), toFake: ["Date"] });
    forgetFeedDates();
    prepare.mockClear();
    all.mockReset().mockResolvedValue({ success: true, results: ROWS });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("asks only for the feed key and its last good run: never errors, notes or counts", async () => {
    await publicFeedDates();
    const sql = prepare.mock.calls[0][0];
    expect(sql).toMatch(/^SELECT feed,last_success_at FROM feed_health/);
    expect(sql).not.toMatch(/error|note|rows_|\*/);
  });

  it("shares one read between many pages for ten minutes", async () => {
    await Promise.all([publicFeedDates(), publicFeedDates(), publicFeedDates()]);
    await publicFeedDates();
    expect(all).toHaveBeenCalledTimes(1);
    vi.setSystemTime(new Date("2026-12-31T20:10:01Z"));
    await publicFeedDates();
    expect(all).toHaveBeenCalledTimes(2);
  });

  it("answers null when the table can't be read, and waits a minute before asking again", async () => {
    all.mockRejectedValue(new Error("no such table: feed_health"));
    expect(await publicFeedDates()).toBeNull();
    expect(await publicFeedDates()).toBeNull();
    expect(all).toHaveBeenCalledTimes(1);
  });

  it("keeps the last known dates when a later read fails", async () => {
    await publicFeedDates();
    all.mockRejectedValue(new Error("down"));
    vi.setSystemTime(new Date("2026-12-31T20:11:00Z"));
    expect((await publicFeedDates())?.get("toronto")).toBe("2026-12-31T12:00:09.000Z");
  });

  it("never touches a database off the live server", async () => {
    vi.stubEnv("PMRFP_VPS_LIVE_AUTH", "");
    expect(await publicFeedDates()).toBeNull();
    expect(prepare).not.toHaveBeenCalled();
  });
});

describe("dates on a page", () => {
  const dates = new Map(ROWS.filter((r) => r.feed !== "bad").map((r) => [r.feed, r.last_success_at]));

  it("uses the Toronto day", () => {
    expect(lastReadOn("late", dates)).toBe("2026-12-31");
  });

  it("gives the oldest date, which is true of every source named", () => {
    expect(allReadSince(["toronto", "seao", "toronto"], dates)).toBe("2026-12-30");
  });

  it("says nothing when one source's date is unknown, or none could be read", () => {
    expect(allReadSince(["toronto", "canadabuys"], dates)).toBeNull();
    expect(allReadSince(["toronto"], null)).toBeNull();
    expect(allReadSince([], dates)).toBeNull();
  });
});
