/**
 * House sponsors: the related companies and launch partner that fill a slot
 * when no PAID sponsor (lib/sponsors/model, sold on /advertise) holds it.
 * A paid sponsor always wins its slot; these are the fallback. Rules:
 *   - At most one sponsor unit per page or email.
 *   - A trade-specific sponsor beats a general one. The general ones share
 *     every other page by rotation (owner's call, 8 Dec 2026): payments
 *     (Cleverpays, MondialPay) and marketing (Talkerstein) everywhere, Maple
 *     across Canada, Archimat across Quebec. U.S. pages: Talkerstein only.
 *   - Always labelled ("Sponsored" / "Sponsored vendor"), rel=sponsored. Keep the
 *     wording neutral: never "sister company" or any family-tie wording (owner, 9 Dec 2026).
 *   - Never on dashboards, a company's own profile, sign-up, pricing or
 *     billing pages (model.EXCLUDED_ROUTES).
 * Claims come from each company's own site or PMRFP listing.
 *
 * Kidicare, Archimat and Inspera Workplace are related companies, so they
 * never share a page: houseTurf() gives each page to at most one of them.
 */
import type { PaidSponsor, Placement } from "./model";
import { hash, matchPaidSponsor, normalizeRegion, sponsorCopy, tradeSlug } from "./model";

export type { Placement } from "./model";
export { PLACEMENTS, tradeSlug } from "./model";
import { COUNT_ONLY_SPOTS, PLACEMENTS as ALL_PLACEMENTS } from "./model";

export interface SponsorContext {
  placement: Placement;
  /** Trade names or slugs on the page ("Electrical" or "electrical"). */
  categories?: string[];
  /** Defaults to Canada. */
  market?: "CA" | "US";
  /** Full province/state name (or code) the page or email is about, when there is one. */
  province?: string | null;
  /** A page about a province but no single trade (major projects filtered to a province). */
  anyTrade?: boolean;
  /** A public (government) tender rather than a property manager's RFP. */
  publicTender?: boolean;
  /** Stable per page, so rotation doesn't flicker between renders. */
  seed?: string;
  /** Paid sponsors holding slots (lib/sponsors/data getSponsorSnapshot); they win over house sponsors. */
  paid?: readonly PaidSponsor[];
  /** Page language: French sponsor copy on French pages when supplied. */
  lang?: string;
  /**
   * Public words about what the page is for (an RFP's title and property
   * type, a major project's name and category). Read here only to match a
   * sponsor; never stored or logged. Leave out anything that isn't public.
   */
  topics?: (string | null | undefined)[];
  /** House sponsor ids already shown on this page: a second spot never repeats one. */
  exclude?: readonly string[];
}

export interface Creative {
  headline: string;
  body: string;
  cta: string;
}

export interface Sponsor {
  id: SponsorId;
  name: string;
  /** A /logos/... path, or null for the initials tile. */
  logo: string | null;
  url: string;
  /**
   * The sponsor's own French version of `url` (from its hreflang links), for
   * readers of French pages: /go sends them there when the link carries l=fr.
   */
  urlFr?: string;
  label: "Sponsored" | "Sponsored vendor";
  markets: ("CA" | "US")[];
  placements: Placement[];
  /** Why it is switched off (never picked, its /go link goes home); unset = on. */
  off?: string;
  /** 0 = not relevant here; higher wins. */
  score(ctx: SponsorContext, trades: string[]): number;
  creative(ctx: SponsorContext, trades: string[]): Creative;
}

export type SponsorId = "maple" | "cleverpays" | "talkerstein" | "kidicare" | "archimat" | "inspera" | "mondialpay";

const MAPLE_TRADES = ["electrical", "lighting", "ev-charging", "building-automation", "energy-efficiency"];
/** Trades that bill homeowners and small businesses directly, where card payments on site matter most. */
const CARD_HEAVY = [
  "landscaping", "snow-removal", "cleaning-janitorial", "handyman-maintenance", "pest-control", "painting",
  "plumbing", "hvac", "locksmith", "garage-doors", "appliance-repair", "flooring", "carpentry", "roofing",
  "waste-removal", "dumpster-bin-rental", "fencing", "glass-and-windows",
];
const overlaps = (a: string[], b: string[]) => a.some((x) => b.includes(x));

