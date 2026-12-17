import "server-only";
import { vpsAppDatabase } from "@/lib/d1/http-binding";
import { isVpsLiveCustomerAuth } from "@/lib/d1/staging-config";
import { createServiceClient } from "@/lib/supabase/service";
import { isServiceConfigured } from "@/lib/supabase/config";

/**
 * Has this company ever had a subscription row (paid, cancelled, comped,
 * lifetime)? One free month per company: cancelling and coming back does not
 * earn another. When the answer can't be read, it is "yes": the offer is
 * withheld, never given twice by accident.
 */
export async function hadSubscription(organizationId: string | null | undefined): Promise<boolean> {
  if (!organizationId) return true;
  try {
    if (isVpsLiveCustomerAuth()) {
      const row = await vpsAppDatabase().prepare("SELECT 1 AS x FROM subscriptions WHERE organization_id=? LIMIT 1")
        .bind(organizationId).first<{ x: number }>();
      return Boolean(row);
    }
    if (!isServiceConfigured()) return true;
    const { data, error } = await createServiceClient()
      .from("subscriptions")
      .select("organization_id")
      .eq("organization_id", organizationId)
      .limit(1);
    if (error) return true;
    return (data?.length ?? 0) > 0;
  } catch {
    return true;
  }
}
