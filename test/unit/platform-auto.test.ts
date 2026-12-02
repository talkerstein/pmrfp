import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { autoScreen } from "@/components/platform/auto/auto-screens";
import { AUTOMATIONS, AUTO_PAGES, AUTO_SCREENS, isAutoScreen } from "@/lib/platform/demo/automations";
import platformAuto from "@/i18n/messages/platformAuto";

const DIR = join(process.cwd(), "src", "components", "platform", "auto");
const sources = readdirSync(DIR).map((f) => readFileSync(join(DIR, f), "utf8"));
const LANGS = ["en", "fr", "es"] as const;

describe("platform redesign: automations store demo", () => {
  it("has the 8 automations and 14 other screens, each with a title in every language", () => {
    expect(AUTOMATIONS).toHaveLength(8);
    expect(AUTO_PAGES).toHaveLength(14);
    expect(new Set(AUTO_SCREENS).size).toBe(22);
    for (const lang of LANGS) {
      expect(platformAuto[lang].detail.items).toHaveLength(8);
      for (const s of AUTO_SCREENS) expect(autoScreen(s, platformAuto[lang])?.title, `${lang} ${s}`).toBeTruthy();
    }
    expect(isAutoScreen("missed-call")).toBe(true);
    expect(isAutoScreen("toString")).toBe(false);
    expect(autoScreen("nope", platformAuto.en)).toBeNull();
  });

  it("shows no price anywhere: the design has none, so none is invented", () => {
    for (const lang of LANGS) {
      const text = JSON.stringify(platformAuto[lang]);
      expect(text, lang).not.toMatch(/\$\s?\d|\d\s?\$/);
      expect(platformAuto[lang].noPrice).toBeTruthy();
      // The one amount on the page is the existing website add-on, filled in from code.
      expect(platformAuto[lang].bundles.foot).toContain("{price}");
    }
    expect(sources.join(" ")).toContain("WEBSITE_MONTHLY_CAD");
  });

  it("is a demo only: no server action, database, fetch, mailer, payment or phone code", () => {
    for (const src of sources) {
      for (const banned of ["use server", "@/lib/supabase", "@/lib/d1", "@/lib/email", "@/lib/ghl", "@/lib/stripe", "@/lib/billing", "fetch(", "<form", "checkoutPath"]) expect(src).not.toContain(banned);
    }
    for (const lang of LANGS) {
      expect(platformAuto[lang].demoNote).toBeTruthy();
      expect(platformAuto[lang].checkout.notYet).toBeTruthy();
      expect(platformAuto[lang].live.demo).toBeTruthy();
    }
  });
});