/** Trades that build out interiors, where furniture and finishes get chosen. */
const INTERIOR_BUILD = ["general-contracting", "millwork", "carpentry"];
const CHILDCARE = /\b(daycares?|day care|childcare|child care|garderies?|cpe|centres? de la petite enfance|early learning|early childhood|nursery|preschool|prescolaire)\b/;
const OFFICE = /\b(commercial office|office (fit[ -]?outs?|furniture|renovations?|spaces?|interiors?)|workplace|tenant improvements?|amenagement de bureaux|mobilier de bureau)\b/;
const KITCHEN_BATH = /\b(kitchens?|bathrooms?|tiles?|tiling|ceramic|cuisines?|salles? de bains?|ceramique|carrelage)\b/;
const INSPERA_PROVINCES = ["Ontario", "Quebec", "Alberta"];
/** Lowercase, accents removed, so "Garderie Éveil" matches "garderie". */
const plainText = (parts: readonly (string | null | undefined)[] = []) =>
  parts.filter(Boolean).join(" ").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase();

export type HouseTurf = "archimat" | "kidicare" | "inspera";

/**
 * Which of the three related suppliers this page belongs to, if any. One
 * answer per page, so they never compete for or share a spot:
 *   - Archimat (tile, flooring, kitchen and bath; Montreal): Quebec flooring
 *     work, or Quebec kitchen, bathroom or tile work for builders.
 *   - Kidicare (daycare furniture made in Quebec, sold across Canada):
 *     daycare and early-learning work for builders, anywhere in Canada.
 *   - Inspera Workplace (office furniture programs): office fit-outs for
 *     builders in Ontario, Quebec and Alberta.
 * "For builders" = general contracting, millwork or carpentry, or a page
 * with no trade: a roofer bidding a daycare roof is not buying cribs.
 */
export function houseTurf(ctx: SponsorContext, trades: string[]): HouseTurf | null {
  if ((ctx.market ?? "CA") !== "CA") return null;
  const province = normalizeRegion(ctx.province);
  const text = plainText(ctx.topics);
  const builders = trades.length === 0 || overlaps(trades, INTERIOR_BUILD);
  if (province === "Quebec" && (trades.includes("flooring") || (builders && KITCHEN_BATH.test(text)))) return "archimat";
  if (builders && CHILDCARE.test(text)) return "kidicare";
  if (builders && province && INSPERA_PROVINCES.includes(province) && OFFICE.test(text)) return "inspera";
  return null;
}

const fr = (ctx: SponsorContext) => ctx.lang === "fr";
/** Every page and email that has a sponsor slot. */
// The extra tender-page spots are counting names, never matched on (model COUNT_ONLY_SPOTS).
const EVERYWHERE: Placement[] = ALL_PLACEMENTS.filter((p) => !COUNT_ONLY_SPOTS.includes(p));

