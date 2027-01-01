import type { ListingSeed } from "@/lib/d1/vps-listing-seeds";
import goldstar from "./goldstar-appliance-repair.json";
import superiorClosets from "./superior-closets-and-mirrors.json";

/**
 * Directory listings kept in the repository, published by an admin from
 * /admin/portfolio-imports ("Publish listing"), so adding a reviewed company
 * needs no hand-run SQL. Each file is the company's own published details.
 */
export const LISTING_SEEDS = [goldstar, superiorClosets] as ListingSeed[];

export const listingSeed = (slug: string) => LISTING_SEEDS.find((s) => s.slug === slug) ?? null;
