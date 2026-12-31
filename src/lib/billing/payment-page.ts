import type Stripe from "stripe";
import { FOUNDING_PRODUCT } from "@/lib/founding/config";

/**
 * The address of Stripe's payment page for one plan, or `paid` for someone who doesn't need one any more.
 *
 * Such a page stays open for up to a day, and each one that gets paid starts a plan of its own: two
 * tabs could both be paid. So a company has one open page for each product. Asking for the same plan
 * again gives back the page that is already open, because someone who presses twice may be looking at
 * it. Asking for another plan, or when it is about to run out, closes it first.
 *
 * Someone who has just paid goes to `paid`. Stripe's message about it normally reaches us before they
 * are back on our site, but while it is late our own books don't know about the plan.
 *
 * When Stripe won't list the pages we go on: not knowing is no reason to refuse a sale.
 */
export async function paymentPageUrl(
  stripe: Stripe,
  ask: Stripe.Checkout.SessionCreateParams & { metadata: Record<string, string> },
  paid: string,
): Promise<string | null> {
  const { sessions } = stripe.checkout;
  const now = Math.floor(Date.now() / 1000);
  // The same page is the same member, plan and price.
  const metadata: Record<string, string> = { ...ask.metadata, price: ask.line_items?.[0]?.price ?? "" };
  const theirs = (page: Stripe.Checkout.Session) =>
    page.mode === "subscription" && page.metadata?.organization_id === metadata.organization_id && page.metadata.product === metadata.product;
  // Trade Pro, Featured and Realtor Pro have no product name. Founding 500 is Trade Pro for life, paid once.
  const forLife = (page: Stripe.Checkout.Session) =>
    !metadata.product && page.metadata?.product === FOUNDING_PRODUCT && page.metadata.organization_id === metadata.organization_id && page.payment_status !== "unpaid";

  let open: Stripe.Checkout.Session[] = [];
  try {
    const [unpaid, done] = await Promise.all([
      sessions.list({ status: "open", limit: 100 }),
      // Stripe repeats a message for three days when it doesn't get through, and a page lives for one.
      sessions.list({ status: "complete", created: { gte: now - 4 * 86_400 }, limit: 100, expand: ["data.subscription"] }),
    ]);
    if (done.data.some((page) => forLife(page) || (theirs(page) && goesOn(page.subscription)))) return paid;
    open = unpaid.data.filter(theirs);
  } catch (e) {
    console.error("[checkout] open pages", e instanceof Error ? e.message : e);
  }

  const same = open.find((page) =>
    page.url && page.expires_at > now + 3600 && Object.entries(metadata).every(([key, value]) => page.metadata?.[key] === value));
  const closed = await Promise.all(open.filter((page) => page !== same).map(async ({ id }) => {
    try {
      return (await sessions.expire(id)).status;
    } catch (e) {
      // Another press may just have closed it, or it was paid this very moment.
      const { status } = await sessions.retrieve(id);
      if (status === "open") throw e;
      return status;
    }
  }));
  if (closed.includes("complete")) return paid;
  return same?.url ?? (await sessions.create({ ...ask, metadata })).url;
}

const goesOn = (plan: Stripe.Checkout.Session["subscription"]) =>
  typeof plan === "object" && plan !== null && plan.status !== "canceled" && plan.status !== "incomplete_expired";
