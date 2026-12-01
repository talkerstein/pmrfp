import { describe, expect, it } from "vitest";
import type { RfpListItem } from "@/lib/data/types";
import { ALL_REGION, MAX_PICKS, ROLE_IDS, ROLE_KIND, ROLE_SIGNUP, isPersonalized, parsePrefs, serializePrefs, splitMatches } from "@/lib/platform/prefs";
import platformCore from "@/i18n/messages/platformCore";

const tender = (slug: string, categories: string[]): RfpListItem => ({
  slug,
  title: slug,
  summary: null,
  categories,
  regionName: null,
  propertyTypeName: null,
  city: null,
  province: "ON",
  deadline: "2026-12-10",
  isDemo: false,
  photoUrls: [],
  status: "open",
  sourceType: "public_source",
});

describe("platform home-feed preferences", () => {
  it("round-trips a role, trades and a region through the cookie", () => {
    const p = { role: "contractor" as const, picks: ["hvac", "roofing"], region: "ontario" };
    expect(parsePrefs(serializePrefs(p))).toEqual(p);
    expect(parsePrefs(serializePrefs({ role: "exploring", picks: [], region: "" }))).toEqual({ role: "exploring", picks: [], region: "" });
  });

  it("treats a missing, broken or tampered cookie as never asked, and drops bad values", () => {
    expect(parsePrefs(undefined)).toBeNull();
    expect(parsePrefs("not json")).toBeNull();
    expect(parsePrefs(encodeURIComponent(JSON.stringify({ r: "admin", p: [], g: "" })))).toBeNull();
    const dirty = encodeURIComponent(JSON.stringify({ r: "pm", p: ["hvac", "<script>", 7, "hvac", "Roofing"], g: "../etc" }));
    expect(parsePrefs(dirty)).toEqual({ role: "pm", picks: ["hvac"], region: "" });
    const many = encodeURIComponent(JSON.stringify({ r: "pm", p: Array.from({ length: 40 }, (_, i) => `t${i}`), g: ALL_REGION }));
    expect(parsePrefs(many)?.picks).toHaveLength(MAX_PICKS);
  });

  it("matches a feed only with a real role, at least one pick and a region", () => {
    expect(isPersonalized(null)).toBe(false);
    expect(isPersonalized({ role: "exploring", picks: ["hvac"], region: ALL_REGION })).toBe(false);
    expect(isPersonalized({ role: "contractor", picks: [], region: ALL_REGION })).toBe(false);
    expect(isPersonalized({ role: "contractor", picks: ["hvac"], region: "" })).toBe(false);
    expect(isPersonalized({ role: "contractor", picks: ["hvac"], region: ALL_REGION })).toBe(true);
  });

  it("never pads the matches: other tenders are listed separately", () => {
    const a = tender("a", ["HVAC"]);
    const b = tender("b", ["Roofing"]);
    const c = tender("c", ["HVAC"]);
    // c is open in the country but outside the chosen region.
    expect(splitMatches([a, b, c], [a, b], new Set(["HVAC"]))).toEqual({ matches: [a], others: [b, c] });
    expect(splitMatches([a, b], [a, b], new Set(["Plumbing"]))).toEqual({ matches: [], others: [a, b] });
  });

  it("gives every role a side, a sign-up link and copy in each language", () => {
    for (const id of ROLE_IDS) {
      expect(["work", "hire", "intel"]).toContain(ROLE_KIND[id]);
      expect(ROLE_SIGNUP[id].startsWith("/sign-up")).toBe(true);
      for (const lang of ["en", "fr", "es"] as const) {
        expect(platformCore[lang].journey.roles[id].label, `${lang} ${id}`).toBeTruthy();
      }
    }
    expect(platformCore.fr.pro.rows).toHaveLength(platformCore.en.pro.rows.length);
    expect(platformCore.es.pro.rows).toHaveLength(platformCore.en.pro.rows.length);
  });
});
