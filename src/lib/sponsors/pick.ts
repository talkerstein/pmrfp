/**
 * The one sponsor unit for a page or email, ready to render: a PAID sponsor
 * that holds the slot (lib/sponsors/model), else a relevant house sponsor
 * (registry), else nothing. Pure, so the page components, emails and tests
 * share it.
 */
import { EXTRA_SPOTS, normalizeRegion, tradeSlug, type PaidSponsor, type Placement } from "./model";
import { pickSponsor, sponsorHref, type SponsorContext } from "./registry";

export interface SponsorUnit {
  /** /go/<id> slug. */
  id: string;
  name: string;
  logo: string | null;
  /** The label key (common.sponsor): every paid unit is "Sponsored". */
  label: "Sponsored" | "From our sister company";
  headline: string;
  body: string;
  cta: string;
  /** Tracked link (/go/<id>?p=…&t=…&r=…), relative unless a base was given. */
  href: string;
  paid: boolean;
  placement: Placement;
  /** Trade slug and province/state slug the unit counts under ("" when none). */
  trade: string;
  region: string;
}

/**
 * Every unit a tender page shows, in spot order: the page's one sponsor
 * (paid, else house), then up to `extra` more HOUSE sponsors, each different.
 * A paid sponsor keeps the page alone: it bought the slot, so nothing else
 * sits beside it. Extra units are picked as "rfp_detail" and counted under
 * their own spot name (model EXTRA_SPOTS).
 */
export function pickSponsorUnits(ctx: SponsorContext, paid: readonly PaidSponsor[], lang = "en", extra = EXTRA_SPOTS.length): SponsorUnit[] {
  const first = pickSponsorUnit(ctx, paid, lang);
  if (!first) return [];
  const units = [first];
  if (first.paid) return units;
  for (const spot of EXTRA_SPOTS.slice(0, extra)) {
    const next = pickSponsorUnit({ ...ctx, exclude: units.map((u) => u.id) }, [], lang, "", spot);
    if (!next) break;
    units.push(next);
  }
  return units;
}

export function pickSponsorUnit(ctx: SponsorContext, paid: readonly PaidSponsor[], lang = "en", base = "", countAs: Placement = ctx.placement): SponsorUnit | null {
  const picked = pickSponsor({ ...ctx, paid, lang });
  if (!picked) return null;
  const province = normalizeRegion(ctx.province);
  const region = province ? tradeSlug(province) : "";
  const { sponsor, creative, trade } = picked;
  return {
    id: sponsor.id,
    name: sponsor.name,
    logo: sponsor.logo,
    label: sponsor.label,
    headline: creative.headline,
    body: creative.body,
    cta: creative.cta,
    // l=fr only for house sponsors: /go knows their French pages; a paid sponsor has one URL.
    href: sponsorHref(sponsor.id, countAs, trade || null, base, region || null, sponsor.paid ? null : lang),
    paid: sponsor.paid,
    placement: countAs,
    trade,
    region,
  };
}
