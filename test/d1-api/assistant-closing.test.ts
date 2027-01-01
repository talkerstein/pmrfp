import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { D1Binding } from "@/lib/d1/contracts";
import { binding, boardRows, newWorld, PRO, taxonomy, type World } from "./assistant-world";

/** What the plugin says about a job on its closing evening: open until the day ends where the job is, like the board and the Bid Room. */
const h = vi.hoisted(() => ({ w: null as unknown as World, db: null as unknown as D1Binding }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn, revalidatePath: vi.fn(), revalidateTag: vi.fn() }));
vi.mock("@/lib/d1/http-binding", async (original) => ({ ...(await original<object>()), vpsAppDatabase: () => h.db }));
vi.mock("@/lib/data/rfps", async (original) => ({ ...(await original<object>()), listRfps: async () => [...h.w.board.values()], getRfpTeaser: async (slug: string) => h.w.board.get(slug) ?? null }));
vi.mock("@/lib/data/board-snapshot", async (original) => ({ ...(await original<object>()), getBoardRows: async () => boardRows(h.w), getBoardIndex: async () => new Map(boardRows(h.w).map((r) => [r.slug, r])) }));
vi.mock("@/lib/data/taxonomy", async (original) => ({ ...(await original<object>()), getTaxonomyRows: async (table: string) => taxonomy(table) }));
vi.mock("@/lib/data/award-intel", async (original) => ({ ...(await original<object>()), getAwardIndex: async () => [] }));
vi.mock("@/lib/open-data/load", async (original) => ({ ...(await original<object>()), loadOpenDataAwardRows: async () => [] }));
vi.mock("@/lib/data/price-benchmarks-load", async (original) => ({ ...(await original<object>()), loadBenchmarkData: async () => ({ awards: [], today: "2026-12-31" }) }));
vi.mock("@/lib/buyers/load", async (original) => ({ ...(await original<object>()), loadBuyers: async () => ({ pages: [], categories: [] }) }));

import { findJobs, getBidRoom, listMyBids, saveJob } from "@/lib/assistant/bids";
import type { Caller } from "@/lib/assistant/gate";
import { readCustomerSession } from "../../workers/d1-api/customer-session";

const WEST = "victoria-roof", EAST = "toronto-roof";
let caller: Caller;

beforeEach(async () => {
  vi.stubEnv("PMRFP_VPS_LIVE_AUTH", "enabled");
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-01-01T05:30:00Z")); // 12:30 am in Toronto, 9:30 pm on December 31 in Victoria
  h.w = newWorld();
  h.db = binding(h.w.app);
  h.w.job(301, WEST, { province: "British Columbia", city: "Victoria", deadline: "2026-12-31" });
  h.w.job(302, EAST, { deadline: "2026-12-31" });
  caller = { db: h.db, member: (await readCustomerSession(h.db, PRO)) as Caller["member"], connection: {} as Caller["connection"] };
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); h.w.app.close(); h.w.auth.close(); });

describe("the plugin on a closing evening", () => {
  it("My bids: the western job closes today, the eastern one is over", async () => {
    h.w.save(PRO, 301);
    h.w.save(PRO, 302);
    const { bids } = await listMyBids(caller, { include_finished: true });
    expect(bids.map((b) => [b.job, b.group, b.days_left, b.closed, b.closes])).toEqual([[WEST, "working", 0, undefined, "2026-12-31"], [EAST, "finished", null, true, "2026-12-31"]]);
  });

  it("the Bid Room says the same", async () => {
    h.w.save(PRO, 301);
    h.w.save(PRO, 302);
    expect(await getBidRoom(caller, { job: WEST })).toMatchObject({ closed: false, days_left: 0, closes: "2026-12-31" });
    expect(await getBidRoom(caller, { job: EAST })).toMatchObject({ closed: true, days_left: null, closes: "2026-12-31" });
  });

  it("gives no closing date for a western job that was taken down before its day was over", async () => {
    const early = "victoria-lobby";
    h.w.job(303, early, { province: "British Columbia", city: "Victoria", deadline: "2026-12-31", source_type: "property_manager_direct" });
    h.w.save(PRO, 303);
    h.w.run("UPDATE rfp_posts SET status='expired' WHERE slug=?", early);
    expect((await listMyBids(caller, { include_finished: true })).bids).toMatchObject([{ job: early, closed: true, closes: null }]);
    expect(await getBidRoom(caller, { job: early })).toMatchObject({ closed: true, closes: null });
  });

  it("finds and saves the western job only", async () => {
    expect(await findJobs(caller, {})).toMatchObject({ matching: 1, jobs: [{ job: WEST, days_left: 0 }] });
    expect(await saveJob(caller, { job: WEST })).toMatchObject({ job: WEST, days_left: 0 });
    await expect(saveJob(caller, { job: EAST })).rejects.toThrow("That job is closed");
  });
});
