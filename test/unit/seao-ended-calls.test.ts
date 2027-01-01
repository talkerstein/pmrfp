import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { OcdsRelease } from "@/lib/tenders/seao";
import type { ExistingRow } from "@/lib/tenders/sync";

/**
 * A Quebec call the buyer ends before its closing date leaves the board, but only
 * when SEAO's newest release for it says so. Run through the real route: one
 * weekly file (served here, never downloaded), the real importer and a dry-run sync.
 */
const h = vi.hoisted(() => ({
  rows: [] as unknown[],
  list: { from: "page", newest: "20261228" } as { from: "page" | "saved"; newest: string },
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/forum/auto-threads-server", () => ({ runAutoThreads: vi.fn() }));
vi.mock("@/lib/contract-history/sources/seao-files", async (original) => ({
  ...(await original<typeof import("@/lib/contract-history/sources/seao-files")>()),
  resolveSeaoFileList: async () => ({
    from: h.list.from,
    files: [{ name: "week", kind: "hebdo", from: h.list.newest, url: "https://www.donneesquebec.ca/recherche/dataset/fixture/download/week.json" }],
  }),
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
        select: () => reply(table === "rfp_posts" ? h.rows : table === "regions" ? [{ id: "qc", slug: "quebec" }] : [{ id: "r", slug: "roofing" }]),
      }),
    }),
  };
});

import { GET } from "@/app/api/cron/public-tenders/route";
import { resetSeaoPacing, settleSeaoReleases } from "@/lib/tenders/seao";

const notice = (id: string) => `https://seao.gouv.qc.ca/avis-resultat-recherche/consulter?ItemId=${id}`;

/** One release. `bare` is a release that carries a status and nothing else: no closing date, no document. */
function release(id: string, status: string | undefined, date: string, { bare = false } = {}): OcdsRelease {
  return {
    ocid: `ocds-fixture-${id}`,
    date: `${date}T10:00:00-05:00`,
    buyer: { name: "Ville de Fixture" },
    tender: bare ? { id, status } : {
      id, status, title: `Réfection de la toiture ${id}`, procurementMethod: "open", mainProcurementCategory: "works",
      items: [{ description: "C01 - Bâtiments" }],
      tenderPeriod: { startDate: "2026-12-01T00:00:00-05:00", endDate: "2027-01-20T14:00:00-05:00" },
      documents: [{ url: notice(id) }],
    },
  };
}
/** Enough ordinary open calls for the run to count as a good download. */
const week = () => Array.from({ length: 30 }, (_, i) => release(`open${i}`, "active", "2026-12-20"));

const row = (id: string, over: Partial<ExistingRow> = {}): ExistingRow => ({
  id, slug: `toiture-qc-${id}`, title: "t", summary: "s", region_id: "qc", source_url: notice(id), status: "published", deadline: "2027-01-20", ...over,
});

