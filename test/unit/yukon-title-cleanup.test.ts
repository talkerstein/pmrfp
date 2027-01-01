import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A Yukon title stored before its lead-in was cleaned off is refreshed without being
 * logged as the buyer's change; a real edit still is. Run through the real route and
 * its own source list; every feed but Yukon's fails to download here.
 */
const h = vi.hoisted(() => ({ rows: [] as unknown[] }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/forum/auto-threads-server", () => ({ runAutoThreads: async () => ({ ready: true, planned: 0, created: 0, failed: 0 }) }));
vi.mock("@/lib/tenders/seao", async (original) => ({
  ...(await original<typeof import("@/lib/tenders/seao")>()),
  fetchSeaoReleases: async () => { throw new Error("not downloaded in this test"); },
}));
vi.mock("@/lib/tenders/sync", async (original) => {
  const reply = (data: unknown) => {
    const q = { eq: () => q, order: () => q, range: async () => ({ data, error: null }), then: (f: (v: unknown) => unknown) => Promise.resolve({ data, error: null }).then(f) };
    return q;
  };
  return {
    ...(await original<typeof import("@/lib/tenders/sync")>()),
    tenderSyncDatabase: () => ({
      from: (table: string) => ({
        select: () => reply(table === "rfp_posts" ? h.rows : table === "regions" ? [{ id: "yt", slug: "yukon" }] : [{ id: "r", slug: "roofing" }]),
      }),
    }),
  };
});

import { GET } from "@/app/api/cron/public-tenders/route";
import { YUKON_PORTAL_URL } from "@/lib/tenders/yukon";

const LEAD_IN = "The scope of work outlined in this RFB focuses on ";

async function run(description: string, storedTitle: string) {
  h.rows = [{
    id: "y1", slug: "fixture-yk-2026-001", source_url: `${YUKON_PORTAL_URL}#2026-001`, status: "published",
    deadline: "2027-01-20", title: storedTitle, summary: "s", region_id: "yt",
  }];
  const csv = [
    "Project Number,Project Description,Project Status,Project Classification,Closing Date,Published Date,Department",
    `2026-001,"${description}",Open,Construction,2027-01-20,2026-12-01,Fixture Department`,
  ].join("\n");
  vi.stubGlobal("fetch", vi.fn(async (url: unknown) => {
    if (String(url).startsWith("https://yukon.bidsandtenders.ca/")) return new Response(csv);
    throw new Error("not downloaded in this test");
  }));
  const response = await GET(new Request("https://pmrfp.com/api/cron/public-tenders?dry=1", { headers: { authorization: "Bearer test-secret" } }));
  return (await response.json()) as { matched: Record<string, number>; wouldRefresh: number; wouldLogChanges: number };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-31T12:00:00Z"));
  vi.stubEnv("CRON_SECRET", "test-secret");
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("a stored Yukon title", () => {
  it("is cleaned on the next import without logging a change", async () => {
    const body = await run(`${LEAD_IN}roof replacement at the fixture school`, `${LEAD_IN}roof replacement at the fixture school`);
    expect(body).toMatchObject({ matched: { yukon: 1 }, wouldRefresh: 1, wouldLogChanges: 0 });
  });

  it.each([
    ["clean", "Roof replacement at the fixture school"],
    ["not yet clean", `${LEAD_IN}roof replacement at the fixture school`],
  ])("still logs the buyer's own edit when it was %s", async (_name, stored) => {
    const body = await run(`${LEAD_IN}roof repair at the fixture arena`, stored);
    expect(body).toMatchObject({ matched: { yukon: 1 }, wouldRefresh: 1, wouldLogChanges: 1 });
  });

  it.each([
    ["the same notice", "roof replacement", 0],
    ["an edited notice", "roof repair", 1],
  ])("that was cut short with its lead-in still on: %s", async (_name, work, logged) => {
    const long = (what: string) => `${LEAD_IN}${what} at the fixture school and the fixture arena beside it and new insulation drains flashing and ladders for the whole fixture building`;
    const stored = `${long("roof replacement").slice(0, 137).trimEnd()}…`;
    const body = await run(long(work), stored);
    expect(body).toMatchObject({ matched: { yukon: 1 }, wouldRefresh: 1, wouldLogChanges: logged });
  });
});
