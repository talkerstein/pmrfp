import { PHOTOS, type Photo } from "@/lib/photos";

/**
 * Sample data for the social feed demo (canvas boards D-Feed and S-*).
 * Nothing here is a real member, post or count. The photos are the site's
 * own licensed stock photos; the design's uploaded photos are not in the repo.
 */
export const FEED_HOME = "/platform/feed";

/** Every demo screen under /platform/feed/<slug>, in the canvas's order. */
export const FEED_SCREENS = [
  "explore", "clips", "story", "new", "new-project", "before-after", "post",
  "profile", "passport", "pm", "supplier", "followers", "suggested", "trade",
  "activity", "messages", "thread", "saved", "share", "tenders", "award",
] as const;
export type FeedScreen = (typeof FEED_SCREENS)[number];
export const isFeedScreen = (v: string): v is FeedScreen => (FEED_SCREENS as readonly string[]).includes(v);

export const FEED_PHOTO = {
  roof: PHOTOS.roof,
  hvac: PHOTOS.hvac,
  gc: PHOTOS.siteCrew,
  supplier: PHOTOS.loadingDocks,
  pm: PHOTOS.retailAerial,
  cleaning: PHOTOS.lobby,
  snow: PHOTOS.snow,
} satisfies Record<string, Photo>;

/** The 12-photo grid used by Explore, the company profile and the trade page. */
export const FEED_GRID: Photo[] = [
  PHOTOS.roof, PHOTOS.hvac, PHOTOS.retailAerial, PHOTOS.scaffolding, PHOTOS.snow, PHOTOS.lobby,
  PHOTOS.siteCrew, PHOTOS.loadingDocks, PHOTOS.solar, PHOTOS.officeTower, PHOTOS.masonry, PHOTOS.paving,
];

export const FEED_BUILDINGS: Photo[] = [PHOTOS.retailAerial, PHOTOS.loadingDocks, PHOTOS.lobby, PHOTOS.officeTower, PHOTOS.condo, PHOTOS.parkingLot];

/** Avatar and tile colours from the design. */
export const TINT = { mint: "#91F2CF", amber: "#FFD98A", lilac: "#C9CCF2", coral: "#FFB4A8", sky: "#A8D8FF", grey: "#EEF1F5" } as const;
