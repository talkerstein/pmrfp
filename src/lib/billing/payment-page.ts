import type Stripe from "stripe";

/**
 * The address of Stripe's payment page for one plan.
 *
 * Such a page stays open for up to a day, and each one that gets paid starts a plan of its own: two
 * tabs could both be paid. So a company has one open page for each product. Asking for the same plan
 * again gives back the page that is already open, because someone who presses twice may be looking at
 * it. Asking for another plan, or when it is about to run out, closes it first.
 *
 * When Stripe won't list the open pages we go on: not knowing is no reason to refuse a sale.
 */
export async function paymentPageUrl(
  stripe: Stripe,
  ask: Stripe.Checkout.SessionCreateParams & { metadata: Record<string, string> },
): Promise<string | null> {
  const { sessions } = stripe.checkout;
  // The same page is the same member, plan and price.
  const metadata: Record<string, string> = { ...ask.metadata, price: ask.line_items?.[0]?.price ?? "" };
  let open: Stripe.Checkout.Session[] = [];
  try {
    open = (await sessions.list({ status: "open", limit: 100 })).data;
  } catch (e) {
    console.error("[checkout] open pages", e instanceof Error ? e.message : e);
  }
  const theirs = open.filter((page) =>
    page.mode === "subscription" && page.metadata?.organization_id === metadata.organization_id && page.metadata.product === metadata.product);
  const inAnHour = Date.now() / 1000 + 3600;
  const same = theirs.find((page) =>
    page.url && page.expires_at > inAnHour && Object.entries(metadata).every(([key, value]) => page.metadata?.[key] === value));
  await Promise.all(theirs.filter((page) => page !== same).map(async ({ id }) => {
    try {
      await sessions.expire(id);
    } catch (e) {
      // Fine when another press just closed it. If it is being paid, the caller hears so and opens nothing.
      if ((await sessions.retrieve(id)).status !== "expired") throw e;
    }
  }));
  return same?.url ?? (await sessions.create({ ...ask, metadata })).url;
}
