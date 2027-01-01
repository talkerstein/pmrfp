import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { getDictionary } from "@/i18n/dictionaries";
import { LOCALES } from "@/i18n/config";
import { projectDescription } from "@/lib/major-projects/meta";

const project = { name: "City Hall roof", status: "approved", estValueCad: 12_000_000, owner: "City of Guelph" } as const;
const en = getDictionary("en").majorProjects;

describe("major project search description", () => {
  it("states status, value and owner when the record has them", () => {
    expect(projectDescription(project, en, "en")).toBe(
      "City Hall roof: approved, $12M. Owner: City of Guelph. How trades get on the bid list, and open work nearby.",
    );
  });

  it("leaves out the owner sentence and the status words when they are missing", () => {
    expect(projectDescription({ ...project, owner: null }, en, "en")).toBe(
      "City Hall roof: approved, $12M. How trades get on the bid list, and open work nearby.",
    );
    expect(projectDescription({ ...project, status: "unknown" }, en, "en")).toBe(
      "City Hall roof: $12M. Owner: City of Guelph. How trades get on the bid list, and open work nearby.",
    );
    expect(projectDescription({ ...project, estValueCad: null, owner: " " }, en, "en")).toBe(
      "City Hall roof: approved. How trades get on the bid list, and open work nearby.",
    );
  });

  it.each(LOCALES)("reads cleanly in %s with nothing but a name", (lang) => {
    const m = getDictionary(lang).majorProjects;
    const text = projectDescription({ name: "X", status: "unknown", estValueCad: null, owner: null }, m, lang);
    expect(text).toMatch(/^X\. \p{Lu}/u);
    expect(text).not.toMatch(/—|\{|\}| {2}/);
    expect(text.toLowerCase()).not.toContain(m.statuses.unknown.toLowerCase());
    expect(projectDescription(project, m, lang)).toContain("City of Guelph. ");
  });
});

describe("major projects list", () => {
  it("links to the council agendas only when that page may be in search", () => {
    const page = readFileSync(resolve(__dirname, "../../src/app/[lang]/(v3)/major-projects/page.tsx"), "utf8");
    expect(page.match(/\/council-agendas/g)).toHaveLength(1);
    expect(page).toMatch(/isAgendaPageIndexable\(agendaItems\) \? \[\{ href: "\/council-agendas"/);
  });
});
