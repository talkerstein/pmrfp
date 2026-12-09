import { expect, it, vi } from "vitest";

const fixtures = vi.hoisted(() => ({
  board: vi.fn(async () => []),
  build: vi.fn(() => []),
  townPosts: vi.fn(async () => []),
}));
vi.mock("@/lib/data/trade-city", () => ({ listAllRfpsCached: fixtures.board }));
vi.mock("@/lib/data/taxonomy", () => ({ getCategories: async () => [], getRegions: async () => [] }));
vi.mock("@/lib/major-projects/data", () => ({ getMajorProjects: async () => [] }));
vi.mock("@/lib/town-jobs/posts-data", () => ({ getTownPostsSnapshot: fixtures.townPosts }));
vi.mock("@/lib/towns/merge", () => ({ mergeTownsWithDirectory: () => ({ byDirectory: new Map(), unmerged: [] }) }));
vi.mock("../../src/lib/buyers/model", () => ({ DIRECTORY: [], buildBuyerPages: fixtures.build }));

import { loadBuyers } from "../../src/lib/buyers/load";

it("shares a complete buyer-directory build and refreshes town posts on each request", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  try {
    const now = Date.now();
    await Promise.all([loadBuyers(), loadBuyers(), loadBuyers()]);
    await loadBuyers();
    expect(fixtures.board).toHaveBeenCalledTimes(1);
    expect(fixtures.build).toHaveBeenCalledTimes(1);
    expect(fixtures.townPosts).toHaveBeenCalledTimes(4);

    vi.setSystemTime(now + 30_001);
    fixtures.board.mockRejectedValueOnce(new Error("board unavailable"));
    await loadBuyers();
    await loadBuyers();
    expect(fixtures.build).toHaveBeenCalledTimes(3);
    await loadBuyers();
    expect(fixtures.build).toHaveBeenCalledTimes(3);
  } finally {
    vi.useRealTimers();
  }
});