export const SPONSORS: Sponsor[] = [
  {
    id: "maple",
    name: "Maple Electric Supply",
    logo: "/logos/maple-electric-supply.png",
    url: "https://mapleelectricsupply.ca",
    urlFr: "https://mapleelectricsupply.ca/fr",
    label: "Sponsored",
    markets: ["CA"],
    placements: EVERYWHERE,
    // Wins the trades that buy what Maple sells; a general sponsor on every other Canadian page.
    score: (_ctx, trades) => (overlaps(trades, MAPLE_TRADES) ? 3 : 1),
    // "Pricing the materials on this job?" only on electrical work.
    creative: (ctx, trades) =>
      fr(ctx)
        ? ctx.placement === "rfp_detail" && overlaps(trades, MAPLE_TRADES)
          ? {
              headline: "Vous chiffrez le matériel de ce projet?",
              body: "Maple Electric Supply livre partout au Canada l'éclairage, les disjoncteurs, les dispositifs de câblage, les bornes de recharge et les commandes, pour les électriciens et les entrepreneurs.",
              cta: "Demander une soumission",
            }
          : {
              headline: "Matériel électrique livré partout au Canada",
              body: "Éclairage, disjoncteurs et dispositifs de câblage, automatisation et commandes, recharge de véhicules électriques, outils et EPI de Maple Electric Supply, un distributeur canadien.",
              cta: "Voir Maple Electric",
            }
        : ctx.placement === "rfp_detail" && overlaps(trades, MAPLE_TRADES)
        ? {
            headline: "Pricing the materials on this job?",
            body: "Maple Electric Supply ships lighting, breakers, wiring devices, EV chargers and controls Canada-wide, for electricians and contractors.",
            cta: "Get a supply quote",
          }
        : {
            headline: "Electrical supply, shipped Canada-wide",
            body: "Lighting, breakers and wiring devices, automation and controls, EV charging, tools and PPE from Maple Electric Supply, a Canadian-owned distributor.",
            cta: "Shop Maple Electric",
          },
  },
  {
    id: "cleverpays",
    name: "Cleverpays",
    logo: "/logos/cleverpays.png",
    url: "https://cleverpays.ca/payment-processing",
    urlFr: "https://cleverpays.ca/fr/payment-processing",
    label: "Sponsored",
    markets: ["CA"],
    placements: EVERYWHERE,
    // Site-wide; ahead of the other general sponsors where a trade bills customers on site.
    // Not on a public tender for those trades: governments pay by cheque or EFT, so it rotates as a general one there.
    score: (ctx, trades) => (overlaps(trades, CARD_HEAVY) && !(ctx.placement === "rfp_detail" && ctx.publicTender) ? 2 : 1),
    creative: (ctx) =>
      fr(ctx)
        ? {
            headline: "Faites-vous payer avant de quitter le chantier",
            body: "Des terminaux de paiement que votre équipe apporte sur le chantier, et des factures que vos clients peuvent payer le jour où ils les reçoivent. Traitement des paiements par Cleverpays.",
            cta: "Voir comment ça fonctionne",
          }
        : {
            headline: "Get paid before you leave the site",
            body: "Card terminals your crew can take to the job, and invoices customers can pay the day they arrive. Payment processing from Cleverpays.",
            cta: "See how it works",
          },
  },
  {
    id: "talkerstein",
    name: "Talkerstein Consulting Group",
    logo: "/logos/talkerstein-consulting.png",
    url: "https://talkerstein.com",
    label: "Sponsored vendor",
    markets: ["CA", "US"],
    placements: EVERYWHERE,
    // Site-wide, except public tender pages: those already carry Talkerstein's
    // bid-help card (components/public/bid-help-card), so a slot would repeat it.
    score: (ctx) => (ctx.placement === "rfp_detail" && ctx.publicTender ? 0 : 1),
    // talkerstein.com has no French version, so French readers land on the English site.
    creative: (ctx) =>
      fr(ctx)
        ? {
            headline: "Les gestionnaires immobiliers vérifient votre entreprise avant d'appeler",
            body: "Talkerstein crée le site Web, l'image de marque et la fiche Google qui donnent à un entrepreneur l'air d'une entreprise établie, et met l'IA au service de votre entreprise. Basée à Toronto.",
            cta: "Voir ce qui est inclus",
          }
        : {
            headline: "Property managers check you out before they call",
            body: "Talkerstein builds the website, brand and Google profile that make a trade look established, plus AI implementation for your business. Based in Toronto.",
            cta: "See what's included",
          },
  },
  {
    id: "mondialpay",
    name: "MondialPay",
    logo: "/logos/mondialpay.png",
    url: "https://mondialpay.ca/",
    urlFr: "https://mondialpay.ca/fr/",
    label: "Sponsored",
    // U.S. pages too (Rishon, Dec 8 2026: MondialPay signs U.S. merchants). Cleverpays stays
    // Canada-only: its own site says it serves Canadian businesses.
    markets: ["CA", "US"],
    placements: EVERYWHERE,
    // Site-wide general sponsor: shares pages with the other general ones by
    // rotation, and stays below Cleverpays on the trades that bill customers on site.
    score: () => 1,
    // Claims from mondialpay.ca (read 8 Dec 2026): it sells Square point of sale.
    creative: (ctx) =>
      fr(ctx)
        ? {
            headline: "Un point de vente qui tient dans la poche",
            body: "MondialPay offre le point de vente Square : acceptez les paiements en personne et en ligne, planifiez les quarts et suivez les heures de votre équipe.",
            cta: "Parler à un expert",
          }
        : {
            headline: "A point of sale that fits in your pocket",
            body: "MondialPay offers Square point of sale: take payments in person and online, schedule shifts and track your team's hours.",
            cta: "Talk to an expert",
          },
  },
  {
    id: "archimat",
    name: "Archimat",
    logo: "/logos/archimat.png",
    url: "https://www.archimat.ca/pages/for-contractors",
    urlFr: "https://www.archimat.ca/fr/pages/for-contractors",
    label: "Sponsored",
    markets: ["CA"],
    placements: EVERYWHERE,
    // Wins Quebec flooring, kitchen and bath work; a general sponsor on every other Quebec page.
    score: (ctx, trades) => {
      const turf = houseTurf(ctx, trades);
      if (turf === "archimat") return 3;
      // Kidicare and Inspera are related companies: their pages are never Archimat's.
      return !turf && normalizeRegion(ctx.province) === "Quebec" ? 1 : 0;
    },
    creative: (ctx, trades) =>
      fr(ctx)
        ? {
            headline: ctx.placement === "rfp_detail" && houseTurf(ctx, trades) === "archimat" ? "Vous chiffrez la céramique et les planchers de ce projet?" : "Céramique et planchers pour vos chantiers au Québec",
            body: "Archimat, à Montréal : céramique, planchers, cuisine et salle de bain, avec un programme pour entrepreneurs : prix de volume, soumissions sur mesure, calcul des matériaux et livraison au chantier.",
            cta: "Voir le programme entrepreneurs",
          }
        : {
            headline: ctx.placement === "rfp_detail" && houseTurf(ctx, trades) === "archimat" ? "Pricing the tile and flooring on this job?" : "Tile and flooring for Quebec jobs",
            body: "Archimat in Montreal sells tile, flooring, kitchen and bath, with a contractor program: volume pricing, custom quotes, material calculations and job site delivery.",
            cta: "See the contractor program",
          },
  },
  {
    id: "kidicare",
    name: "Kidicare",
    logo: "/logos/kidicare.png",
    url: "https://kidicare.ca/pages/wholesale",
    urlFr: "https://kidicare.ca/fr/pages/wholesale",
    label: "Sponsored",
    markets: ["CA"],
    placements: ["rfp_detail", "major_projects"],
    // Below trade-specific sponsors (3), above the general ones (1 to 2).
    score: (ctx, trades) => (houseTurf(ctx, trades) === "kidicare" ? 2.5 : 0),
    creative: (ctx) =>
      fr(ctx)
        ? {
            headline: "Vous construisez ou rénovez une garderie?",
            body: "Kidicare fabrique au Québec du mobilier de garderie pour les centres de partout au Canada, avec un service clé en main pour les nouveaux centres (aménagement, ébénisterie sur mesure, installation) et des prix de volume.",
            cta: "Voir les prix de volume",
          }
        : {
            headline: "Building or renovating a daycare?",
            body: "Kidicare makes daycare furniture in Quebec for centres across Canada, with a turnkey service for new centres (layout, custom millwork, installation) and volume pricing.",
            cta: "See volume pricing",
          },
  },
  {
    id: "inspera",
    name: "Inspera Workplace",
    logo: null,
    url: "https://inspera.ca/",
    label: "Sponsored",
    markets: ["CA"],
    placements: ["rfp_detail", "major_projects"],
    off: 'inspera.ca shows "store unavailable" (checked 2 Dec and again 8 Dec 2026). Recheck this copy against the live site before turning it on.',
    score: (ctx, trades) => (houseTurf(ctx, trades) === "inspera" ? 2.5 : 0),
    creative: (ctx) =>
      fr(ctx)
        ? {
            headline: "Vous meublez un aménagement de bureaux?",
            body: "Inspera Workplace fournit des programmes de mobilier commercial et accompagne les équipes d'installations et d'approvisionnement à Toronto, Montréal et Calgary.",
            cta: "Demander une soumission",
          }
        : {
            headline: "Furnishing an office fit-out?",
            body: "Inspera Workplace supplies commercial furniture programs, with RFP support for facilities and procurement teams in Toronto, Montreal and Calgary.",
            cta: "Request a furniture quote",
          },
  },
];

