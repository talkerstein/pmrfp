import { describe, expect, it } from "vitest";
import { badgeHtml, badgeImageUrl, badgeLinkUrl, badgeMarkdown, badgeTextLink, type BadgeSnippetInput } from "@/lib/badge/snippet";

/**
 * The copy-paste badge code (/badge, /dashboard/badge, the dashboard card and
 * the badge emails all use these): one visible link to the company's own
 * profile, the company's name as alt / anchor, the badge UTMs, nothing hidden.
 */
const base = "https://pmrfp.com";
const input = (over: Partial<BadgeSnippetInput> = {}): BadgeSnippetInput => ({
  kind: "listed",
  base,
  slug: "northline-roofing",
  pageUrl: `${base}/directory/northline-roofing`,
  name: "Northline Roofing",
  ...over,
});
const count = (s: string, re: RegExp) => (s.match(re) ?? []).length;

describe("badge HTML", () => {
  it("light: one link to the profile with the badge UTMs, the company name as alt", () => {
    const html = badgeHtml(input());
    expect(count(html, /<a\s/g)).toBe(1);
    expect(count(html, /href=/g)).toBe(1);
    expect(html).toContain('href="https://pmrfp.com/directory/northline-roofing?utm_source=badge&amp;utm_medium=referral&amp;utm_campaign=northline-roofing"');
    expect(html).toContain('src="https://pmrfp.com/api/badge/northline-roofing"');
    expect(html).toContain('alt="Northline Roofing"');
    expect(html).toContain('rel="noopener"');
    expect(html).toContain('width="214" height="54"');
  });

  it("dark: the same link, the dark image", () => {
    const light = badgeHtml(input());
    const dark = badgeHtml(input({ theme: "dark" }));
    expect(dark).toContain('src="https://pmrfp.com/api/badge/northline-roofing?theme=dark"');
    expect(dark.match(/href="[^"]+"/)?.[0]).toBe(light.match(/href="[^"]+"/)?.[0]);
    expect(dark).toContain('alt="Northline Roofing"');
  });

  it("never hides anything or adds keyword anchors", () => {
    for (const theme of ["light", "dark"] as const) {
      const html = badgeHtml(input({ theme }));
      expect(html).not.toMatch(/display\s*:\s*none|visibility\s*:\s*hidden|width="1"|height="1"/i);
      expect(html).not.toMatch(/nofollow|sponsored/);
      expect(html).not.toMatch(/Find us on PMRFP/);
    }
  });

  it("escapes the company name in the alt and the anchor", () => {
    const name = `Smith & "Sons" <Paving>`;
    expect(badgeHtml(input({ name }))).toContain('alt="Smith &amp; &quot;Sons&quot; &lt;Paving&gt;"');
    expect(badgeTextLink(input({ name }))).toContain(">Smith &amp; \"Sons\" &lt;Paving&gt;</a>");
  });

  it("the text link and Markdown carry the same link and name", () => {
    const link = badgeLinkUrl(`${base}/directory/northline-roofing`, "northline-roofing");
    expect(badgeTextLink(input())).toBe(`<a href="${link.replace(/&/g, "&amp;")}" target="_blank" rel="noopener">Northline Roofing</a>`);
    expect(badgeMarkdown(input({ theme: "dark" }))).toBe(`[![Northline Roofing](${base}/api/badge/northline-roofing?theme=dark)](${link})`);
  });

  it("French profile link keeps its path; the listed image has no language", () => {
    const fr = input({ pageUrl: `${base}/fr/directory/northline-roofing`, lang: "fr" });
    expect(badgeHtml(fr)).toContain('href="https://pmrfp.com/fr/directory/northline-roofing?utm_source=badge');
    expect(badgeImageUrl(fr)).toBe(`${base}/api/badge/northline-roofing`);
  });
});
