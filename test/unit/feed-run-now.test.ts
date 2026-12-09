import { beforeEach, describe, expect, it, vi } from "vitest";
import { IMPORT_JOBS } from "@/lib/feeds/schedule";
import { importRunning, runImportNow, runNowUrl } from "@/lib/feeds/run-now";

const ENV = { CRON_SECRET: "local-cron-fixture", PORT: "4323" };

describe("runNowUrl: which jobs an admin may start by hand", () => {
  it("builds the same loopback address the server timer calls", () => {
    expect(runNowUrl("us-tenders", ENV)).toBe("http://127.0.0.1:4323/api/cron/us-tenders");
    expect(runNowUrl("award-history/weekly", ENV)).toBe("http://127.0.0.1:4323/api/cron/award-history/weekly");
    expect(runNowUrl("public-tenders", { CRON_SECRET: "x" })).toBe("http://127.0.0.1:3000/api/cron/public-tenders");
  });

  it("knows every data import", () => {
    for (const job of Object.keys(IMPORT_JOBS)) expect(runNowUrl(job, ENV), job).toContain(`/api/cron/${job}`);
  });

  it("never starts a job that sends email or anything off the import list", () => {
    for (const job of [
      "rfp-alerts", "tender-digest", "weekly-digest", "lifecycle", "lead-alerts", "saved-rfp-alerts", "pm-job-alerts",
      "admin-weekly", "us-tenders/../rfp-alerts", "../cron/rfp-alerts", "us-tenders?dry=1", "US-TENDERS", "", "constructor", "toString",
    ]) {
      expect(runNowUrl(job, ENV), job).toBeNull();
    }
  });

  it("does nothing on a server with no cron secret or a broken port", () => {
    expect(runNowUrl("us-tenders", { PORT: "4323" })).toBeNull();
    expect(runNowUrl("us-tenders", { CRON_SECRET: "  ", PORT: "4323" })).toBeNull();
    expect(runNowUrl("us-tenders", { CRON_SECRET: "x", PORT: "4323@evil.example" })).toBeNull();
  });
});

describe("runImportNow", () => {
  beforeEach(() => vi.restoreAllMocks());

  it("calls the import route with the server's own secret and reports how it ended", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response("{}", { status: 200 }));
    expect(await runImportNow("us-tenders", ENV, fetchImpl)).toEqual({ job: "us-tenders", outcome: "finished", status: 200 });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe("http://127.0.0.1:4323/api/cron/us-tenders");
    expect(init.headers.authorization).toBe("Bearer local-cron-fixture");
    expect(importRunning("us-tenders")).toBe(false);
  });

  it("refuses an unknown job without calling anything", async () => {
    const fetchImpl = vi.fn();
    expect(await runImportNow("rfp-alerts", ENV, fetchImpl)).toEqual({ job: "rfp-alerts", outcome: "refused" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("runs one copy of a job at a time", async () => {
    let finish!: (r: Response) => void;
    const fetchImpl = vi.fn().mockReturnValue(new Promise<Response>((resolve) => { finish = resolve; }));
    const first = runImportNow("sc-tenders", ENV, fetchImpl);
    expect(importRunning("sc-tenders")).toBe(true);
    expect(await runImportNow("sc-tenders", ENV, fetchImpl)).toEqual({ job: "sc-tenders", outcome: "already-running" });
    finish(new Response("{}", { status: 503 }));
    expect(await first).toEqual({ job: "sc-tenders", outcome: "finished", status: 503 });
    expect(importRunning("sc-tenders")).toBe(false);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("frees the job again when the call itself fails", async () => {
    const fetchImpl = vi.fn().mockRejectedValue(new Error("connection refused"));
    expect(await runImportNow("periscope-tenders", ENV, fetchImpl)).toEqual({ job: "periscope-tenders", outcome: "failed" });
    expect(importRunning("periscope-tenders")).toBe(false);
  });
});
