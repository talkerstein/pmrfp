import { describe, expect, it } from "vitest";
import { sitemapDate } from "@/lib/seo/sitemap-date";

const NOW = Date.parse("2026-12-04T21:00:00Z");

describe("sitemapDate: a lastmod only from a real date", () => {
  it("reads a day as noon UTC and keeps a full timestamp", () => {
    expect(sitemapDate("2026-11-29", NOW)?.toISOString()).toBe("2026-11-29T12:00:00.000Z");
    expect(sitemapDate("2026-11-29T08:15:00Z", NOW)?.toISOString()).toBe("2026-11-29T08:15:00.000Z");
  });

  it("gives no date for nothing, junk or the future", () => {
    expect(sitemapDate(null, NOW)).toBeUndefined();
    expect(sitemapDate(undefined, NOW)).toBeUndefined();
    expect(sitemapDate("", NOW)).toBeUndefined();
    expect(sitemapDate("not a date", NOW)).toBeUndefined();
    expect(sitemapDate("2027-03-01", NOW)).toBeUndefined();
  });
});
