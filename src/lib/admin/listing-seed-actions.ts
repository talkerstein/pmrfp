"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/access/access";
import { isVpsLiveCustomerAuth } from "@/lib/d1/staging-config";
import { publishListingSeed } from "@/lib/d1/vps-listing-seeds";
import { listingSeed } from "@/data/listing-seeds";

/**
 * Staff: "Publish listing" on /admin/portfolio-imports for a company whose
 * listing is kept in src/data/listing-seeds. Lands back with
 * ?listing=<state>&slug=<slug>. No email is sent.
 */
export async function adminPublishListingSeedAction(formData: FormData): Promise<void> {
  const staff = await requireRole(["admin", "super_admin"]);
  const back = "/admin/portfolio-imports";
  const seed = listingSeed(String(formData.get("slug") ?? ""));
  if (!seed) redirect(`${back}?listing=invalid`);
  if (!isVpsLiveCustomerAuth()) redirect(`${back}?listing=error&slug=${seed.slug}`);
  const result = await publishListingSeed(seed, staff.userId).catch((e) => {
    console.error("[listing-seed]", e instanceof Error ? e.message : e);
    return { state: "error" } as const;
  });
  if (result.state === "created" || result.state === "already") {
    revalidatePath("/[lang]/directory", "page");
    revalidatePath(`/directory/${seed.slug}`);
    revalidatePath("/[lang]/admin/portfolio-imports", "page");
  }
  redirect(`${back}?listing=${result.state}&slug=${seed.slug}`);
}
