import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { getVerticalFor } from "@/lib/seo/verticals.fr";
import { getCompetitorFor } from "@/lib/seo/competitors.fr";
import { MARKETS } from "@/lib/markets";
import { PRICING } from "@/lib/site";
import { PLAN_MATRIX } from "@/lib/pricing/plan-matrix";
import v3Pages from "@/i18n/messages/v3Pages";
import seo from "@/i18n/messages/seo";

/**
 * Jan 1, 2027: /for/tradesmen sold "your $249/yr listing" although a listing is
 * free, llms.txt told AI assistants the same, /pricing said U.S. prices follow
 * "today's exchange rate" although they are fixed, and "Get roofing RFPs by
 * email" on trade and city pages opened the paid sign-up without saying so.
 */

const LANGS = ["en", "fr", "es"] as const;
const FREE = { en: /free/i, fr: /gratuit/i, es: /gratis/i };

it("a directory listing is free, so the pages below must say so", () => {
  expect(PLAN_MATRIX.find((r) => r.id === "listing")!.value.free).toBe(1);
});

describe("/for/tradesmen", () => {
  for (const lang of LANGS) {
    it(`${lang}: the listing is free and the price belongs to Trade Pro`, () => {
      const v = getVerticalFor("tradesmen", lang)!;
      expect(v.cta.label).toMatch(FREE[lang]);
      expect(v.cta.label).not.toMatch(/\d/);
      expect(v.positioning).toMatch(FREE[lang]);
      const texts = [v.positioning, v.metaDescription, ...v.valueProps.map((p) => `${p.title} ${p.desc}`), ...v.faqs.map((f) => f.a)];
      const priced = texts.filter((s) => s.includes(String(PRICING.proAnnual)));
      expect(priced.length).toBeGreaterThan(0);
      for (const s of priced) expect(s).toMatch(/Trade Pro/);
    });
  }
});

describe("other pages that tie being found to a price", () => {
  for (const lang of LANGS) {
    it(`${lang}: VendorPM and HomeStars comparisons, the trade pages and /for/suppliers say the listing is free`, () => {
      const answer = (slug: string, about: RegExp) => getCompetitorFor(slug, lang)!.faqs.find((f) => about.test(f.a) && f.a.includes("249"))!.a;
      for (const text of [
        answer("vendorpm", /VendorPM/),
        answer("homestars", /PMRFP/),
        seo[lang].trade.cta.description,
        getVerticalFor("suppliers", lang)!.metaDescription,
      ]) expect(text).toMatch(FREE[lang]);
      expect(JSON.stringify(getVerticalFor("suppliers", lang))).not.toMatch(/flat annual pricing|tarif annuel fixe|tarifa anual fija/i);
    });
  }
});

describe("llms.txt", () => {
  const text = readFileSync(join(process.cwd(), "public", "llms.txt"), "utf8");
  it("says the listing is free and only Trade Pro is paid", () => {
    expect(text).not.toMatch(/pay an annual or monthly membership to get listed/i);
    expect(text).toMatch(/listed in the vendor directory free/i);
    expect(text).toContain(`Trade Pro is $${PRICING.proAnnual}/yr or $${PRICING.proMonthly}/mo`);
  });
});

describe("/pricing: can U.S. companies pay", () => {
  for (const lang of LANGS) {
    it(`${lang}: gives the fixed U.S. prices, no exchange rate`, () => {
      const faq = JSON.stringify(v3Pages[lang].pricing);
      expect(faq).not.toMatch(/exchange rate|taux du jour|taux de change|tipo de cambio/i);
      const { proAnnual, proMonthly } = MARKETS.US.pricing;
      const money = (n: number) => (lang === "fr" ? `${n} $ US` : `US$${n}`);
      expect(faq).toContain(money(proAnnual));
      expect(faq).toContain(money(proMonthly));
    });
  }
});

describe("the email button on trade and city pages", () => {
  for (const lang of LANGS) {
    it(`${lang}: says it is Trade Pro and what that costs`, () => {
      const t = seo[lang].tradeCity;
      expect(t.byEmail).toMatch(/Trade Pro/);
      expect(t.byEmailPrice).toContain("{annual}");
      expect(t.byEmailPrice).toContain("{monthly}");
      expect(t.byEmailPrice).toContain("{currency}");
    });
  }

  it("the page prints that price line", () => {
    const page = readFileSync(join(process.cwd(), "src/app/[lang]/(marketing)/trades/[category]/[city]/page.tsx"), "utf8");
    expect(page).toMatch(/fmt\(t\.byEmailPrice, \{ annual: PRICING\.proAnnual, monthly: PRICING\.proMonthly, currency: place\.country === "US" \? "USD" : "CAD" \}\)/);
  });
});
