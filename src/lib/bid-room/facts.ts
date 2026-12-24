/**
 * What a Bid Room says about the tender, gathered from the same shared copies
 * and by the same rules as the public tender page: the two pages must never
 * give a member two different answers. Every read here is a cached snapshot,
 * and one that fails leaves its part out instead of the whole page.
 *
 * Nothing here decides who may see what: the page does (Trade Pro gets the
 * price range and the earlier contract, a free member gets only counts).
 */
import { matchProfile } from "@/lib/alerts/match";
import { listingCountry, regionCountryMap } from "@/lib/alerts/country";
import { loadBuyers } from "@/lib/buyers/load";
import { buyerPageForRfp, type BuyerPage } from "@/lib/buyers/model";
import { getAwardIndex } from "@/lib/data/award-intel";
import { getBoardIndex } from "@/lib/data/board-snapshot";
import { daysUntil } from "@/lib/data/fomo";
import { buyerFromSummary as awardBuyerFromSummary } from "@/lib/data/monthly-winners";
import { torontoToday } from "@/lib/data/monthly-winners-load";
import { canonicalProvince } from "@/lib/data/price-benchmarks";
import { loadBenchmarkData } from "@/lib/data/price-benchmarks-load";
import { getTaxonomyRows } from "@/lib/data/taxonomy";
import type { RfpListItem } from "@/lib/data/types";
import { loadOpenDataAwardRows } from "@/lib/open-data/load";
import { workTypeOf, type WorkType } from "@/lib/rfp-detail/facts";
import { specificIssuer } from "@/lib/rfp-detail/meta";
import { platformForListing, type GuidePlatform } from "@/lib/rfp-detail/platforms";
import { prepareFor, type PrepareItem } from "@/lib/rfp-detail/prepare";
import { findRetender, type RetenderResult } from "@/lib/rfp-detail/retender";
import { similarWorkFor, type SimilarWork } from "@/lib/rfp-detail/similar-work";
import { buyerFromSummary, cleanTenderTitle } from "@/lib/seo/rfp-meta";
import { isTownSource } from "@/lib/town-jobs/rules";
import { buyerDisplayName } from "@/lib/towns/claimable";
import { publicTenderSource } from "@/lib/tenders/sources";
import { displayText, displayTitle } from "@/lib/tenders/title";
import { rfpMarket } from "@/lib/visitor-geo";
import type { Locale } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";
import type { Fit } from "./build";
import type { RoomCompany, RoomTender } from "./store";

export interface TenderFacts {
  title: string;
  /** Quebec notices are written in French. */
  titleLang: "fr" | undefined;
  isPublic: boolean;
  /** A government or a town, whether we read its notice or it posted here itself. */
  publicBuyer: boolean;
  /** The listing's own "requirements" say what the bidder needs. Most public feeds put how the winner is picked there instead. */
  statesNeeds: boolean;
  country: "CA" | "US";
  /** English province or state name, for the checklist and the matching rules. */
  province: string | null;
  workType: WorkType | null;
  /** The buyer's name as shown; null when the listing names none. */
  buyer: string | null;
  /** The buyer's name in English, for matching against past awards. */
  buyerKey: string | null;
  prepare: PrepareItem[];
  /** The buyer works in French (a Quebec public body). A federal notice comes in both languages. */
  inFrench: boolean;
  /** The buyer's own link when it is listed with its permission. */
  permissionUrl: string | null;
  buyerPage: BuyerPage | null;
}

/**
 * The job from the member's own record, once it has left the public board. A
 * manager's job that closed or was awarded has no page any more, and that is
 * exactly when a member comes back to mark it won or lost.
 */
export function listingFromRoom(slug: string, t: RoomTender): RfpListItem {
  const days = daysUntil(t.deadline);
  return {
    slug,
    ...displayTitle(t.title, t.sourceType, { summary: t.summary }),
    summary: displayText(t.summary, t.sourceType),
    categories: t.categories,
    regionName: t.regionName,
    propertyTypeName: null,
    city: t.city,
    province: t.province,
    deadline: t.deadline,
    isDemo: false,
    photoUrls: [],
    status: t.open && (days === null || days >= 0) ? "open" : "closed",
    sourceType: t.sourceType,
  };
}

