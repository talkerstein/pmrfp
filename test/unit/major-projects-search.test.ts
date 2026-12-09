import { describe, expect, it } from "vitest";
import { parseProjectQuery, searchProjects, withoutPart } from "@/lib/major-projects/search";
import { pageWindow } from "@/components/home-v3/page-window";
import type { MajorProject } from "@/lib/major-projects/data";

// Rishon, Dec 8 2026, on /major-projects (504 page buttons): "looks retarded; add a better,
// more elegant, intelligent search engine."

const base: Omit<MajorProject, "id" | "slug" | "name"> = {
  source: "test", description: null, category: "other", owner: null, city: null, province: null, regionId: null,
  estValueCad: null, size: null, status: "proposed", statusRaw: null, statusDate: null, timeline: null, tradesNeeded: [],
  sources: [], license: "", evidence: null, caveats: null, firstSeen: "2026-01-01", lastSeen: "2026-12-01", stale: false,
  staleSince: null, statusChangedAt: null, updatedAt: "2026-12-01", hasGc: false, hasBidRoute: false, sourceUpdated: null, linkGroup: null,
} as Omit<MajorProject, "id" | "slug" | "name">;
const p = (id: string, x: Partial<MajorProject>): MajorProject => ({ ...base, id, slug: id, name: id, ...x }) as MajorProject;

const ROWS = [
  p("a", { name: "Etobicoke General Hospital Patient Tower", city: "Toronto", province: "Ontario", category: "institutional", estValueCad: 850e6, status: "under_construction", owner: "William Osler Health System" }),
  p("b", { name: "Peter Lougheed Centre redevelopment", city: "Calgary", province: "Alberta", category: "institutional", estValueCad: 1.2e9, status: "approved", description: "New acute care and medical centre wing" }),
  p("c", { name: "Ottawa LRT Stage 2", city: "Ottawa", province: "Ontario", category: "infrastructure", estValueCad: 4.6e9, status: "under_construction" }),
  p("d", { name: "Hospital Road water main", city: "Sudbury", province: "Ontario", category: "infrastructure", estValueCad: 4e6, status: "proposed" }),
  p("e", { name: "Montréal data centre campus", city: "Montréal", province: "Quebec", category: "data_centre", estValueCad: 300e6, status: "proposed" }),
  p("f", { name: "Riverside condominium towers", city: "Toronto", province: "Ontario", category: "multi_residential", estValueCad: 120e6, status: "approved" }),
];

describe("reading a plain-language search", () => {
  it("pulls out a province, a status and a value, and keeps the rest as words", () => {
    const q = parseProjectQuery("hospital Ontario under construction over $100M");
    expect(q).toMatchObject({ province: "Ontario", status: "under_construction", minValue: 100e6, terms: ["hospital"] });
  });

  it("reads value shapes: 1b+, >50m, 250 million, $2 billion", () => {
    expect(parseProjectQuery("1b+").minValue).toBe(1e9);
    expect(parseProjectQuery(">50m").minValue).toBe(50e6);
    expect(parseProjectQuery("over 250 million").minValue).toBe(250e6);
    expect(parseProjectQuery("above $2 billion").minValue).toBe(2e9);
  });

  it("knows province codes and accents, but not the word 'on'", () => {
    expect(parseProjectQuery("bc transit").province).toBe("British Columbia");
    expect(parseProjectQuery("québec").province).toBe("Quebec");
    expect(parseProjectQuery("projects on hold").province).toBeNull();
    expect(parseProjectQuery("projects on hold").status).toBe("on_hold");
  });

  it("reads French and Spanish too: hôpital, plus de 100 M$, en construction, Colombie-Britannique", () => {
    expect(parseProjectQuery("hôpital Ontario plus de 100 M$ en construction")).toMatchObject({ province: "Ontario", status: "under_construction", minValue: 100e6, terms: ["hospital"] });
    expect(parseProjectQuery("Colombie-Britannique approuvé").province).toBe("British Columbia");
    expect(parseProjectQuery("Colombie-Britannique approuvé").status).toBe("approved");
    expect(parseProjectQuery("escuela más de 2 mil millones").minValue).toBe(2e9);
    expect(parseProjectQuery("escuela más de 2 mil millones").terms).toEqual(["school"]);
  });

  it("a removable part comes back out of the query text", () => {
    expect(withoutPart("hospital Ontario over $100M", "province")).toBe("hospital over $100M");
    expect(withoutPart("hospital Ontario over $100M", "value")).toBe("hospital Ontario");
  });
});

