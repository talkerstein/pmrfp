import "server-only";
import { listSavedRfps } from "../../../workers/d1-api/saved-rfps";
import { vpsAppDatabase } from "./http-binding";
import { usesD1CustomerAuth, isIsolatedD1Staging, isVpsLiveCustomerAuth } from "./staging-config";
import { stagingSavedRfps } from "./staging-session";
import type { SavedRfpItem } from "./contracts";
import { createClient } from "@/lib/supabase/server";
import { d1AccessToken, d1SavedRfpsClient, d1SavedRfpsEnabled } from "./server";

/**
 * `userId` is the signed-in member's own, from getSession(), never from the request.
 * One provider decision covers both saves and the saved-list page; a D1 failure never falls back to source.
 */
export async function loadSavedRfps(userId: string): Promise<SavedRfpItem[]> {
  // The page has just checked this session. Going back through the sign-in service checked it
  // all over again, one trip to the database after another, before the list was even read.
  if (isVpsLiveCustomerAuth()) return listSavedRfps(vpsAppDatabase(), userId, new Date().toISOString(), true);
  if (usesD1CustomerAuth() || isIsolatedD1Staging()) {
    const response = usesD1CustomerAuth()
      ? await (await import("./customer-staging-session")).customerStagingSavedRfps()
      : await stagingSavedRfps();
    if (!response.ok) throw new Error("Saved-list unavailable");
    const { items } = await response.json() as { items: SavedRfpItem[] };
    return items;
  }
  if (d1SavedRfpsEnabled()) return d1SavedRfpsClient().list(await d1AccessToken());
  const db = await createClient();
  const { data, error } = await db.from("saved_rfps").select("rfp_id,created_at").eq("user_id", userId).order("created_at", { ascending: false }).limit(500);
  if (error) throw new Error("Saved-list unavailable");
  const bookmarks = (data as { rfp_id: string; created_at: string }[] | null) ?? [];
  const ids = bookmarks.map(r => r.rfp_id);
  if (!ids.length) return [];
  const { data: rows, error: listingError } = await db.from("rfp_public").select("id,title,slug").in("id", ids);
  if (listingError) throw new Error("Saved-list unavailable");
  const byId = new Map(((rows as { id: string; title: string; slug: string }[] | null) ?? []).map(r => [r.id, r]));
  return bookmarks.flatMap(({ rfp_id, created_at }) => {
    const row = byId.get(rfp_id);
    return row ? [{ rfpId: rfp_id, title: row.title, slug: row.slug, savedAt: created_at }] : [];
  });
}
