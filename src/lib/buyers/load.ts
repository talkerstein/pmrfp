import { cache } from "react";
import { createSingleFlight } from "@/lib/concurrency";
import { listAllRfpsCached } from "@/lib/data/trade-city";
import { getCategories, getRegions, type CategoryOption } from "@/lib/data/taxonomy";
import { getMajorProjects } from "@/lib/major-projects/data";
import { buyerRefs, intelAwards } from "@/lib/intel/model";
import { allTowns } from "@/lib/towns/data";
import { mergeTownsWithDirectory, type TownMerge } from "@/lib/towns/merge";
import { getTownPostsSnapshot } from "@/lib/town-jobs/posts-data";
import { mergeTownPosts } from "@/lib/town-jobs/merge";
import { todayToronto } from "@/lib/town-jobs/rules";
import { DIRECTORY, buildBuyerPages, type BuyerPage } from "./model";

export interface BuyerData {
  pages: BuyerPage[];
  categories: CategoryOption[];
}

let merged: TownMerge | null = null;
const shareBuild = createSingleFlight();
const BUYER_SNAPSHOT_MS = 30_000;
let buyerSnapshot: { data: BuyerData; expiresAt: number } | undefined;

/** Statistics Canada's municipalities merged with the directory: both static, so once per server process. */
export function townMerge(): TownMerge {
  merged ??= mergeTownsWithDirectory(allTowns(), DIRECTORY);
  return merged;
}

/**
 * Buyer directory pages over the shared snapshots: the board snapshot
 * (lib/data/board-snapshot via listAllRfpsCached) and the major-projects
 * snapshot (lib/major-projects/data). No queries of their own (DB-load
 * rules, PR #136). The expensive directory build is shared across requests. Board awards
 * only, never the Intel-only award history, so public counts come from
 * public notices. Every source failing alone degrades to an empty list
 * (a missing major_projects table means "no projects", not an error).
 *
 * Every Canadian municipality has a page (lib/towns): the directory entry
 * when the research covers it, else a town page from the 2021 Census.
 */
async function buildBuyerSnapshot(): Promise<BuyerData> {
  if (buyerSnapshot && buyerSnapshot.expiresAt > Date.now()) return buyerSnapshot.data;

  const input = await Promise.allSettled([listAllRfpsCached(), getRegions(), getCategories(), getMajorProjects()] as const);
  const [boardResult, regionResult, categoryResult, projectResult] = input;
  const rfps = boardResult.status === "fulfilled" ? boardResult.value : [];
  const regions = regionResult.status === "fulfilled" ? regionResult.value : [];
  const categories = categoryResult.status === "fulfilled" ? categoryResult.value : [];
  const projects = projectResult.status === "fulfilled" ? projectResult.value : [];
  const all = intelAwards(rfps, {
    regionProvince: new Map(regions.map((r) => [r.name, r.province] as const)),
    tradeSlug: new Map(categories.map((c) => [c.name, c.slug] as const)),
  });
  const awards = all.filter((a) => a.country === "CA");
  // Same refs as the public /intel pages (board awards, both countries), so the slug matches.
  const intelSlugs = new Map(buyerRefs(all).filter((r) => r.country === "CA").map((r) => [r.key, r.slug] as const));
  const { byDirectory, unmerged } = townMerge();
  const pages = buildBuyerPages({ awards, rfps, projects, intelSlugs, towns: { byDirectory, unmerged } });
  const data = { pages, categories };
  if (input.every(result => result.status === "fulfilled")) {
    buyerSnapshot = { data, expiresAt: Date.now() + BUYER_SNAPSHOT_MS };
  }
  return data;
}

export const loadBuyers = cache(async (): Promise<BuyerData> => {
  const [{ pages, categories }, townPosts] = await Promise.all([
    shareBuild("public-buyer-directory", buildBuyerSnapshot),
    getTownPostsSnapshot().catch(() => []),
  ]);
  return { pages: mergeTownPosts(pages, townPosts, todayToronto()), categories };
});
