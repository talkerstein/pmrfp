import { existsSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";

/**
 * deploy/vps/member-logos-2026-12-08.sql reconnects member logos that are
 * already in public/logos to listings that lost them on the live database.
 * It must only fill an empty logo, and every path it sets must exist.
 */
const SQL = readFileSync("deploy/vps/member-logos-2026-12-08.sql", "utf8");
const SLUGS = [
  "brickstone-construction", "orbit-landscaping", "pelican-painters", "riaboy-mechanical", "smart-choice-windows-and-doors", "waterworks-plumbing",
  "bsd-renovations", "imperial-windows-and-doors", "baths-only", "blueprint-cabinets-bwjl", "wepower-electric-inc-glyk",
];

function db(rows: Array<[string, string | null]>) {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("create table organizations (slug text primary key, logo_url text, updated_at text)");
  const insert = sqlite.prepare("insert into organizations (slug, logo_url, updated_at) values (?, ?, 'before')");
  for (const [slug, logo] of rows) insert.run(slug, logo);
  return sqlite;
}

const logoOf = (sqlite: DatabaseSync, slug: string) =>
  (sqlite.prepare("select logo_url, updated_at from organizations where slug = ?").get(slug) as { logo_url: string | null; updated_at: string });

describe("member logo reconnect SQL", () => {
  it("every logo it sets is a file in public/logos", () => {
    const paths = [...SQL.matchAll(/'(\/logos\/[^']+)'/g)].map((m) => m[1]);
    expect(paths).toHaveLength(SLUGS.length);
    for (const p of paths) {
      expect(existsSync(`public${p}`), p).toBe(true);
      // A real PNG, so the image resizer and every browser can read it.
      expect(readFileSync(`public${p}`).subarray(0, 8).toString("hex"), p).toBe("89504e470d0a1a0a");
    }
  });

  it("the closing check lists every listing it changes", () => {
    const check = SQL.slice(SQL.lastIndexOf("select slug, logo_url"));
    for (const slug of SLUGS) expect(check, slug).toContain(`'${slug}'`);
  });

  it("fills an empty logo (null or blank) for each listing", () => {
    const sqlite = db(SLUGS.map((s, i) => [s, i === 0 ? "  " : null]));
    sqlite.exec(SQL);
    for (const slug of SLUGS) {
      const row = logoOf(sqlite, slug);
      expect(row.logo_url).toBe(`/logos/${slug}.png`);
      expect(row.updated_at).not.toBe("before");
    }
  });

  it("never replaces a logo a member already has", () => {
    const own = "/api/company-media/034a0213-3ca6-4025-a530-79f15137ddd5";
    const sqlite = db([["pelican-painters", own], ["orbit-landscaping", null]]);
    sqlite.exec(SQL);
    expect(logoOf(sqlite, "pelican-painters")).toEqual({ logo_url: own, updated_at: "before" });
    expect(logoOf(sqlite, "orbit-landscaping").logo_url).toBe("/logos/orbit-landscaping.png");
  });

  it("touches no other listing and is safe to run twice", () => {
    const sqlite = db([["someone-else", null], ["riaboy-mechanical", null]]);
    sqlite.exec(SQL);
    const first = logoOf(sqlite, "riaboy-mechanical");
    sqlite.exec(SQL);
    expect(logoOf(sqlite, "riaboy-mechanical")).toEqual(first);
    expect(logoOf(sqlite, "someone-else")).toEqual({ logo_url: null, updated_at: "before" });
  });
});
