import { readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { sanitizePath } from "@/lib/attribution/cookie";
import { parseBeacon } from "@/lib/tracking/beacon";
import { hasLinkKey, withoutLinkKey } from "@/lib/tracking/privacy";
import { marketView, type RawReport } from "@/lib/tracking/report";

/**
 * A page opened from a private link counts like any other, under its address
 * without the key, and loads no Google Analytics or Clarity.
 */
const KEY = "k3yThatOpens_the-Page09";

/** Every page and route of the app with a [token] in its address, as the browser shows it. */
const addresses = readdirSync("src/app", { recursive: true, encoding: "utf8" })
  .map((f) => f.replaceAll("\\", "/"))
  .filter((f) => /\[token\].*(?:page|route)\.tsx?$/.test(f) && !f.startsWith("api/"))
  .map((f) => "/" + f.split("/").slice(0, -1).filter((s) => s !== "[lang]" && !s.startsWith("(")).join("/").replace("[token]", KEY).replace(/\[[^\]]+\]/g, "some-job"));

describe("the key of a private link is never kept", () => {
  it("finds the private pages", () => {
    expect(addresses.length).toBeGreaterThanOrEqual(8);
    expect(addresses).toContain(`/shared/${KEY}`);
    expect(addresses).toContain(`/witness/some-job/${KEY}`);
  });

  it.each(addresses)("%s", (address) => {
    for (const path of [address, `/fr${address}`, `/es${address}`]) {
      expect(sanitizePath(path)).toBe(path.replace(KEY, "-"));
      expect(sanitizePath(`https://pmrfp.com${path}`)).toBe("");
      expect(hasLinkKey(path)).toBe(true);
    }
    const read = parseBeacon(JSON.stringify({ v: 1, items: [{ t: "pv", p: address }, { t: "ev", e: "upgrade_clicked", p: address }] }));
    expect(JSON.stringify(read)).not.toContain(KEY);
  });

  it("leaves every other address alone", () => {
    for (const path of ["/", "/shared", "/shared/", "/reviews", "/rfps/shared-roof-ab12", "/directory/review", "/fr/quote-check", "/bid-sheet/9f1c", "/on-call"]) {
      expect(withoutLinkKey(path)).toBe(path);
      expect(hasLinkKey(path)).toBe(false);
    }
  });

  it("the report lists them the same way, added up", () => {
    const raw = {
      from: "2026-12-01", to: "2026-12-28", daily: [], top_referrers: [], signups: [], accounts: { total: 0, without_row: 0 }, events: [], steps: [],
      top_pages: [
        { market: "CA", path: "/rfps", views: 9 },
        { market: "CA", path: `/shared/${KEY}`, views: 6 },
        { market: "CA", path: "/shared/another", views: 5 },
      ],
    } as unknown as RawReport;
    expect(marketView(raw, "CA").topPages).toEqual([{ path: "/shared/-", views: 11 }, { path: "/rfps", views: 9 }]);
  });
});
