import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { getDictionary } from "@/i18n/dictionaries";
import { FOOTER_COLUMNS, FOOTER_TRADES } from "@/lib/site-footer-links";
import { MEMBER_ONLY } from "@/lib/platform/nav";

const APP = join(process.cwd(), "src", "app", "[lang]");
const groups = ["", ...readdirSync(APP).filter((d) => d.startsWith("("))];
/** A page.tsx answers this path, directly or through one [slug] folder. */
function hasPage(path: string): boolean {
  const parts = path.split("/").filter(Boolean);
  return groups.some((g) => {
    const dir = join(APP, g);
    if (existsSync(join(dir, ...parts, "page.tsx"))) return true;
    const parent = join(dir, ...parts.slice(0, -1));
    return parts.length > 1 && existsSync(parent) && readdirSync(parent).some((d) => /^\[[^.]+\]$/.test(d) && existsSync(join(parent, d, "page.tsx")));
  });
}

describe("the site footer", () => {
  const links = FOOTER_COLUMNS.flatMap((c) => c.links);

  it("only links to pages that exist, never to a members-only preview", () => {
    for (const l of links) {
      const path = l.href.split(/[?#]/)[0];
      expect(hasPage(path), l.href).toBe(true);
      expect(MEMBER_ONLY.has(path), l.href).toBe(false);
    }
    expect(hasPage("/no-such-page")).toBe(false);
    for (const t of FOOTER_TRADES) expect(hasPage(`/trades/${t.slug}`)).toBe(true);
  });

  it("keeps every page the footer linked to before", () => {
    const before = ["/rfps", "/directory", "/contract-winners", "/gc-hub", "/jobs", "/marketplace", "/forum", "/for-trades", "/for-property-managers", "/rfp-writer", "/vendor-insurance-tracker", "/contract-renewal-calendar", "/sign-up?role=landlord", "/for/condo-boards", "/for/real-estate", "/for/suppliers", "/for/builders", "/for-agencies", "/reports/contract-winners", "/reports/public-building-contracts", "/resources/contractor-directories", "/bid-comparison", "/after-hours-vendor-roster", "/permit-history", "/about", "/advertise", "/spotlight", "/contact", "/terms", "/privacy", "/corrections", "/forum/rules"];
    const now = new Set(links.map((l) => l.href));
    for (const h of before) expect(now.has(h), h).toBe(true);
  });

  it("has no link twice in a column and a label for each in all three languages", () => {
    for (const c of FOOTER_COLUMNS) expect(new Set(c.links.map((l) => l.href)).size).toBe(c.links.length);
    for (const lang of ["en", "fr", "es"] as const) {
      const t = getDictionary(lang).homeV3.footer;
      for (const l of links) expect(t[l.label], `${lang} ${l.label}`).toBeTruthy();
      expect(JSON.stringify(t)).not.toContain("\u2014");
    }
  });

  it("is the one footer the v3 pages and the new home both use", () => {
    expect(readFileSync(join(process.cwd(), "src/components/home-v3/chrome.tsx"), "utf8")).toContain("<GlobalFooter t={t.footer} lang={lang} />");
    expect(readFileSync(join(APP, "(home)", "home-v2", "page.tsx"), "utf8")).toContain("footer={<GlobalFooter");
    // the Featured link lands on that plan
    expect(readFileSync(join(APP, "(v3)", "pricing", "page.tsx"), "utf8")).toContain('id="featured"');
  });
});
