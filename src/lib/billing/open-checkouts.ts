import type Stripe from "stripe";

/**
 * A Stripe payment page stays open for up to a day, and each one that gets paid starts a plan of its
 * own. So before a new page opens we close the company's earlier ones for the same product: two tabs
 * can't both be paid.
 *
 * Stripe refuses to close a page that is being paid. That error goes to the caller, who then opens
 * nothing. When Stripe won't list the pages we go on: not knowing is no reason to refuse a sale.
 */
export async function closeOpenCheckouts(stripe: Stripe, sale: { organization_id: string; product?: string }): Promise<void> {
  let open: Stripe.Checkout.Session[];
  try {
    open = (await stripe.checkout.sessions.list({ status: "open", limit: 100 })).data;
  } catch (e) {
    console.error("[checkout] open pages", e instanceof Error ? e.message : e);
    return;
  }
  await Promise.all(open
    .filter((page) => page.mode === "subscription" && page.metadata?.organization_id === sale.organization_id && page.metadata.product === sale.product)
    .map((page) => stripe.checkout.sessions.expire(page.id)));
}
