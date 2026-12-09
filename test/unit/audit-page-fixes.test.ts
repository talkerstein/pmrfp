import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { alternatesFor } from "@/i18n/metadata";
import { indexedTranslationsOf, translationsOf } from "@/i18n/translated";
import board from "@/i18n/messages/board";
import v3Pages from "@/i18n/messages/v3Pages";
import { insightsUi } from "@/lib/insights/ui-copy";
import { jobsBoardIndexable } from "@/lib/jobs/rules";
import { shownSaving } from "@/lib/pricing/annual";
import { marketMoney } from "@/lib/pricing/money";

/**
 * Dec 8, 2026: fixes from an outside audit of the live site. Public zeros
 * ("0 property-manager RFPs", "0 companies", "Jobs 0", "0 Open jobs today"),
 * an empty "THIS SLOT IS OPEN" placeholder, a saving that did not add up for
 * U.S. visitors, and thin pages left in Google.
 */

const LANGS = ["en", "fr", "es"] as const;
const read = (...p: string[]) => readFileSync(join(process.cwd(), "src", ...p), "utf8");

describe("no public zeros", () => {
  it("/rfps shows the property-manager half of the counter only when there is one", () => {
    const src = read("app", "[lang]", "(v3)", "rfps", "page.tsx");
    expect(src).toContain("{openPmIn(country) > 0 && <>");
  });

  it("/pricing hides a stat that is 0 in the visitor's own country, not only when both countries are 0", () => {
    const src = read("app", "[lang]", "(v3)", "pricing", "page.tsx");
    expect(src).not.toMatch(/winners\.CA \+ winners\.US > 0/);
    expect(src).not.toMatch(/boards\.CA\.open \+ boards\.US\.open > 0/);
    expect(src).not.toMatch(/posted\.CA \+ posted\.US > 0/);
    expect(src).toContain("winners[c] > 0 ?");
    expect(src).toContain("boards[c].open > 0 ?");
    expect(src).toContain("posted[c] > 0 ?");
  });

  it("a list tab with 0 shows no number, and /jobs drops its stats when no job is open", () => {
    expect(read("components", "home-v3", "directory-list.tsx")).toContain('{tabs[k] ? <span className="c">');
    expect(read("app", "[lang]", "(v3)", "jobs", "page.tsx")).toContain("stats={ready && pool.length > 0 ?");
  });
});

describe("the empty Featured placeholder", () => {
  it("no language says the slot is open, and each has the one-line prompt", () => {
    for (const lang of LANGS) {
      const slot = v3Pages[lang].list.slot as Record<string, string>;
      expect(JSON.stringify(slot), lang).not.toMatch(/SLOT IS OPEN|PLACE EST LIBRE|ESPACIO ESTÁ LIBRE/i);
      expect(slot.ring, lang).toBeUndefined();
      expect(slot.line, lang).toBeTruthy();
    }
  });

  it("without a featured company the list shows the line, not a Featured section around an empty box", () => {
    const src = read("components", "home-v3", "directory-list.tsx");
    expect(src).toContain("{p.featured && !p.featured.card && (");
    expect(src).toContain("{p.featured?.card && (");
    expect(src).not.toContain("slot.ring");
  });
});

describe("the annual saving adds up in the visitor's currency", () => {
  it("is exact in CAD", () => {
    expect(shownSaving(marketMoney("CA", 0.7, "en").amount)).toEqual({ yearly: 348, save: 99, perMonth: 21 });
  });

  it("comes from the converted prices a U.S. visitor is shown, not from converting the CAD saving", () => {
    const us = marketMoney("US", 0.7, "en");
    // Shown: $20 a month, $174 a year.
    expect([us.amount(29), us.amount(249)]).toEqual([20, 174]);
    const s = shownSaving(us.amount);
    expect(s.yearly).toBe(240);
    expect(s.save).toBe(66);
    expect(s.yearly - us.amount(249)).toBe(s.save);
    // The old way: $99 converted on its own.
    expect(us.amount(99)).toBe(69);
  });

  it("never shows a negative saving", () => {
    expect(shownSaving((n) => n, { proAnnual: 400, proMonthly: 29 }).save).toBe(0);
  });

  it("the pricing cards use it", () => {
    const src = read("components", "v3-pages", "pricing-plans.tsx");
    expect(src).toContain("shownSaving(m.amount)");
    expect(src).not.toContain("PRICING.proMonthly * 12");
  });
});