export async function tenderFacts(tender: RfpListItem, lang: Locale): Promise<TenderFacts> {
  const isPublic = tender.sourceType === "public_source";
  const source = publicTenderSource(tender.slug);
  const canadaBuys = source.key.startsWith("canadabuys");
  const country = rfpMarket(tender) === "US" ? "US" : "CA";
  // CanadaBuys is only the portal: it carries other governments' notices too, so it names no buyer.
  const oneIssuer = isPublic && !canadaBuys;
  const inNotice = isPublic ? (buyerFromSummary(tender.summary) ?? awardBuyerFromSummary(tender.summary)) : null;
  const named = inNotice ?? (oneIssuer ? specificIssuer(source.issuer) : null);
  // The name to show is in the page's language, like on the tender page; the English one is for matching.
  const shown = inNotice ?? (oneIssuer ? specificIssuer(getDictionary(lang).board.detail.sources[source.key]?.issuer ?? source.issuer) : null);
  const buyerPage = isPublic && country === "CA" ? await loadBuyers().then((b) => buyerPageForRfp(b.pages, tender, named)).catch(() => null) : null;
  const title = cleanTenderTitle(tender.title);
  const workType = workTypeOf(title);
  const province = canonicalProvince(tender.province) ?? canonicalProvince(tender.regionName) ?? buyerPage?.province ?? null;
  const publicBuyer = isPublic || isTownSource(tender.sourceType);
  const sam = isPublic && source.key === "sam";
  const { items: prepare } = prepareFor({ province: province ?? tender.province, federal: sam, workType, publicBuyer });
  return {
    title,
    titleLang: isPublic && source.key === "seao" ? "fr" : undefined,
    isPublic,
    publicBuyer,
    statesNeeds: !isPublic || sam,
    country,
    province,
    workType,
    buyer: buyerPage ? buyerDisplayName(buyerPage, lang) : shown,
    buyerKey: buyerPage?.buyer.name ?? named,
    prepare,
    inFrench: !canadaBuys && prepare.some((p) => p.key === "formsQuebec"),
    permissionUrl: isPublic ? (source.permission?.officialUrl ?? null) : null,
    buyerPage,
  };
}

/** The platform guide for this tender's official link, by the tender page's rule. */
export function guideFor(tender: RfpListItem, facts: TenderFacts, officialUrl: string | null): GuidePlatform | null {
  if (!facts.isPublic) return null;
  return platformForListing({ officialUrl: officialUrl ?? facts.permissionUrl, sourceKey: publicTenderSource(tender.slug).key, buyerPlatforms: facts.buyerPage?.buyer.platforms });
}

export interface PastPrices {
  similar: SimilarWork | null;
  earlier: RetenderResult | null;
}

/** What similar work sold for, and an earlier contract that looks like this one. */
export async function pastPrices(tender: RfpListItem, facts: TenderFacts): Promise<PastPrices> {
  const [awards, openData, bench] = await Promise.all([
    getAwardIndex().catch(() => []),
    loadOpenDataAwardRows().catch(() => []),
    facts.isPublic && facts.buyerKey ? loadBenchmarkData().catch(() => null) : null,
  ]);
  return {
    similar: similarWorkFor(tender, [...awards, ...openData], torontoToday()),
    earlier: bench
      ? findRetender(
          { slug: tender.slug, title: facts.title, categories: tender.categories, province: facts.province, deadline: tender.deadline, buyer: facts.buyerKey, country: facts.country },
          bench.awards,
          bench.today,
        )
      : null,
  };
}

/**
 * How the member's profile lines up with the tender, by the rule the daily
 * alert email uses (lib/alerts/match). "unknown" says nothing rather than
 * guess: the tender has no trade or region on it, it is no longer on the
 * board, or it is filed for a whole province and the member serves one city
 * in it.
 */
export async function fitFor(tender: RfpListItem, company: RoomCompany | null): Promise<{ trade: Fit; area: Fit }> {
  const unknown = { trade: "unknown", area: "unknown" } as const;
  if (!company) return unknown;
  const [index, rows] = await Promise.all([getBoardIndex().catch(() => null), getTaxonomyRows("regions").catch(() => null)]);
  const row = index?.get(tender.slug);
  if (!row || !rows) return unknown;
  const regions = rows.map((r) => ({ ...r, parent_id: r.parent_id ?? null }));
  const byRegion = regionCountryMap(regions);
  const profile = matchProfile(company.categoryIds, company.regionIds, regions, byRegion);
  const trade: Fit = !company.categoryIds.length ? "unset" : !row.categoryIds.length ? "unknown" : row.categoryIds.some((c) => profile.categories.has(c)) ? "yes" : "no";
  const area = ((): Fit => {
    if (!company.regionIds.length) return "unset";
    if (!profile.countries.has(listingCountry(row, byRegion))) return "no";
    if (!row.regionId) return "unknown";
    if (profile.regions.has(row.regionId)) return "yes";
    const parentOf = new Map(regions.map((r) => [r.id, r.parent_id]));
    const above = new Set<string>();
    for (const own of company.regionIds) {
      for (let id = parentOf.get(own); id && !above.has(id); id = parentOf.get(id)) above.add(id);
    }
    return above.has(row.regionId) ? "unknown" : "no";
  })();
  return { trade, area };
}
