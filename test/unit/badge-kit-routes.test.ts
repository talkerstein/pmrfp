import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * /api/badge-kit/claim and /api/badge-kit/visit: the two badge counters.
 * A claim needs a signed-in, active member of an approved public company; a
 * visit needs an approved public company and records no user. Both answer
 * with no body, count after the response, and never count a refused request.
 */

const getSession = vi.fn();
const recordGrowthEvent = vi.fn();
const getBadgeInfo = vi.fn();
const pending: (() => unknown)[] = [];

vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (fn: () => unknown) => pending.push(fn) }));
vi.mock("@/lib/access/access", () => ({ getSession: () => getSession() }));
vi.mock("@/lib/growth/member-tables", () => ({ recordGrowthEvent: (e: unknown) => recordGrowthEvent(e) }));
vi.mock("@/lib/badge/data", () => ({ getBadgeInfo: (s: string) => getBadgeInfo(s) }));
vi.mock("@/lib/d1/staging-config", () => ({ isVpsLiveCustomerAuth: () => false }));
vi.mock("@/lib/rate-limit", () => ({
  checkBeaconLimit: async () => null,
  requestIp: () => "203.0.113.9",
  rateLimitResponse: () => new Response(null, { status: 429 }),
}));

import { POST as claim } from "@/app/api/badge-kit/claim/route";
import { POST as visit } from "@/app/api/badge-kit/visit/route";

const flush = async () => {
  while (pending.length) await pending.shift()!();
};

const post = (path: string, body: unknown, h: Record<string, string> = {}) =>
  new Request(`http://localhost:3000${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", "sec-fetch-site": "same-origin", "user-agent": "Mozilla/5.0", ...h },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

const ORG = { id: "org-1", name: "Northline Roofing", slug: "northline-roofing", profile_status: "approved", is_demo: false, status: "active" };
const member = (over: { org?: Record<string, unknown> | null; status?: string } = {}) => ({
  userId: "user-1",
  profile: { id: "user-1", email: "owner@example.com", primary_role: "trade", status: over.status ?? "active" },
  organization: over.org === undefined ? ORG : over.org,
});

beforeEach(() => {
  getSession.mockResolvedValue(member());
  getBadgeInfo.mockResolvedValue({ found: true, slug: "northline-roofing", name: "Northline Roofing", orgId: "org-1" });
  recordGrowthEvent.mockResolvedValue(true);
});
afterEach(() => {
  pending.length = 0;
  vi.clearAllMocks();
});

describe("POST /api/badge-kit/claim", () => {
  it("a member copying their badge: one badge_claim with theme and platform", async () => {
    const res = await claim(post("/api/badge-kit/claim", { theme: "dark", platform: "shopify" }));
    expect(res.status).toBe(204);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    await flush();
    expect(recordGrowthEvent).toHaveBeenCalledWith({ kind: "badge_claim", userId: "user-1", organizationId: "org-1", detail: "dark:shopify" });
  });

  it("refuses a post from another site", async () => {
    expect((await claim(post("/api/badge-kit/claim", { theme: "light" }, { "sec-fetch-site": "cross-site" }))).status).toBe(403);
    await flush();
    expect(recordGrowthEvent).not.toHaveBeenCalled();
  });

  it("refuses the signed out, members without a company and suspended accounts", async () => {
    getSession.mockResolvedValueOnce(null);
    expect((await claim(post("/api/badge-kit/claim", { theme: "light" }))).status).toBe(403);
    getSession.mockResolvedValueOnce(member({ org: null }));
    expect((await claim(post("/api/badge-kit/claim", { theme: "light" }))).status).toBe(403);
    getSession.mockResolvedValueOnce(member({ status: "suspended" }));
    expect((await claim(post("/api/badge-kit/claim", { theme: "light" }))).status).toBe(403);
    await flush();
    expect(recordGrowthEvent).not.toHaveBeenCalled();
  });

  it("refuses a company whose listing isn't approved and public", async () => {
    for (const org of [{ ...ORG, profile_status: "pending_review" }, { ...ORG, is_demo: true }, { ...ORG, slug: null }]) {
      getSession.mockResolvedValueOnce(member({ org }));
      expect((await claim(post("/api/badge-kit/claim", { theme: "light" }))).status).toBe(403);
    }
    await flush();
    expect(recordGrowthEvent).not.toHaveBeenCalled();
  });

  it("refuses a body that isn't a claim", async () => {
    expect((await claim(post("/api/badge-kit/claim", { theme: "neon" }))).status).toBe(400);
    expect((await claim(post("/api/badge-kit/claim", "{"))).status).toBe(400);
    await flush();
    expect(recordGrowthEvent).not.toHaveBeenCalled();
  });

  it("Do-Not-Track: answered, not counted", async () => {
    expect((await claim(post("/api/badge-kit/claim", { theme: "light" }, { dnt: "1" }))).status).toBe(204);
    await flush();
    expect(recordGrowthEvent).not.toHaveBeenCalled();
  });
});

describe("POST /api/badge-kit/visit", () => {
  it("a profile opened from a badge: one badge_visit for that company, no user", async () => {
    const res = await visit(post("/api/badge-kit/visit", { slug: "northline-roofing" }));
    expect(res.status).toBe(204);
    await flush();
    expect(getBadgeInfo).toHaveBeenCalledWith("northline-roofing");
    expect(recordGrowthEvent).toHaveBeenCalledWith({ kind: "badge_visit", organizationId: "org-1" });
    expect(getSession).not.toHaveBeenCalled();
  });

  it("an unknown or unapproved company: nothing counted", async () => {
    getBadgeInfo.mockResolvedValueOnce({ found: false, slug: "ghost-co", name: "PMRFP", orgId: null });
    expect((await visit(post("/api/badge-kit/visit", { slug: "ghost-co" }))).status).toBe(204);
    await flush();
    expect(recordGrowthEvent).not.toHaveBeenCalled();
  });

  it("refuses bad slugs, bots and other sites", async () => {
    expect((await visit(post("/api/badge-kit/visit", { slug: "../etc" }))).status).toBe(400);
    expect((await visit(post("/api/badge-kit/visit", { slug: "northline-roofing" }, { "user-agent": "AhrefsBot/7.0" }))).status).toBe(403);
    expect((await visit(post("/api/badge-kit/visit", { slug: "northline-roofing" }, { "sec-fetch-site": "cross-site" }))).status).toBe(403);
    await flush();
    expect(getBadgeInfo).not.toHaveBeenCalled();
    expect(recordGrowthEvent).not.toHaveBeenCalled();
  });

  it("Global Privacy Control: answered, not counted", async () => {
    expect((await visit(post("/api/badge-kit/visit", { slug: "northline-roofing" }, { "sec-gpc": "1" }))).status).toBe(204);
    await flush();
    expect(recordGrowthEvent).not.toHaveBeenCalled();
  });
});
