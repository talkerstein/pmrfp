import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { AD_SCREEN } from "@/components/platform/ads/ads-screens";
import { AD_FORMATS, AD_SCREENS, isAdScreen } from "@/lib/platform/demo/ads";
import platformAds from "@/i18n/messages/platformAds";

const src = readFileSync(join(process.cwd(), "src", "components", "platform", "ads", "ads-screens.tsx"), "utf8");
const LANGS = ["en", "fr", "es"] as const;

describe("platform redesign: advertise with us", () => {
  it("has the 17 screens behind the menu, each with a title in every language", () => {
    expect(AD_SCREENS).toHaveLength(17);
    expect(Object.keys(AD_SCREEN).sort()).toEqual([...AD_SCREENS].sort());
    for (const lang of LANGS) {
      for (const s of AD_SCREENS) expect(AD_SCREEN[s].title(platformAds[lang]), `${lang} ${s}`).toBeTruthy();
      expect(platformAds[lang].formats.items).toHaveLength(AD_FORMATS.length);
    }
    expect(isAdScreen("manager")).toBe(true);
    expect(isAdScreen("constructor")).toBe(false);
  });

  it("only the two real formats are marked live, and they hand off to the live pages", () => {
    expect(AD_FORMATS.filter((f) => f.live).map((f) => f.slug)).toEqual(["slot", "featured"]);
    // Sponsorship slots and prices stay on the live sponsor page; Featured uses the real price and checkout.
    expect(src).toContain('href="/platform/advertise"');
    expect(src).toContain("PRICING.featuredMonthly");
    expect(src).toContain('href="/platform/checkout?plan=featured"');
  });

  it("invents no rate, reach or audience number", () => {
    for (const lang of LANGS) {
      const text = JSON.stringify(platformAds[lang]);
      // The only digits allowed next to a currency sign are none: budgets stay as the design's [$] placeholders.
      expect(text, lang).not.toMatch(/\$\s?\d|\d\s?\$|CAD|USD/);
      expect(platformAds[lang].noRate).toBeTruthy();
      expect(platformAds[lang].featured.price).toContain("{price}");
      expect(platformAds[lang].boost.s4.notYet).toBeTruthy();
      expect(platformAds[lang].boost.done.demo).toBeTruthy();
    }
    // The design's hard-coded media kit numbers are not copied; the page reads live counts.
    expect(src).not.toMatch(/525|1,505/);
  });

  it("books and charges nothing: no server action, database, fetch, mailer or payment code", () => {
    for (const banned of ["use server", "@/lib/supabase", "@/lib/d1", "@/lib/email", "@/lib/ghl", "@/lib/stripe", "@/lib/sponsors", "fetch(", "<form"]) expect(src).not.toContain(banned);
  });
});
