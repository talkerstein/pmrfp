import { beforeEach, describe, expect, it, vi } from "vitest";

// The live server path: listings come from the board snapshot, and an archived
// imported tender is read on its own when the tender page asks for it.
const state = vi.hoisted(() => ({
  board: new Map<string, unknown>(),
  archived: vi.fn<(slug: string) => Promise<unknown>>(async () => null),
}));
vi.mock("@/lib/d1/staging-config", () => ({
  isVpsLiveCustomerAuth: () => true,
  isIsolatedD1Staging: () => false,
  isCustomerD1Staging: () => false,
  isHostingerCloudflareStaging: () => false,
  stagingListingSlug: "staging-listing",
}));
vi.mock("@/lib/data/board-snapshot", () => ({
  getBoardIndex: async () => state.board,
  getBoardRows: async () => [...state.board.values()],
}));
vi.mock("@/lib/d1/board-server", () => ({ nativeArchivedTender: state.archived }));
vi.mock("@/lib/data/taxonomy", () => ({
  getTaxonomyRows: async (table: string) =>
    table === "trade_categories" ? [{ id: "00000000-0000-4000-8000-00000000000a", slug: "roofing", name: "Roofing" }]
      : table === "regions" ? [{ id: "00000000-0000-4000-8000-00000000000b", slug: "toronto", name: "Toronto", province: "Ontario", country: "Canada", parent_id: null }]
        : [],
}));

import { getRfpTeaser } from "@/lib/data/rfps";

const row = (slug: string, deadline: string) => ({
  id: "00000000-0000-4000-8000-000000000001", slug, title: "Roof replacement at 12 Main St", summary: null,
  regionId: "00000000-0000-4000-8000-00000000000b", propertyTypeId: null, city: "Toronto", province: "Ontario",
  deadline, isDemo: false, sourceType: "public_source", gcProjectName: null, awardedRfpId: null,
  publishedAt: null, createdAt: null, categoryIds: ["00000000-0000-4000-8000-00000000000a"],
});

describe("getRfpTeaser and archived imported tenders", () => {
  beforeEach(() => {
    state.board = new Map();
    state.archived.mockReset();
    state.archived.mockResolvedValue(null);
  });

  it("is still a 404 for every caller that does not ask for archived tenders", async () => {
    state.archived.mockResolvedValue(row("gone-tor-1", "2026-11-01"));
    expect(await getRfpTeaser("gone-tor-1")).toBeNull();
    expect(state.archived).not.toHaveBeenCalled();
  });

  it("shows an archived tender as closed, even when its deadline is still ahead", async () => {
    state.archived.mockResolvedValue(row("gone-tor-2", "2099-01-01"));
    const teaser = await getRfpTeaser("gone-tor-2", { archived: true });
    expect(teaser).toMatchObject({ slug: "gone-tor-2", status: "closed", categories: ["Roofing"], regionName: "Toronto", province: "Ontario" });
    expect(state.archived).toHaveBeenCalledWith("gone-tor-2");
  });

  it("prefers the board and never reads archived rows for a listing that is on it", async () => {
    state.board.set("open-tor-3", row("open-tor-3", "2099-01-01"));
    expect(await getRfpTeaser("open-tor-3", { archived: true })).toMatchObject({ slug: "open-tor-3", status: "open" });
    expect(state.archived).not.toHaveBeenCalled();
  });

  it("falls back to the old 404 when the archived read fails", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    state.archived.mockRejectedValue(new Error("database unavailable"));
    expect(await getRfpTeaser("gone-tor-4", { archived: true })).toBeNull();
    quiet.mockRestore();
  });
});

describe("who asks for archived tenders", () => {
  it("only the public tender page, its share image, a member's own Bid Room, and the plugin that reads that room", async () => {
    const { readFileSync, readdirSync, statSync } = await import("node:fs");
    const { join } = await import("node:path");
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.tsx?$/.test(name)) files.push(p);
      }
    };
    walk("src");
    const askers = files.filter((f) => /getRfpTeaser\([^)]*archived: true/.test(readFileSync(f, "utf8"))).map((f) => f.split("\\").join("/")).sort();
    expect(askers).toEqual([
      "src/app/[lang]/(v3)/rfps/[slug]/opengraph-image.tsx",
      "src/app/[lang]/(v3)/rfps/[slug]/page.tsx",
      "src/app/[lang]/dashboard/saved-rfps/[slug]/page.tsx",
      "src/lib/assistant/bids.ts",
    ]);
  });
});
