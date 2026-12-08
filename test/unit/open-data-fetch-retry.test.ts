import { afterEach, describe, expect, it, vi } from "vitest";
import { RequestBudget, openDataJson } from "@/lib/open-data/fetch";

// Chicago's data portal answered 500 or 503 to about one request in three on Dec 7, 2026, and the
// same request worked seconds later. A source can ask for a retry on server errors only.
describe("open-data fetch: opt-in retry on server errors", () => {
  afterEach(() => vi.unstubAllGlobals());
  const ok = () => new Response(JSON.stringify([{ n: "1823" }]), { status: 200 });
  const opts = { delayMs: 0, retryDelayMs: 0 };

  it("retries a 503 and returns the data, each attempt counted against the run's cap", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response("busy", { status: 503 })).mockResolvedValueOnce(ok());
    vi.stubGlobal("fetch", fetchMock);
    const budget = new RequestBudget(5);
    expect(await openDataJson(`https://a.example/x?${Math.random()}`, budget, { ...opts, retries: 2 })).toEqual([{ n: "1823" }]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(budget.used).toBe(2);
  });

  it("gives up after its retries", async () => {
    const fetchMock = vi.fn().mockImplementation(async () => new Response("err", { status: 500 }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(openDataJson("https://b.example/x", new RequestBudget(5), { ...opts, retries: 2 })).rejects.toThrow(/HTTP 500/);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("never retries without asking, and never retries a client error", async () => {
    const fetchMock = vi.fn().mockImplementation(async () => new Response("no", { status: 503 }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(openDataJson("https://c.example/x", new RequestBudget(5), opts)).rejects.toThrow(/HTTP 503/);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const notFound = vi.fn().mockImplementation(async () => new Response("no", { status: 404 }));
    vi.stubGlobal("fetch", notFound);
    await expect(openDataJson("https://d.example/x", new RequestBudget(5), { ...opts, retries: 2 })).rejects.toThrow(/HTTP 404/);
    expect(notFound).toHaveBeenCalledTimes(1);
  });
});
