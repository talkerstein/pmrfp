import Stripe from "stripe";

/** Marks the settings made below, so there is only ever one of them. */
const OWN_SETTINGS = "manage-billing-v1";

/**
 * The address of Stripe's own page for one customer: the card, an open invoice, the receipts, cancel.
 *
 * Stripe shows it with the settings saved in its dashboard, and refuses when nobody saved any in live
 * mode. A member whose payment failed would then have no way to pay, so in that case it opens with
 * settings of ours, where a cancelled plan runs to the end of the period that is paid for.
 */
export async function billingPortalUrl(stripe: Stripe, ask: { customer: string; return_url: string }): Promise<string> {
  const { sessions, configurations } = stripe.billingPortal;
  try {
    return (await sessions.create(ask)).url;
  } catch (e) {
    if (!(e instanceof Stripe.errors.StripeInvalidRequestError) || e.code === "resource_missing") throw e;
    const ours = (await configurations.list({ active: true, limit: 100 })).data.find((c) => c.metadata?.pmrfp === OWN_SETTINGS) ??
      await configurations.create({
        features: {
          payment_method_update: { enabled: true },
          invoice_history: { enabled: true },
          subscription_cancel: { enabled: true, mode: "at_period_end" },
        },
        metadata: { pmrfp: OWN_SETTINGS },
      });
    return (await sessions.create({ ...ask, configuration: ours.id })).url;
  }
}
