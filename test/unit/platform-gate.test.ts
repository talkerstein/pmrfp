import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { MEMBER_ONLY, PLATFORM_MORE, PLATFORM_NAV, VISITOR_ROWS, visitorCut } from "@/lib/platform/nav";
import { roleFromAccount } from "@/lib/platform/prefs";
import { frenchLast } from "@/lib/platform/feed";
import platformGate from "@/i18n/messages/platformGate";
import type { RfpListItem } from "@/lib/data/types";

const read = (...p: string[]) => readFileSync(join(process.cwd(), "src", ...p), "utf8");
const LANGS = ["en", "fr", "es"] as const;

describe("platform: preview for visitors, full platform behind a free account", () => {
  it("cuts a visitor's list at the preview and holds the rest back; members get the page's limit", () => {
    expect(visitorCut(40, 20, false)).toEqual({ shown: VISITOR_ROWS, held: 40 - VISITOR_ROWS });
    expect(visitorCut(3, 20, false)).toEqual({ shown: 3, held: 0 });
    expect(visitorCut(40, 20, true)).toEqual({ shown: 20, held: 0 });
    expect(visitorCut(0, 20, false)).toEqual({ shown: 0, held: 0 });
  });

  it("never asks a member what they are: the side comes from the account", () => {
    expect(roleFromAccount("trade")).toBe("contractor");
    expect(roleFromAccount("property_manager")).toBe("pm");
    expect(roleFromAccount("public_buyer")).toBe("pm");
    expect(roleFromAccount("real_estate_agent")).toBe("realestate");
    expect(roleFromAccount("supplier")).toBe("supplier");
    expect(roleFromAccount("admin")).toBe("exploring");
    expect(roleFromAccount(null)).toBe("exploring");
    const home = read("app", "[lang]", "platform", "page.tsx");
    // The role pop-up opens only when asked for, and never for a signed-out visitor.
    expect(home).toContain('const showJourney = setup === "role" || setup === "tailor";');
    expect(home).not.toContain("!prefs ||");
    expect(home).not.toContain("viewingAs");
    expect(home.indexOf("if (!session)")).toBeLessThan(home.indexOf("showJourney"));
  });

  it("puts the sign-up wall on every list a visitor can browse", () => {
    for (const page of ["search", "directory", "winners", "buyers", "projects"]) {
      const src = read("app", "[lang]", "platform", page, "page.tsx");
      expect(src, page).toContain("visitorCut(");
      expect(src, page).toContain("<MemberWall held={cut.held} />");
    }
    expect(read("components", "platform", "visitor-home.tsx")).toContain("<MemberWall");
  });

  it("shows the whole platform in one menu, with member pages marked", () => {
    const hrefs = PLATFORM_MORE.flatMap((g) => g.items.map((i) => i.href));
    expect(new Set(hrefs).size).toBe(hrefs.length);
    // No "Coming soon" group: sample-data previews are not in the public menu.
    expect(PLATFORM_MORE.map((g) => g.group)).toEqual(["market", "business"]);
    expect(hrefs).not.toContain("/platform/automations");
    expect(hrefs).not.toContain("/platform/ads");
    const all = [...Object.values(PLATFORM_NAV).flat().map((i) => i.href), ...hrefs];
    for (const href of MEMBER_ONLY) expect(all, href).toContain(href);
    for (const lang of LANGS) {
      const nav = platformGate[lang].nav;
      for (const g of PLATFORM_MORE) {
        expect(nav.groups[g.group]).toBeTruthy();
        for (const i of g.items) expect(nav[i.key], `${lang} ${i.key}`).toBeTruthy();
      }
    }
  });

  it("writes no number or price into the copy: counts come from live data", () => {
    for (const lang of LANGS) {
      const text = JSON.stringify(platformGate[lang]).replace(/"[A-Za-z0-9]+":/g, "");
      expect(text, lang).not.toMatch(/\d/);
      expect(platformGate[lang].home.tiles).toHaveLength(6);
    }
  });

  it("keeps French notices after the rest on English pages, and hides none", () => {
    const rows = [{ slug: "a-qc-1" }, { slug: "b-on-2" }, { slug: "c-qca-3" }, { slug: "d-bc-4" }] as RfpListItem[];
    expect(frenchLast(rows, "en").map((r) => r.slug)).toEqual(["b-on-2", "d-bc-4", "a-qc-1", "c-qca-3"]);
    expect(frenchLast(rows, "fr")).toBe(rows);
  });
});