async function run(releases: OcdsRelease[], rows: ExistingRow[], http = 200) {
  h.rows = rows;
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ releases }), { status: http })));
  const response = await GET(new Request("https://pmrfp.com/api/cron/public-tenders?source=seao&dry=1", { headers: { authorization: "Bearer test-secret" } }));
  const body = (await response.json()) as { wouldArchive?: number; archiveSample?: { slug: string }[] };
  return { status: response.status, archived: (body.archiveSample ?? []).map((r) => r.slug), count: body.wouldArchive ?? 0 };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-31T12:00:00Z"));
  vi.stubEnv("CRON_SECRET", "test-secret");
  h.list = { from: "page", newest: "20261228" };
  resetSeaoPacing();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("a SEAO call the buyer ended early", () => {
  it.each(["cancelled", "withdrawn", "unsuccessful", "complete"])("active, then %s: off the board, closing date ahead or not", async (status) => {
    const { archived } = await run([...week(), release("x", "active", "2026-12-10"), release("x", status, "2026-12-29")], [row("x")]);
    expect(archived).toEqual(["toiture-qc-x"]);
  });

  it("counts a newest release that has no closing date and no link of its own", async () => {
    const { archived } = await run([...week(), release("x", "active", "2026-12-10"), release("x", "cancelled", "2026-12-29", { bare: true })], [row("x")]);
    expect(archived).toEqual(["toiture-qc-x"]);
  });

  it("stays when it is only missing from the files", async () => {
    expect(await run(week(), [row("x")])).toMatchObject({ status: 200, archived: [], count: 0 });
  });

  it.each([["an unknown status", "planned"], ["a blank status", ""], ["no status", undefined]])("stays on %s", async (_name, status) => {
    const files = [...week(), release("x", "active", "2026-12-10"), release("x", status, "2026-12-29", { bare: true })];
    expect((await run(files, [row("x")])).count).toBe(0);
    // Still one of the open calls of the run, as before.
    expect(settleSeaoReleases(files).releases.find((r) => r.ocid === "ocds-fixture-x")?.tender?.status).toBe("active");
  });

  it("stays open when the buyer opened it again after cancelling", async () => {
    const { count } = await run([...week(), release("x", "cancelled", "2026-12-10"), release("x", "active", "2026-12-29")], [row("x")]);
    expect(count).toBe(0);
  });

  it("archives only that source's own published calls, never a past contract", async () => {
    const files = [...week(), release("x", "active", "2026-12-10"), release("x", "complete", "2026-12-29")];
    const { archived } = await run(files, [
      row("x"),
      row("x-award", { slug: "toiture-qca-x", source_url: `${notice("x")}#award`, deadline: "2026-12-15" }),
      // Even if an award row ever carried the plain notice URL.
      row("x", { id: "x-award-2", slug: "toiture-qca-x2", deadline: "2026-12-15" }),
      row("x", { id: "x-other", slug: "roof-tor-x" }),
      row("x", { id: "x-gone", slug: "toiture-qc-x-old", status: "archived" }),
    ]);
    expect(archived).toEqual(["toiture-qc-x"]);
  });

  it("keeps every call when most of the open ones are marked ended at once, and still takes down a single one", async () => {
    // Past contracts alone pass the 25-match check, so it says nothing about the open calls.
    const won = Array.from({ length: 30 }, (_, i) => ({
      ...release(`won${i}`, "complete", "2026-12-20"),
      awards: [{ date: "2026-12-15T00:00:00-05:00", suppliers: [{ name: "Toitures Fixture inc." }], value: { amount: 90_000, currency: "CAD" } }],
    }));
    const calls = Array.from({ length: 30 }, (_, i) => `c${i}`);
    const rows = calls.map((id) => row(id));
    const open = calls.map((id) => release(id, "active", "2026-12-10"));
    const flipped = calls.map((id) => release(id, "complete", "2026-12-29"));
    expect(await run([...won, ...open, ...flipped], rows)).toMatchObject({ status: 200, count: 0 });
    // A call whose closing date has passed still leaves, as it always did.
    resetSeaoPacing();
    expect(await run([...won, ...open, ...flipped], [...rows, row("old", { deadline: "2026-12-30" })])).toMatchObject({ archived: ["toiture-qc-old"] });
    resetSeaoPacing();
    expect(await run([...won, ...open, flipped[4]], rows)).toMatchObject({ status: 200, archived: ["toiture-qc-c4"], count: 1 });
  });

  it.each([[10, 12, 10], [11, 22, 11], [12, 22, 0]])("%i ended of %i open calls takes down %i", async (ended, total, down) => {
    const calls = Array.from({ length: total }, (_, i) => `c${i}`);
    const files = [...week(), ...calls.map((id, i) => release(id, i < ended ? "cancelled" : "active", "2026-12-29"))];
    expect((await run(files, calls.map((id) => row(id)))).count).toBe(down);
  });

  it("archives nothing when the download failed, came back short, or the file list is behind", async () => {
    const ended = [release("x", "active", "2026-12-10"), release("x", "cancelled", "2026-12-29")];
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await run([...week(), ...ended], [row("x")], 503)).toMatchObject({ status: 502, count: 0 });
    quiet.mockRestore();
    resetSeaoPacing();
    expect(await run([...week().slice(0, 5), ...ended], [row("x")])).toMatchObject({ status: 200, count: 0 });
    resetSeaoPacing();
    h.list = { from: "saved", newest: "20261214" };
    expect(await run([...week(), ...ended], [row("x")])).toMatchObject({ status: 200, count: 0 });
  });
});
