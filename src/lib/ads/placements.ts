/**
 * Central placement registry. A page asks for a placement by id; everything
 * about that placement (surface, default switch, viewability rule, which
 * calls to action it allows) lives here, not in the page.
 */
export type PlacementId =
  | "opportunity_detail_supplier"
  | "opportunity_list_inline"
  | "trade_region_sponsor"
  | "project_detail_supplier"
  | "desktop_right_rail"
  | "public_banner"
  | "supplier_directory_feature"
  | "public_bid_prep_supplier"
  | "digest_sponsor_row"
  | "post_submission_supplier";

export type PlacementPriority = "P0" | "P1" | "P2";

export interface PlacementDef {
  id: PlacementId;
  label: string;
  priority: PlacementPriority;
  surface: "opportunity_detail" | "opportunity_list" | "trade_region" | "project_detail" | "directory" | "email" | "bid_prep";
  /** Default state when no admin flag row exists. P1/P2 stay off until validated. */
  defaultEnabled: boolean;
  /** "disabled_until_validated" placements cannot be switched on from the admin screen. */
  launchable: boolean;
  /** Viewable = this share of the unit on screen, for this long, in a visible tab. */
  viewability: { minVisibleRatio: number; minMs: number };
  /** Organic items that must precede the unit (list placements). */
  minOrganicBefore?: number;
  where: string;
}

const DISPLAY = { minVisibleRatio: 0.5, minMs: 1000 };

export const PLACEMENTS: Record<PlacementId, PlacementDef> = {
  opportunity_detail_supplier: { id: "opportunity_detail_supplier", label: "Opportunity detail, after the scope", priority: "P0", surface: "opportunity_detail", defaultEnabled: true, launchable: true, viewability: DISPLAY, where: "Public opportunity page, directly after the plain-language summary of the work." },
  opportunity_list_inline: { id: "opportunity_list_inline", label: "Opportunity list, after five results", priority: "P0", surface: "opportunity_list", defaultEnabled: true, launchable: true, viewability: DISPLAY, minOrganicBefore: 5, where: "Public opportunity board filtered to one trade, after the fifth organic result." },
  trade_region_sponsor: { id: "trade_region_sponsor", label: "Trade × region page sponsor", priority: "P0", surface: "trade_region", defaultEnabled: true, launchable: true, viewability: DISPLAY, where: "Public trade × city page (e.g. electrical work in Toronto)." },
  project_detail_supplier: { id: "project_detail_supplier", label: "Major project detail", priority: "P1", surface: "project_detail", defaultEnabled: false, launchable: false, viewability: DISPLAY, where: "Not built. Disabled until validated." },
  desktop_right_rail: { id: "desktop_right_rail", label: "Desktop right rail", priority: "P1", surface: "opportunity_detail", defaultEnabled: false, launchable: false, viewability: DISPLAY, where: "Not built. Disabled until validated." },
  public_banner: { id: "public_banner", label: "Public banner", priority: "P2", surface: "opportunity_list", defaultEnabled: false, launchable: false, viewability: DISPLAY, where: "Not built. Disabled until validated." },
  supplier_directory_feature: { id: "supplier_directory_feature", label: "Supplier directory feature", priority: "P1", surface: "directory", defaultEnabled: false, launchable: false, viewability: DISPLAY, where: "Not built. Disabled until validated." },
  public_bid_prep_supplier: { id: "public_bid_prep_supplier", label: "Bid preparation helper", priority: "P2", surface: "bid_prep", defaultEnabled: false, launchable: false, viewability: DISPLAY, where: "Not built. Disabled until validated." },
  digest_sponsor_row: { id: "digest_sponsor_row", label: "Digest email sponsor row", priority: "P1", surface: "email", defaultEnabled: false, launchable: false, viewability: DISPLAY, where: "Not built. Email opens are not viewability. Disabled until validated." },
  post_submission_supplier: { id: "post_submission_supplier", label: "After a bid is submitted", priority: "P2", surface: "bid_prep", defaultEnabled: false, launchable: false, viewability: DISPLAY, where: "Not built. Disabled until validated." },
};

export const P0_PLACEMENTS = (Object.values(PLACEMENTS) as PlacementDef[]).filter((p) => p.priority === "P0").map((p) => p.id);

export function isPlacementId(v: unknown): v is PlacementId {
  return typeof v === "string" && Object.prototype.hasOwnProperty.call(PLACEMENTS, v);
}

/** Effective switch: an admin flag row wins over the default, but non-launchable placements never turn on. */
export function placementEnabled(id: PlacementId, flags: ReadonlyMap<string, boolean>): boolean {
  const def = PLACEMENTS[id];
  if (!def?.launchable) return false;
  return flags.get(id) ?? def.defaultEnabled;
}
