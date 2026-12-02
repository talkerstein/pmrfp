/**
 * The "make it your own website" add-on from the redesign canvas. The price
 * is the one on the design boards; there is no Stripe price or checkout for
 * it yet, so every page that shows it ends in a request, not a payment.
 */
export const WEBSITE_MONTHLY_CAD = 49;

export const WEBSITE_PARTS = ["about", "projects", "quote", "careers", "trust", "reviews"] as const;
export type WebsitePart = (typeof WEBSITE_PARTS)[number];
/** Off until the company turns it on. */
export const WEBSITE_PARTS_OFF: readonly WebsitePart[] = ["reviews"];

export const WEBSITE_LOOKS = ["navy", "light", "mint"] as const;
export type WebsiteLook = (typeof WEBSITE_LOOKS)[number];
