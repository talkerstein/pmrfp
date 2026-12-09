import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * /api/me tells a page built for everyone who is looking. It answers three
 * yes/no questions about the browser's own account and nothing else, and is
 * never cached.
 */

const getSession = vi.fn();
vi.mock("@/lib/access/access", () => ({ getSession: () => getSession() }));

import { GET } from "@/app/api/me/route";
import { parseMe } from "@/lib/auth/me-client";

afterEach(() => getSession.mockReset());

const session = (over: Record<string, unknown> = {}) => ({
  userId: "11111111-1111-4111-8111-111111111111",
  profile: { id: "11111111-1111-4111-8111-111111111111", email: "owner@example.com", primary_role: "trade", full_name: "A Person" },
  organization: { id: "org-1", name: "Northline Roofing" },
  hasTradeAccess: false,
  ...over,
});

async function ask() {
  const res = await GET();
  return { body: await res.json(), cache: res.headers.get("Cache-Control") };
}

describe("/api/me", () => {
  it("signed out: three noes", async () => {
    getSession.mockResolvedValue(null);
    expect(await ask()).toEqual({ body: { signedIn: false, pro: false, visitor: false }, cache: "private, no-store" });
  });

  it("a free member, a Trade Pro member and a visitor account", async () => {
    getSession.mockResolvedValue(session());
    expect((await ask()).body).toEqual({ signedIn: true, pro: false, visitor: false });
    getSession.mockResolvedValue(session({ hasTradeAccess: true }));
    expect((await ask()).body).toEqual({ signedIn: true, pro: true, visitor: false });
    getSession.mockResolvedValue(session({ profile: { id: "x", primary_role: "visitor" } }));
    expect((await ask()).body).toEqual({ signedIn: true, pro: false, visitor: true });
  });

  it("nothing about the account leaves the server, and it is never cached", async () => {
    getSession.mockResolvedValue(session({ hasTradeAccess: true }));
    const { body, cache } = await ask();
    expect(Object.keys(body).sort()).toEqual(["pro", "signedIn", "visitor"]);
    expect(JSON.stringify(body)).not.toMatch(/owner@example|Northline|1111|org-1|A Person/);
    expect(cache).toBe("private, no-store");
  });

  it("a failed session read answers signed out", async () => {
    getSession.mockRejectedValue(new Error("down"));
    expect((await ask()).body).toEqual({ signedIn: false, pro: false, visitor: false });
  });

  it("the browser side never reads Pro or visitor for a signed-out answer", () => {
    expect(parseMe({ signedIn: false, pro: true, visitor: true })).toEqual({ signedIn: false, pro: false, visitor: false });
    expect(parseMe(null)).toEqual({ signedIn: false, pro: false, visitor: false });
    expect(parseMe({ signedIn: true, pro: true })).toEqual({ signedIn: true, pro: true, visitor: false });
  });
});