describe("the awarded tab of the board", () => {
  it("has its own title in every language, with no open count", () => {
    for (const lang of LANGS) {
      const t = board[lang].meta.titleAwarded;
      expect(t, lang).toBeTruthy();
      expect(t, lang).not.toMatch(/\{n\}|open|ouvert|abiert/i);
    }
    expect(read("app", "[lang]", "(v3)", "rfps", "page.tsx")).toContain('filters.view === "awarded" ? t.titleAwarded');
  });
});

describe("/jobs in search", () => {
  it("is indexable only with an open job and no filter", () => {
    expect(jobsBoardIndexable(0)).toBe(false);
    expect(jobsBoardIndexable(3)).toBe(true);
    expect(jobsBoardIndexable(3, { country: "us" })).toBe(true);
    expect(jobsBoardIndexable(3, { page: "1" })).toBe(true);
    for (const p of [{ trade: "roofing" }, { region: "toronto" }, { type: "full_time" }, { page: "2" }]) expect(jobsBoardIndexable(3, p), JSON.stringify(p)).toBe(false);
  });

  it("the page and the sitemap both follow that rule", () => {
    expect(read("app", "[lang]", "(v3)", "jobs", "page.tsx")).toContain("jobsBoardIndexable(open, sp) ? {} : { robots: { index: false, follow: true } }");
    const sitemap = read("app", "sitemap.ts");
    expect(sitemap).not.toContain('{ path: "/jobs"');
    expect(sitemap).toContain("if (openJobs.length > 0) entries.push({ url: `${base}/jobs`");
  });
});

describe("market insight pages in other languages", () => {
  const US = "/insights/electrical/us-massachusetts";
  const ON = "/insights/general-contracting/ontario";
  const QC = "/insights/snow-removal/quebec";

  it("keeps French for Quebec only, and no Spanish copy, for Google", () => {
    for (const path of [US, ON, QC]) expect(translationsOf(path), path).toEqual(["fr", "es"]);
    expect(indexedTranslationsOf(US)).toEqual([]);
    expect(indexedTranslationsOf(ON)).toEqual([]);
    expect(indexedTranslationsOf(QC)).toEqual(["fr"]);
  });

  it("points the other copies at the English page", () => {
    for (const lang of LANGS) expect(alternatesFor(lang, US), lang).toEqual({ canonical: US });
    expect(alternatesFor("es", QC)).toEqual({ canonical: QC });
    expect(alternatesFor("fr", QC).canonical).toBe(`/fr${QC}`);
  });

  it("leaves the insights hub translated", () => {
    expect(indexedTranslationsOf("/insights")).toEqual(["fr", "es"]);
  });
});

describe("the market page's search snippet", () => {
  it("never prints a zero count", () => {
    for (const lang of LANGS) {
      const d = insightsUi(lang).market.metaDesc;
      expect(d("Roofing", "Ontario", 0, 0), lang).not.toMatch(/\b0\b/);
      expect(d("Roofing", "Ontario", null, 0), lang).not.toMatch(/\b0\b/);
      expect(d("Roofing", "Ontario", 0, 4), lang).toMatch(/^4 /);
      expect(d("Roofing", "Ontario", 12, 0), lang).toMatch(/^12 /);
      expect(d("Roofing", "Ontario", 12, 4), lang).toMatch(/^12 .* 4 /);
    }
  });

  it("says one tender and one award in the singular", () => {
    expect(insightsUi("en").market.metaDesc("Roofing", "Ontario", 1, 1)).toMatch(/^1 new tender and 1 award for/);
  });
});