export interface PickedSponsor {
  sponsor: {
    /** /go/<id>: a house id or a paid sponsor's slug. */
    id: string;
    name: string;
    logo: string | null;
    url: string;
    label: Sponsor["label"];
    paid: boolean;
  };
  creative: Creative;
  /** Trade slug the unit counts under ("" when none). */
  trade: string;
}

/**
 * The one sponsor for this page or email: the PAID sponsor holding the
 * trade × province slot (ctx.paid, from lib/sponsors/data), else the best
 * relevant house sponsor, else null.
 */
export function pickSponsor(ctx: SponsorContext): PickedSponsor | null {
  const market = ctx.market ?? "CA";
  const pageTrades = (ctx.categories ?? []).map(tradeSlug).filter(Boolean);
  if (ctx.paid?.length) {
    const p = matchPaidSponsor(
      { placement: ctx.placement, country: market, trades: pageTrades, province: ctx.province, anyTrade: ctx.anyTrade, seed: ctx.seed },
      ctx.paid,
    );
    if (p) {
      const copy = sponsorCopy(p, ctx.lang ?? "en");
      return {
        sponsor: { id: p.slug, name: p.name, logo: p.logoUrl, url: p.url, label: "Sponsored", paid: true },
        creative: { headline: copy.headline, body: copy.message, cta: copy.cta },
        trade: p.trades.find((t) => pageTrades.includes(t)) ?? p.trades[0] ?? "",
      };
    }
  }
  const house = pickHouseSponsor(ctx);
  if (!house) return null;
  const { id, name, logo, url, label } = house.sponsor;
  return { sponsor: { id, name, logo, url, label, paid: false }, creative: house.creative, trade: pageTrades[0] ?? "" };
}