describe("searching projects", () => {
  // Dec 8 live check: "Montréal logements" found 0, though Quebec titles say "352 logements à Montréal".
  it("a French or Spanish word still finds titles written in that language", () => {
    const quebec = [
      p("q1", { name: "Immeuble Angus, 352 logements à Montréal", city: "Montréal", province: "Quebec", status: "approved" }),
      p("q2", { name: "Hôpital de Lachine, complexe hospitalier", city: "Montréal", province: "Quebec", status: "approved" }),
    ];
    expect(searchProjects(quebec, parseProjectQuery("logements")).map((r) => r.id)).toEqual(["q1"]);
    expect(searchProjects(quebec, parseProjectQuery("housing")).map((r) => r.id)).toEqual(["q1"]);
    expect(searchProjects(quebec, parseProjectQuery("condo")).map((r) => r.id)).toEqual(["q1"]);
  });

  it("finds a hospital by meaning (health, medical), not only the exact word, best match first", () => {
    const hits = searchProjects(ROWS, parseProjectQuery("hospital")).map((r) => r.id);
    expect(hits[0]).toBe("a"); // "Hospital" in the name
    expect(hits).toContain("b"); // "medical centre" in the description
    expect(hits).toContain("d"); // the word, in a name
    expect(hits).not.toContain("c");
  });

  it("applies what it read: Ontario, under construction, over $100M", () => {
    expect(searchProjects(ROWS, parseProjectQuery("Ontario under construction over $100M")).map((r) => r.id).sort()).toEqual(["a", "c"]);
  });

  it("ignores accents and plurals: 'montreal data centers' finds the Montréal data centre", () => {
    expect(searchProjects(ROWS, parseProjectQuery("montreal data centers")).map((r) => r.id)).toEqual(["e"]);
  });

  it("every word must match somewhere", () => {
    expect(searchProjects(ROWS, parseProjectQuery("toronto condo")).map((r) => r.id)).toEqual(["f"]);
    expect(searchProjects(ROWS, parseProjectQuery("toronto airport")).map((r) => r.id)).toEqual([]);
  });

  it("an owner name matches", () => {
    expect(searchProjects(ROWS, parseProjectQuery("osler")).map((r) => r.id)).toEqual(["a"]);
  });
});

describe("the page list", () => {
  it("shows the first, the last and the pages around the current one, never 504 buttons", () => {
    expect(pageWindow(1, 504)).toEqual([1, 2, 3, null, 504]);
    expect(pageWindow(250, 504)).toEqual([1, null, 249, 250, 251, null, 504]);
    expect(pageWindow(504, 504)).toEqual([1, null, 502, 503, 504]);
    expect(pageWindow(3, 6)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(pageWindow(1, 1)).toEqual([1]);
  });
});

describe("the example searches under the box", () => {
  it("every example, in every language, is read as more than plain words", async () => {
    const { default: copy } = await import("@/i18n/messages/majorProjects");
    for (const lang of ["en", "fr", "es"] as const) {
      for (const ex of (copy as unknown as Record<string, { list: { search: { examples: string[] } } }>)[lang].list.search.examples) {
        const q = parseProjectQuery(ex);
        const understood = [q.province, q.status, q.minValue].filter((x) => x != null).length;
        expect(understood, `${lang}: ${ex}`).toBeGreaterThan(0);
        expect(q.terms.every((t) => !/^(de|en|plus|ma|more)$/.test(t)), `${lang}: ${ex} -> ${q.terms}`).toBe(true);
      }
    }
  });
});
