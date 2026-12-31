"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/access/access";
import { isVpsLiveCustomerAuth } from "@/lib/d1/staging-config";
import { UUID } from "@/lib/d1/contracts";
import { createVpsCompanyForMember } from "@/lib/d1/vps-admin-company";

/**
 * Staff: "Create company" on /admin/users/[id], for a trade or supplier
 * account that has none (lib/d1/vps-admin-company). Lands back on the account
 * with ?company=created | created_detached | has_company | pending_join |
 * already | invalid | error. No email is sent.
 */
export async function adminCreateCompanyAction(formData: FormData): Promise<void> {
  const staff = await requireRole(["admin", "super_admin"]);
  const userId = String(formData.get("userId") ?? "");
  if (!UUID.test(userId)) redirect("/admin/users");
  const back = `/admin/users/${userId}`;
  if (!isVpsLiveCustomerAuth()) redirect(`${back}?company=error`);
  const text = (key: string) => String(formData.get(key) ?? "");
  const result = await createVpsCompanyForMember({
    userId,
    actorUserId: staff.userId,
    name: text("name"),
    website: text("website"),
    phone: text("phone"),
    email: text("email"),
    city: text("city"),
    province: text("province"),
    category: text("category"),
    region: text("region"),
  }).catch((e) => {
    console.error("[admin-company]", e instanceof Error ? e.message : e);
    return { state: "error" } as const;
  });
  if (result.state === "created") {
    revalidatePath("/[lang]/admin/users", "page");
    revalidatePath("/[lang]/directory", "page");
    // It also cleared a leftover link to a merged-away or removed listing.
    if (result.detached > 0) redirect(`${back}?company=created_detached`);
  }
  redirect(`${back}?company=${result.state}`);
}