/** The single best HOUSE sponsor for this context, or null when none is relevant. */
export function pickHouseSponsor(ctx: SponsorContext): { sponsor: Sponsor; creative: Creative } | null {
  const market = ctx.market ?? "CA";
  const trades = (ctx.categories ?? []).map(tradeSlug);
  const scored = SPONSORS.filter((s) => !s.off && !ctx.exclude?.includes(s.id) && s.placements.includes(ctx.placement) && s.markets.includes(market))
    .map((s) => ({ s, score: s.score({ ...ctx, market }, trades) }))
    .filter((x) => x.score > 0);
  if (!scored.length) return null;
  const best = Math.max(...scored.map((x) => x.score));
  const top = scored.filter((x) => x.score === best).map((x) => x.s);
  // Ties rotate by page, so sponsors share the inventory evenly.
  const sponsor = top[hash(`${ctx.seed ?? ""}|${ctx.placement}`) % top.length];
  return { sponsor, creative: sponsor.creative({ ...ctx, market }, trades) };
}

/** A house sponsor that is switched on (an off one's /go link goes home). */
export function sponsorById(id: string): Sponsor | undefined {
  return SPONSORS.find((s) => s.id === id && !s.off);
}

/** Tracked outbound link: /go/<slug>?p=<placement>&t=<trade>&r=<province>, plus l=fr from a French page. */
export function sponsorHref(id: string, placement: Placement, trade?: string | null, base = "", region?: string | null, lang?: string | null): string {
  const q = new URLSearchParams({ p: placement });
  if (trade) q.set("t", tradeSlug(trade));
  if (region) q.set("r", tradeSlug(region));
  if (lang === "fr") q.set("l", "fr");
  return `${base}/go/${id}?${q}`;
}

/** Where a house sponsor's link goes: its French page for a French reader when it has one. */
export function sponsorUrlFor(s: { url: string; urlFr?: string }, lang?: string | null): string {
  return lang === "fr" && s.urlFr ? s.urlFr : s.url;
}

/** Destination with UTM tags so the sponsor sees PMRFP traffic in their own analytics. */
export function sponsorDestination(s: { url: string }, placement: Placement, trade?: string | null): string {
  const u = new URL(s.url);
  u.searchParams.set("utm_source", "pmrfp");
  u.searchParams.set("utm_medium", "sponsored");
  u.searchParams.set("utm_campaign", placement);
  if (trade) u.searchParams.set("utm_content", tradeSlug(trade));
  return u.toString();
}
