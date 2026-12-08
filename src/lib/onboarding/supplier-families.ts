/**
 * What a supplier can say they sell at set-up ("What do you sell?"), and the
 * trades that buy it. Three groups:
 *   - materials: the product families the supplier ads already use
 *     (lib/ads/taxonomy), plus a few building products that list leaves out;
 *   - services: things every trade buys (payments, marketing, insurance,
 *     rental…), which pick every trade on the list.
 * The picks are not stored: they choose the supplier's trades and start the
 * one-line description. Labels live in i18n (auth.onboarding.steps.supplier.families).
 * Pure, so it is unit-tested.
 */
import { PRODUCT_FAMILIES } from "@/lib/ads/taxonomy";

export interface SupplierFamily {
  id: string;
  group: "materials" | "services";
  /** Trade slugs that buy it, or "all" for every trade on the list. */
  trades: readonly string[] | "all";
}

const MORE_MATERIALS: SupplierFamily[] = [
  { id: "flooring_tile", group: "materials", trades: ["flooring", "general-contracting"] },
  { id: "lumber_millwork", group: "materials", trades: ["carpentry", "millwork", "general-contracting", "fencing"] },
  { id: "drywall_insulation", group: "materials", trades: ["drywall", "general-contracting", "energy-efficiency"] },
  { id: "masonry_stone", group: "materials", trades: ["masonry", "concrete-and-asphalt", "landscaping"] },
  { id: "furniture_fixtures", group: "materials", trades: ["general-contracting", "millwork", "property-maintenance"] },
  { id: "appliances", group: "materials", trades: ["appliance-repair", "property-maintenance", "general-contracting"] },
];

const SERVICES: SupplierFamily[] = [
  "payments_pos", "marketing_web", "software_estimating", "insurance_bonding", "financing_leasing",
  "equipment_rental", "tools_fasteners", "safety_workwear", "vehicles_fleet", "staffing_training",
].map((id) => ({ id, group: "services" as const, trades: "all" as const }));

export const SUPPLIER_FAMILIES: readonly SupplierFamily[] = [
  ...PRODUCT_FAMILIES.map((f) => ({ id: f.id, group: "materials" as const, trades: f.trades })),
  ...MORE_MATERIALS,
  ...SERVICES,
];

/** The trades a set of families sells to, limited to trades on the list (`known`). */
export function tradesForFamilies(familyIds: readonly string[], known: readonly string[]): string[] {
  const out = new Set<string>();
  for (const f of SUPPLIER_FAMILIES) {
    if (!familyIds.includes(f.id)) continue;
    for (const t of f.trades === "all" ? known : f.trades) if (known.includes(t)) out.add(t);
  }
  return [...out];
}

/** Families that sell to at least one trade on the list. */
export function familiesFor(known: readonly string[]): SupplierFamily[] {
  return SUPPLIER_FAMILIES.filter((f) => f.trades === "all" || f.trades.some((t) => known.includes(t)));
}

/**
 * Trades after a supplier taps a family on or off. On: its trades are added.
 * Off: its trades are removed unless another picked family sells to them too.
 * `byHand` are trades the supplier tapped themselves: those are never removed.
 */
export function toggleFamily(
  fams: readonly string[],
  cats: readonly string[],
  id: string,
  known: readonly string[],
  byHand: readonly string[] = [],
): { fams: string[]; cats: string[] } {
  const on = !fams.includes(id);
  const nextFams = on ? [...fams, id] : fams.filter((x) => x !== id);
  const mine = tradesForFamilies([id], known);
  if (on) return { fams: nextFams, cats: [...new Set([...cats, ...mine])] };
  const kept = new Set([...tradesForFamilies(nextFams, known), ...byHand]);
  return { fams: nextFams, cats: cats.filter((c) => !mine.includes(c) || kept.has(c)) };
}
