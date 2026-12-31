import "server-only";
import type { SessionContext } from "@/lib/access/access";
import { isVpsLiveCustomerAuth } from "@/lib/d1/staging-config";
import { readVpsBillingAccount } from "@/lib/d1/vps-billing-account";
import { createClient } from "@/lib/supabase/server";
import type { MemberSubscription } from "@/lib/billing/plan-change";

/** The signed-in company's subscription row, from whichever database is live. Null when there is none. */
export async function currentSubscription(session: SessionContext): Promise<MemberSubscription | null> {
  if (!session.organization) return null;
  if (isVpsLiveCustomerAuth()) return await readVpsBillingAccount(session, "subscription");
  const { data } = await (await createClient())
    .from("subscriptions")
    .select("status,stripe_customer_id,stripe_subscription_id,stripe_price_id,current_period_end,cancel_at_period_end,amount,currency,updated_at")
    .eq("organization_id", session.organization.id)
    .maybeSingle<MemberSubscription>();
  return data ?? null;
}
