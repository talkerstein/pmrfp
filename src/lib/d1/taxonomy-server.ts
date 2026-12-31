import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { unstable_rethrow } from "next/navigation";
import { D1TaxonomyClient } from "./taxonomy-client";
import type { TaxonomyTable, TaxonomyRow } from "./taxonomy-contracts";

const lists = new AsyncLocalStorage<Map<TaxonomyTable, Promise<TaxonomyRow[]>>>();
/**
 * While `work` runs, each list is fetched once and shared. A page has React's
 * cache() for that, which remembers nothing in a route handler: one answer of
 * the plugin (lib/assistant) asked for the same three lists 17 times. Nothing
 * is kept afterwards.
 */
export const sharingLists = <T>(work: () => Promise<T>): Promise<T> => lists.run(new Map(), work);

export function d1TaxonomyRows(table: TaxonomyTable): Promise<TaxonomyRow[]> {
  const shared = lists.getStore();
  const known = shared?.get(table);
  if (known) return known;
  const rows = new D1TaxonomyClient({ url: process.env.PMRFP_D1_API_URL || "", secret: process.env.PMRFP_D1_GATEWAY_SECRET || "", onFetchError: unstable_rethrow, allowLocal: process.env.NODE_ENV !== "production" }).list(table);
  shared?.set(table, rows);
  return rows;
}
