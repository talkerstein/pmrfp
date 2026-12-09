import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  session: null as null | { userId: string; profile: { primary_role: string; status: string } },
  queued: [] as (() => unknown)[],
  audits: [] as { action: string; metadata?: Record<string, unknown> }[],
  runs: [] as string[],
  running: false,
}));

vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: (task: () => unknown) => { state.queued.push(task); },
}));
vi.mock("@/lib/access/access", () => ({
  getSession: async () => state.session,
  isAdminRole: (role: string) => role === "admin" || role === "super_admin",
}));
vi.mock("@/lib/audit", () => ({ logAudit: async (entry: { action: string }) => { state.audits.push(entry); } }));
vi.mock("@/lib/feeds/run-now", async (original) => ({
  ...(await original<typeof import("@/lib/feeds/run-now")>()),
  importRunning: () => state.running,
  runImportNow: async (job: string) => { state.runs.push(job); return { job, outcome: "finished", status: 200 }; },
}));

import { POST } from "@/app/api/admin/feeds/run/route";

const admin = { userId: "u1", profile: { primary_role: "admin", status: "active" } };
const post = (body: unknown, origin: string | null = "https://pmrfp.com") =>
  POST(new Request("https://pmrfp.com/api/admin/feeds/run", {
    method: "POST",
    headers: { "content-type": "application/json", ...(origin ? { origin } : {}) },
    body: typeof body === "string" ? body : JSON.stringify(body),
  }));

describe("POST /api/admin/feeds/run", () => {
  beforeEach(() => {
    state.session = admin;
    state.queued = [];
    state.audits = [];
    state.runs = [];
    state.running = false;
    vi.stubEnv("CRON_SECRET", "local-cron-fixture");
    vi.stubEnv("PMRFP_VPS_LIVE_AUTH", "enabled");
  });

  it("starts the import after answering, and writes it to the audit log", async () => {
    const res = await post({ job: "us-tenders" });
    expect(res.status).toBe(202);
    expect(await res.json()).toEqual({ started: "us-tenders" });
    expect(state.runs).toEqual([]);
    expect(state.queued).toHaveLength(1);
    await state.queued[0]();
    expect(state.runs).toEqual(["us-tenders"]);
    expect(state.audits.map((a) => a.action)).toEqual(["feed.run_now"]);
    expect(state.audits[0].metadata).toMatchObject({ job: "us-tenders" });
  });

  it("is for signed-in, active admins only", async () => {
    for (const session of [
      null,
      { userId: "u2", profile: { primary_role: "trade", status: "active" } },
      { userId: "u3", profile: { primary_role: "property_manager", status: "active" } },
      { userId: "u4", profile: { primary_role: "admin", status: "suspended" } },
    ]) {
      state.session = session;
      expect((await post({ job: "us-tenders" })).status, JSON.stringify(session)).toBe(403);
    }
    expect(state.queued).toHaveLength(0);
    expect(state.audits).toHaveLength(0);
  });

  it("refuses a request from another site", async () => {
    expect((await post({ job: "us-tenders" }, "https://evil.example")).status).toBe(403);
    expect((await post({ job: "us-tenders" }, null)).status).toBe(403);
    expect(state.queued).toHaveLength(0);
  });

  it("refuses jobs that are not data imports, and unreadable bodies", async () => {
    for (const body of [{ job: "rfp-alerts" }, { job: "tender-digest" }, { job: 7 }, {}, "not json"]) {
      expect((await post(body)).status, JSON.stringify(body)).toBe(400);
    }
    expect(state.queued).toHaveLength(0);
  });

  it("says so when that import is already running", async () => {
    state.running = true;
    const res = await post({ job: "us-tenders" });
    expect(res.status).toBe(409);
    expect(state.queued).toHaveLength(0);
  });

  it("says so when the server has no cron secret", async () => {
    vi.stubEnv("CRON_SECRET", "");
    expect((await post({ job: "us-tenders" })).status).toBe(503);
    expect(state.queued).toHaveLength(0);
  });
});
