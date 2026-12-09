import { describe, expect, it } from "vitest";
import { getDictionary } from "@/i18n/dictionaries";
import { winnersCopy } from "@/lib/winners-copy";

const LANGS = ["en", "fr", "es"] as const;
const CANADA = /canad/i;

describe("Contract winners wording follows the country switch", () => {
  for (const lang of LANGS) {
    const t = getDictionary(lang).v3Pages.list.winners;

    it(`${lang}: a Canadian visitor keeps the Canadian headline and links`, () => {
      const c = winnersCopy(t, "CA", 40);
      expect(c.h1).toBe(t.h1);
      expect(c.h1).toMatch(CANADA);
      expect(c.sub).toBe(t.sub);
      expect(c.closeEyebrow).toBe(t.closeEyebrow);
      expect(c.canadianLinks).toBe(true);
    });

    it(`${lang}: a U.S. visitor with no U.S. winners is told so, and never shown "Canada" as their headline`, () => {
      const c = winnersCopy(t, "US", 0);
      expect(c.h1).not.toMatch(CANADA);
      expect(c.closeEyebrow).not.toMatch(CANADA);
      expect(c.h1).toBe(t.h1USEmpty);
      expect(c.sub).toBe(t.subUSEmpty);
      expect(c.canadianLinks).toBe(false);
    });

    it(`${lang}: a U.S. visitor with U.S. winners gets the U.S. headline and the normal intro`, () => {
      const c = winnersCopy(t, "US", 12);
      expect(c.h1).toBe(t.h1US);
      expect(c.h1).not.toMatch(CANADA);
      expect(c.sub).toBe(t.sub);
      expect(c.canadianLinks).toBe(false);
    });
  }

  it("the U.S. lines are real text in every language, not copies of the English", () => {
    const [en, fr, es] = LANGS.map((l) => getDictionary(l).v3Pages.list.winners);
    for (const key of ["h1US", "h1USEmpty", "subUSEmpty", "closeEyebrowUS", "seeCanada"] as const) {
      expect(en[key].length).toBeGreaterThan(5);
      expect(fr[key]).not.toBe(en[key]);
      expect(es[key]).not.toBe(en[key]);
    }
  });
});
