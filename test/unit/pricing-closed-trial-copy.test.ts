import { describe, expect, it } from "vitest";
import v3Pages from "@/i18n/messages/v3Pages";

/**
 * While trials are closed (trialsOpen() is false on the live server), /pricing
 * shows `plans.trialOff` twice. Until Dec 11, 2026 it read "The free 14-day
 * trial isn't open yet", which advertised a trial no one could start. The
 * line now only says joining is free; it must not mention a trial in any language.
 */
describe("/pricing note while trials are closed", () => {
  for (const lang of ["en", "fr", "es"] as const) {
    it(`${lang}: says nothing about a trial`, () => {
      const note = v3Pages[lang].pricing.plans.trialOff;
      expect(note).not.toMatch(/trial|essai|prueba|14/i);
      expect(note.length).toBeGreaterThan(10);
    });
  }
});
