import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ live: true, service: vi.fn() }));
vi.mock("@/lib/d1/staging-config", async (original) => ({
  ...await original<typeof import("@/lib/d1/staging-config")>(), isVpsLiveCustomerAuth: () => mocks.live,
}));
vi.mock("@/lib/supabase/config", () => ({ isServiceConfigured: () => false }));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: mocks.service }));

/** The live server has no Redis and no Supabase: it counts requests itself. */
describe("request limits on the live server", () => {
  beforeEach(async () => {
    mocks.live = true;
    vi.resetModules();
    vi.useFakeTimers({ now: new Date("2026-12-29T12:00:00Z") });
    for (const name of ["UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN", "KV_REST_API_URL", "KV_REST_API_TOKEN"]) vi.stubEnv(name, "");
    (await import("@/lib/rate-limit")).resetBeaconLimit();
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

  it("lets five messages a minute through per address, then asks to wait", async () => {
    const { checkRateLimitByIp } = await import("@/lib/rate-limit");
    for (let i = 0; i < 5; i++) expect(await checkRateLimitByIp("192.0.2.1", "contact")).toBeNull();
    expect(await checkRateLimitByIp("192.0.2.1", "contact")).toMatchObject({ limit: 5, remaining: 0, reset: Date.now() + 60_000 });
    expect(await checkRateLimitByIp("192.0.2.2", "contact")).toBeNull();
    vi.advanceTimersByTime(60_000);
    expect(await checkRateLimitByIp("192.0.2.1", "contact")).toBeNull();
  });
  it("counts in one place when a page and an API route each load their own copy", async () => {
    const first = await import("@/lib/rate-limit");
    for (let i = 0; i < 5; i++) await first.checkRateLimitByIp("192.0.2.1", "contact");
    vi.resetModules();
    const second = await import("@/lib/rate-limit");
    expect(second).not.toBe(first);
    expect(await second.checkRateLimitByIp("192.0.2.1", "contact")).not.toBeNull();
  });
  it("never limits page and photo reads, or visitors whose address is unknown", async () => {
    const { checkRateLimitByIp } = await import("@/lib/rate-limit");
    for (let i = 0; i < 200; i++) {
      expect(await checkRateLimitByIp("192.0.2.1", "public-read")).toBeNull();
      expect(await checkRateLimitByIp("unknown", "contact")).toBeNull();
    }
  });
  it("still has no limit in development", async () => {
    mocks.live = false;
    const { checkRateLimitByIp } = await import("@/lib/rate-limit");
    for (let i = 0; i < 10; i++) expect(await checkRateLimitByIp("192.0.2.1", "contact")).toBeNull();
  });
});
