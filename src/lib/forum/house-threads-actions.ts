"use server";

import { getSession, isAdminRole } from "@/lib/access/access";
import { isVpsLiveCustomerAuth } from "@/lib/d1/staging-config";
import { vpsAppDatabase } from "@/lib/d1/http-binding";
import { runHouseThreads, type HouseImportResult } from "./house-threads-server";

export type HouseThreadsState = { error?: string; result?: HouseImportResult };

/** Admin-only: preview (dry) or post the staff desk conversations. Idempotent. */
export async function houseThreadsAction(_prev: HouseThreadsState, formData: FormData): Promise<HouseThreadsState> {
  const session = await getSession();
  if (!session || session.profile.status !== "active" || !isAdminRole(session.profile.primary_role)) return { error: "Admins only." };
  if (!isVpsLiveCustomerAuth()) return { error: "This only runs on the live site." };
  try {
    return { result: await runHouseThreads(vpsAppDatabase(), { dry: formData.get("mode") !== "run" }) };
  } catch (error) {
    console.error("[forum-house]", error instanceof Error ? error.message : "run failed");
    return { error: "The forum database did not answer. Nothing more was posted; it is safe to try again." };
  }
}
