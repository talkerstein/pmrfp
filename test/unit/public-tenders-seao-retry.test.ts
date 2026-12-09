import { afterEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/cron/public-tenders/route";
import { syncPublicSources } from "@/lib/tenders/sync";
import { runAutoThreads } from "@/lib/forum/auto-threads-server";
import { savedSeaoFiles } from "@/lib/contract-history/sources/seao-files";
import { assertSeaoListFresh } from "@/lib/tenders/seao";

vi.mock("@/lib/tenders/sync", () => ({
  tenderSyncDatabase: () => ({}),
  syncPublicSources: vi.fn(async () => ({ status: 200, body: { matched: { seao: 1 }, failed: [] } })),
}));
vi.mock("@/lib/forum/auto-threads-server", () => ({ runAutoThreads: vi.fn() }));

const request = (query: string, secret?: string) =>
  new Request(`https://pmrfp.com/api/cron/public-tenders?${query}`, {
    headers: secret ? { authorization: `Bearer ${secret}` } : {},
  });

afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
});

describe("SEAO-only public-tender retry", () => {
  it("runs only SEAO and does not change other feed health or run forum automation", async () => {
    vi.stubEnv("CRON_SECRET", "test-secret");
    vi.stubEnv("CANADABUYS_DIRECT_FETCH", "open");
    const response = await GET(request("source=seao&dry=1", "test-secret"));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ matched: { seao: 1 }, failed: [] });
    expect(syncPublicSources).toHaveBeenCalledExactlyOnceWith(
      {},
      [expect.objectContaining({ key: "seao" })],
      expect.objectContaining({ dry: true, off: [], job: "public-tenders" }),
    );
    expect(runAutoThreads).not.toHaveBeenCalled();
  });

  it("does not fall through to a full run for invalid or unauthorized retries", async () => {
    vi.stubEnv("CRON_SECRET", "test-secret");
    expect((await GET(request("source=canadabuys", "test-secret"))).status).toBe(400);
    expect((await GET(request("source=seao", "wrong"))).status).toBe(401);
    vi.stubEnv("CRON_SECRET", "");
    expect((await GET(request("source=seao"))).status).toBe(401);
    expect(syncPublicSources).not.toHaveBeenCalled();
  });

  it("can use the newly published weekly file when the index is inaccessible", () => {
    const newest = savedSeaoFiles().find((file) => file.kind === "hebdo");
    expect(newest?.from).toBeTruthy();
    expect(() => assertSeaoListFresh({ livePage: false, newest: newest?.from ?? null }, "2026-12-08"))
      .not.toThrow();
  });
});
