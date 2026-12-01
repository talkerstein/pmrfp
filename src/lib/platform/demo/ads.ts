import { TINT } from "@/lib/platform/demo/feed";

/**
 * Structure for the "Advertise with us" screens (canvas boards
 * D-AdvertiseMenu and X-*). Two formats are real and link to live pages
 * (`live: true`): the trade-and-province sponsorship and the Featured plan.
 * The other five are proposed: no rate, nothing booked. Order matches
 * `formats.items` in i18n/messages/platformAds.ts.
 */
export const ADS_HOME = "/platform/ads";

export const AD_FORMATS = [
  { slug: "boost-1", icon: "megaphone", tint: TINT.mint, live: false, group: 0 },
  { slug: "sponsored-post", icon: "grid", tint: TINT.amber, live: false, group: 0 },
  { slug: "sponsored-story", icon: "play", tint: TINT.lilac, live: false, group: 0 },
  { slug: "slot", icon: "pin", tint: TINT.coral, live: true, group: 1 },
  { slug: "featured", icon: "star", tint: TINT.sky, live: true, group: 1 },
  { slug: "supplier-card", icon: "tag", tint: TINT.mint, live: false, group: 1 },
  { slug: "digest", icon: "news", tint: TINT.amber, live: false, group: 2 },
] as const;

/** Every screen under /platform/ads/<slug>. */
export const AD_SCREENS = [
  "formats", "featured", "slot", "supplier-card", "digest", "sponsored-post", "sponsored-story", "media-kit",
  "boost-1", "boost-2", "boost-3", "boost-4", "boosted", "campaign", "manager", "billing", "specs",
] as const;
export type AdScreen = (typeof AD_SCREENS)[number];
export const isAdScreen = (v: string): v is AdScreen => (AD_SCREENS as readonly string[]).includes(v);
