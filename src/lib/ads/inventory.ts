/**
 * Inventory keys: what a supplier buys is exclusive ownership of one key.
 *   provincial  CA:ON:electrical:exclusive_supplier
 *   national    CA:*:electrical:exclusive_supplier  (fallback only)
 * Existing paid sponsors (the legacy `sponsors` table) count as owners of the
 * keys their slot covers, so a new hold can never overlap them.
 */
import type { PaidSponsor } from "@/lib/sponsors/model";
import { HOLDING_STATUSES } from "@/lib/sponsors/model";
import { type AdCountry, regionCode } from "./geo";

export const KEY_SUFFIX = "exclusive_supplier";

export function inventoryKey(country: AdCountry, region: string, trade: string): string {
  return `${country}:${region}:${trade}:${KEY_SUFFIX}`;
}

export function nationalKey(country: AdCountry, trade: string): string {
  return inventoryKey(country, "*", trade);
}

export function parseKey(key: string): { country: AdCountry; region: string; trade: string } | null {
  const m = /^(CA|US):([A-Z]{2}|\*):([a-z0-9-]{1,60}):exclusive_supplier$/.exec(key);
  return m ? { country: m[1] as AdCountry, region: m[2], trade: m[3] } : null;
}

export interface LegacyOwner {
  key: string;
  sponsorId: string;
  sponsorName: string;
}

/** Keys held by legacy sponsors that are still holding (pending/approved/paused) and not past their end date. */
export function legacyOwners(sponsors: readonly PaidSponsor[], today: string): Map<string, LegacyOwner> {
  const out = new Map<string, LegacyOwner>();
  for (const s of sponsors) {
    if (!HOLDING_STATUSES.includes(s.status)) continue;
    if (s.endDate && s.endDate < today) continue;
    if (s.tier === "digest") continue; // email-only tier does not own page inventory
    const regions = s.tier === "national" ? ["*"] : s.regions.map((r) => regionCode(s.country, r)).filter((r): r is string => !!r);
    for (const trade of s.trades)
      for (const region of regions) {
        const key = inventoryKey(s.country, region, trade);
        if (!out.has(key)) out.set(key, { key, sponsorId: s.id, sponsorName: s.name });
      }
  }
  return out;
}
