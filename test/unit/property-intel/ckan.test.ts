import { describe, expect, it } from "vitest";
import { CallBudget, CkanError, datastoreSearch, datastoreUrl, type FetchLike } from "@/lib/property-intel/toronto/ckan";

const reply = (body: string, status = 200, type = "application/json"): Awaited<ReturnType<FetchLike>> => ({
  ok: status >= 200 && status < 300,
  status,
  headers: { get: (n: string) => (n.toLowerCase() === "content-type" ? type : null) },
  text: async () => body,
});
const json = (records: unknown[], total: number) => JSON.stringify({ success: true, result: { records, total } });
const q = { resourceId: "r1", filters: { GEO_ID: ["1"] } };

describe("CKAN client: a failure can never look like an empty answer", () => {
  it("rejects the portal's HTML error page", async () => {
    const f: FetchLike = async () => reply("<html><h1>403 Error</h1></html>", 200, "text/html");
    await expect(datastoreSearch(q, { fetchImpl: f })).rejects.toMatchObject({ kind: "not-json" });
  });
  it("rejects success:false and a missing records array", async () => {
    await expect(datastoreSearch(q, { fetchImpl: async () => reply(JSON.stringify({ success: false, error: { message: "bad" } })) })).rejects.toMatchObject({ kind: "not-success" });
    await expect(datastoreSearch(q, { fetchImpl: async () => reply(JSON.stringify({ success: true, result: { total: 3 } })) })).rejects.toMatchObject({ kind: "bad-shape" });
  });
  it("rejects HTTP errors and reports timeouts as timeouts", async () => {
    await expect(datastoreSearch(q, { fetchImpl: async () => reply("oops", 502) })).rejects.toMatchObject({ kind: "http" });
    const slow: FetchLike = async () => {
      const e = new Error("timed out");
      e.name = "TimeoutError";
      throw e;
    };
    await expect(datastoreSearch(q, { fetchImpl: slow })).rejects.toBeInstanceOf(CkanError);
    await expect(datastoreSearch(q, { fetchImpl: slow })).rejects.toMatchObject({ kind: "timeout" });
  });
  it("walks pages until the reported total, sorted by _id", async () => {
    const urls: string[] = [];
    const f: FetchLike = async (url) => {
      urls.push(url);
      const offset = Number(new URL(url).searchParams.get("offset"));
      return reply(json(offset === 0 ? [{ _id: 1 }, { _id: 2 }] : [{ _id: 3 }], 3));
    };
    const r = await datastoreSearch(q, { fetchImpl: f, pageSize: 2 });
    expect(r.records.map((x) => x._id)).toEqual([1, 2, 3]);
    expect(r.truncated).toBe(false);
    expect(r.requests).toBe(2);
    expect(urls.every((u) => new URL(u).searchParams.get("sort") === "_id")).toBe(true);
  });
  it("marks a capped result as truncated, with the true total", async () => {
    const f: FetchLike = async () => reply(json([{ _id: 1 }, { _id: 2 }], 50));
    const r = await datastoreSearch(q, { fetchImpl: f, pageSize: 2, maxRows: 2 });
    expect(r).toMatchObject({ truncated: true, total: 50 });
  });
  it("stops at the per-lookup call budget", async () => {
    const f: FetchLike = async () => reply(json([{ _id: 1 }], 1000));
    await expect(datastoreSearch(q, { fetchImpl: f, pageSize: 1, maxRows: 100, budget: new CallBudget(3) })).rejects.toMatchObject({ kind: "budget" });
  });
  it("encodes filters and field-scoped search as JSON", () => {
    const u = new URL(datastoreUrl({ resourceId: "r", q: { LINEAR_NAME: "st clair" }, filters: { ADDRESS_NUMBER: "2" } }, 0, 10, "https://x.test/api"));
    expect(JSON.parse(u.searchParams.get("q")!)).toEqual({ LINEAR_NAME: "st clair" });
    expect(JSON.parse(u.searchParams.get("filters")!)).toEqual({ ADDRESS_NUMBER: "2" });
  });
});
