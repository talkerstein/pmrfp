import { NextResponse } from "next/server";
import { readVpsBillingAccount } from "@/lib/d1/vps-billing-account";
import { isVpsLiveCustomerAuth, matchesCustomerOrigin } from "@/lib/d1/staging-config";
import { getSession } from "@/lib/access/access";
import { createClient } from "@/lib/supabase/server";
import { getStripe, isStripeConfigured, SITE_URL } from "@/lib/stripe/server";
import { billingPortalUrl } from "@/lib/billing/portal";
import { isLifetimeSubscriptionId } from "@/lib/founding/config";
import { DEFAULT_LOCALE, isEnabledLocale, localizePath } from "@/i18n/config";

export async function POST(request: Request) {
  const native = isVpsLiveCustomerAuth();
  if (native && !matchesCustomerOrigin(request)) return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  if (!isStripeConfigured()) {
    return NextResponse.json({ error: "Billing is not configured yet." }, { status: 400 });
  }
  const session = await getSession();
  if (!session?.organization) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }

  const sub = native
    ? await readVpsBillingAccount(session, "subscription")
    : (await (await createClient()).from("subscriptions").select("stripe_customer_id,stripe_subscription_id")
        .eq("organization_id", session.organization.id)
        .maybeSingle<{ stripe_customer_id: string | null; stripe_subscription_id: string | null }>()).data;

  if (isLifetimeSubscriptionId(sub?.stripe_subscription_id)) {
    return NextResponse.json(
      { error: "Your organization has lifetime Trade Pro (Founding member). There is no subscription to manage. For receipts or refunds, email info@pmrfp.com." },
      { status: 400 },
    );
  }

  if (!sub?.stripe_customer_id) {
    return NextResponse.json({ error: "No billing account yet. Activate Trade Pro first." }, { status: 400 });
  }

  // Back to the page the button is on, in its language: a buyer's plan (Realtor Pro) is on their trusted trades page.
  const sells = ["trade_company", "supplier"].includes(session.organization.organization_type);
  const body = await request.json().catch(() => null);
  const lang = isEnabledLocale(body?.lang) ? body.lang : DEFAULT_LOCALE;
  const url = await billingPortalUrl(getStripe(), {
    customer: sub.stripe_customer_id,
    return_url: `${SITE_URL}${localizePath(sells ? "/dashboard/billing" : "/pm-dashboard/saved-vendors", lang)}`,
  });
  return NextResponse.json({ url });
}
