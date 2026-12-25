import { describe, expect, it } from "vitest";
import { badgeEligible, cameFromBadge, checkKitRequest, claimDetail, KIT_MAX_BYTES, parseClaimBody, parseVisitBody } from "@/lib/badge/kit";

const headers = (h: Record<string, string>) => new Headers(h);
const req = (h: Record<string, string> = {}, over: { method?: string; url?: string } = {}) => ({
  method: over.method ?? "POST",
  url: over.url ?? "http://localhost:3000/api/badge-kit/claim",
  headers: headers({ "sec-fetch-site": "same-origin", "user-agent": "Mozilla/5.0", ...h }),
});

describe("who can get a badge", () => {
  it("approved, public, real companies only", () => {
    expect(badgeEligible({ slug: "acme-paving", profile_status: "approved", is_demo: false, status: "active" })).toBe(true);
    expect(badgeEligible({ slug: "acme-paving", profile_status: "approved", is_demo: 0 })).toBe(true);
    expect(badgeEligible({ slug: "acme-paving", profile_status: "pending_review", is_demo: false })).toBe(false);
    expect(badgeEligible({ slug: "acme-paving", profile_status: "draft", is_demo: false })).toBe(false);
    expect(badgeEligible({ slug: "acme-paving", profile_status: "approved", is_demo: true })).toBe(false);
    expect(badgeEligible({ slug: "acme-paving", profile_status: "approved", is_demo: 1 })).toBe(false);
    expect(badgeEligible({ slug: "acme-paving", profile_status: "approved", status: "suspended" })).toBe(false);
    expect(badgeEligible({ slug: null, profile_status: "approved" })).toBe(false);
    expect(badgeEligible({ slug: "Bad Slug", profile_status: "approved" })).toBe(false);
    expect(badgeEligible(null)).toBe(false);
  });
});

describe("badge visits", () => {
  it("only a page opened from the badge link counts", () => {
    expect(cameFromBadge("?utm_source=badge&utm_medium=referral&utm_campaign=acme")).toBe(true);
    expect(cameFromBadge("?utm_source=newsletter")).toBe(false);
    expect(cameFromBadge("")).toBe(false);
    expect(cameFromBadge(null)).toBe(false);
  });

  it("the visit body is one valid slug", () => {
    expect(parseVisitBody(JSON.stringify({ slug: "acme-paving" }))).toBe("acme-paving");
    expect(parseVisitBody(JSON.stringify({ slug: "../admin" }))).toBeNull();
    expect(parseVisitBody(JSON.stringify({ slug: "a".repeat(121) }))).toBeNull();
    expect(parseVisitBody(JSON.stringify({ slug: 7 }))).toBeNull();
    expect(parseVisitBody("not json")).toBeNull();
    expect(parseVisitBody(JSON.stringify(["acme"]))).toBeNull();
  });
});

describe("badge claims", () => {
  it("theme required, platform one of the tabs or none", () => {
    expect(parseClaimBody(JSON.stringify({ theme: "dark", platform: "shopify" }))).toEqual({ theme: "dark", platform: "shopify" });
    expect(parseClaimBody(JSON.stringify({ theme: "light", platform: null }))).toEqual({ theme: "light", platform: null });
    expect(parseClaimBody(JSON.stringify({ theme: "light" }))).toEqual({ theme: "light", platform: null });
    expect(parseClaimBody(JSON.stringify({ theme: "neon", platform: "wix" }))).toBeNull();
    expect(parseClaimBody(JSON.stringify({ theme: "light", platform: "myspace" }))).toBeNull();
    expect(parseClaimBody(JSON.stringify({ theme: "light", pad: "x".repeat(KIT_MAX_BYTES) }))).toBeNull();
  });

  it("detail is <theme>:<platform>", () => {
    expect(claimDetail("dark", "squarespace")).toBe("dark:squarespace");
    expect(claimDetail("light", null)).toBe("light:none");
  });
});

describe("request guard", () => {
  it("a same-origin browser POST passes", () => {
    expect(checkKitRequest(req())).toEqual({ ok: true });
  });

  it("refuses other methods, big bodies, other sites and bots", () => {
    expect(checkKitRequest(req({}, { method: "GET" }))).toMatchObject({ ok: false, status: 405 });
    expect(checkKitRequest(req({ "content-length": String(KIT_MAX_BYTES + 1) }))).toMatchObject({ ok: false, status: 413 });
    expect(checkKitRequest(req({ "sec-fetch-site": "cross-site" }))).toMatchObject({ ok: false, status: 403, reason: "cross_site" });
    expect(checkKitRequest(req({ "user-agent": "Googlebot/2.1" }))).toMatchObject({ ok: false, status: 403, reason: "bot" });
  });

  it("Do-Not-Track and Global Privacy Control: accepted, not counted", () => {
    expect(checkKitRequest(req({ dnt: "1" }))).toMatchObject({ ok: false, status: 204, reason: "opted_out" });
    expect(checkKitRequest(req({ "sec-gpc": "1" }))).toMatchObject({ ok: false, status: 204, reason: "opted_out" });
  });

  it("without Sec-Fetch-Site: Origin must match the site (the public site on the live server)", () => {
    const noFetchSite = (origin: string | null, liveOrigin?: string) => {
      const h: Record<string, string> = { "user-agent": "Mozilla/5.0" };
      if (origin) h.origin = origin;
      return checkKitRequest({ method: "POST", url: "http://127.0.0.1:3000/api/badge-kit/claim", headers: headers(h) }, { liveOrigin });
    };
    expect(noFetchSite("http://127.0.0.1:3000")).toEqual({ ok: true });
    expect(noFetchSite("https://evil.example")).toMatchObject({ ok: false, reason: "cross_site" });
    expect(noFetchSite(null)).toMatchObject({ ok: false, reason: "cross_site" });
    expect(noFetchSite("https://pmrfp.com", "https://pmrfp.com")).toEqual({ ok: true });
    expect(noFetchSite("http://127.0.0.1:3000", "https://pmrfp.com")).toMatchObject({ ok: false, reason: "cross_site" });
  });
});
