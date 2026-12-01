import { describe, expect, it } from "vitest";
import { shouldReopen, syncPublicSources, type Candidate, type ExistingRow, type Source } from "./sync";
import type { TenderInsert } from "./canadabuys";

// On 2026-11-30 the live board showed 3 of SEAO's 243 open calls: the rest
// were archived by earlier runs and the sync skipped archived rows forever.
const TODAY = "2026-11-30";
const row = (slug: string, status: string, url: string): ExistingRow => ({
  id: slug, slug, title: "t", region_id: null, source_url: url, status, deadline: "2026-12-10", summary: "s",
});
const open: Pick<Source, "history"> = {};

describe("shouldReopen", () => {
  it("re-publishes an archived row its open feed lists again", () => {
    const r = row("toit-qc-1", "archived", "https://seao/1");
    expect(shouldReopen(r, [r], open, "2026-12-10", TODAY)).toBe(true);
  });
  it("leaves published, closed and history rows alone", () => {
    const r = row("toit-qc-1", "archived", "https://seao/1");
    expect(shouldReopen(row("a-qc-1", "published", "u"), [], open, "2026-12-10", TODAY)).toBe(false);
    expect(shouldReopen(row("a-qc-1", "rejected", "u"), [], open, "2026-12-10", TODAY)).toBe(false);
    expect(shouldReopen(r, [r], { history: true }, "2026-12-10", TODAY)).toBe(false);
  });
  it("never re-publishes past its closing date or without one", () => {
    const r = row("toit-qc-1", "archived", "https://seao/1");
    expect(shouldReopen(r, [r], open, "2026-11-29", TODAY)).toBe(false);
    expect(shouldReopen(r, [r], open, null, TODAY)).toBe(false);
    expect(shouldReopen(r, [r], open, TODAY, TODAY)).toBe(true);
  });
  it("never makes a duplicate when the notice is already published", () => {
    const r = row("toit-qc-1", "archived", "https://seao/1");
    expect(shouldReopen(r, [r, row("toit-qc-2", "published", "https://seao/1")], open, "2026-12-10", TODAY)).toBe(false);
  });
});

describe("syncPublicSources reopen", () => {
  function fakeDb(rows: ExistingRow[]) {
    const result = (data: unknown) => {
      const q = { eq: () => q, order: () => q, range: () => Promise.resolve({ data, error: null }), then: (f: (v: unknown) => unknown) => Promise.resolve({ data, error: null }).then(f) };
      return q;
    };
    return {
      from: (table: string) => ({
        select: () => table === "rfp_posts" ? result(rows)
          : table === "regions" ? result([{ id: "qc", slug: "quebec" }, { id: "ca", slug: "canada" }])
          : result([{ id: "r", slug: "roofing" }]),
      }),
    } as unknown as Parameters<typeof syncPublicSources>[0];
  }
  const candidate = (slug: string, url: string, deadline: string): Candidate => ({
    insert: { slug, title: "t", summary: "s", source_url: url, deadline } as TenderInsert,
    categories: ["roofing"],
    regionSlug: "quebec",
  });

  it("dry run reports archived open calls as reopened, not inserted", async () => {
    const db = fakeDb([
      row("toit-qc-1", "archived", "https://seao/1"), // still open → back on the board
      row("old-qc-2", "archived", "https://seao/2"), // closed yesterday → stays archived
      row("live-qc-3", "published", "https://seao/3"),
    ]);
    const src: Source = {
      key: "seao",
      minMatchesToArchive: 1,
      collect: async () => [
        candidate("toit-qc-1", "https://seao/1", "2026-12-10"),
        candidate("old-qc-2", "https://seao/2", "2026-11-29"),
        candidate("live-qc-3", "https://seao/3", "2026-12-10"),
        candidate("new-qc-4", "https://seao/4", "2026-12-12"),
      ],
    };
    const { body } = await syncPublicSources(db, [src], { today: TODAY, dry: true });
    expect(body).toMatchObject({ dry: true, wouldInsert: 1, wouldReopen: 1, wouldArchive: 0 });
  });
});
