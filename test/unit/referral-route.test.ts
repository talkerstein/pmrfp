import { describe, expect, it } from "vitest";
import { GET } from "@/app/r/[code]/route";
import { config as proxyConfig } from "@/proxy";
import { parseRefCookie } from "@/lib/referrals/rules";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131 Safari/537.36";

function visit(code: string, headers: Record<string, string> = {}) {
  return GET(new Request(`https://pmrfp.com/r/${code}`, { headers: { "user-agent": UA, ...headers } }), { params: Promise.resolve({ code }) });
}

describe("/r/<code>", () => {
  it("sends the visitor to sign-up with the referral tags and remembers the code", async () => {
    const before = Date.now();
    const res = await visit("abcdefgh");
    expect(res.status).toBe(302);
    const to = new URL(res.headers.get("location")!);
    expect(to.pathname).toBe("/sign-up");
    expect(Object.fromEntries(to.searchParams)).toEqual({ utm_source: "member-referral", utm_medium: "referral", utm_campaign: "refer-a-friend" });
    expect(res.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    const cookie = res.headers.get("set-cookie") ?? "";
    expect(cookie).toMatch(/^pmrfp_ref=/);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=lax/i);
    const parsed = parseRefCookie(decodeURIComponent(cookie.split(";")[0].split("=")[1]));
    expect(parsed?.code).toBe("abcdefgh");
    expect(parsed!.at).toBeGreaterThanOrEqual(before);
  });

  it("accepts an upper-case code but sets no cookie for junk, bots or Do-Not-Track", async () => {
    expect((await visit("ABCDEFGH")).headers.get("set-cookie")).toMatch(/pmrfp_ref=abcdefgh\./);
    for (const res of [
      await visit("nope"),
      await visit("abcdefgh", { "user-agent": "Googlebot/2.1" }),
      await visit("abcdefgh", { dnt: "1" }),
      await visit("abcdefgh", { "sec-gpc": "1" }),
    ]) {
      expect(res.status).toBe(302);
      expect(new URL(res.headers.get("location")!).pathname).toBe("/sign-up");
      expect(res.headers.get("set-cookie")).toBeNull();
    }
  });

  it("is skipped by the proxy (no session refresh), while /rfps still goes through it", () => {
    const re = new RegExp(`^${proxyConfig.matcher[0]}$`);
    expect(re.test("/r/abcdefgh")).toBe(false);
    expect(re.test("/rfps")).toBe(true);
    expect(re.test("/refer-a-trade")).toBe(true);
    expect(re.test("/dashboard/refer")).toBe(true);
  });
});
