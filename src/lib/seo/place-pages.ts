/**
 * Which place pages belong in search engines: /trades/<trade>/<place> and
 * /regions/<place>. Pure rules, shared by the page (its robots tag), the
 * sitemap and the admin report, so the three can't disagree.
 *
 * A page that isn't indexable still opens and its links still work. It carries
 * noindex with its own canonical, and the sitemap leaves it out. It turns back
 * on by itself when it gets something of its own to show.
 *
 * Why: two places can end up with the same companies and the same tenders. One
 * page per distinct list is enough for search engines; the others stay open
 * for visitors.
 */

/** Companies that open a page on their own (see lib/data/trade-city MIN_VENDORS). */
export const MIN_INDEX_COMPANIES = 2;
/** Tenders and past contracts that open a page on their own (MIN_LISTINGS). */
export const MIN_INDEX_LISTINGS = 3;

export type PlaceReason =
  /** Indexable: enough open tenders and past contracts, and not just a copy of a smaller place's page. */
  | "own-tenders"
  /** Indexable: a list of companies no other page for this trade has. */
  | "own-companies"
  /** Every tender is already on a more specific place's page, and no company is new. */
  | "same-tenders-as-smaller-place"
  /** The same companies (and tenders, if any) as another place's page for this trade. */
  | "same-list-as-another-place"
  /** Opened by profiles that are themselves kept out of search. */
  | "companies-too-thin"
  /** A province or state opened only by companies: that is no evidence of a local market. */
  | "province-companies-only"
  /** Region page: nothing, or next to nothing, in that place. */
  | "too-little";

export interface IndexDecision {
  indexable: boolean;
  reason: PlaceReason;
  /** The place whose page carries the same content, for the two "same" reasons. */
  sameAs?: string;
}

/** What the rule needs to know about one trade × place page. */
export interface TradePlace {
  trade: string;
  place: string;
  /** Slugs of the companies listed on it. */
  companies: readonly string[];
  /** Slugs of its open tenders and past contracts. */
  listings: readonly string[];
}

export interface PlaceFacts {
  /** Companies whose own profile is noindexed (lib/links getNoindexSlugs). */
  thinCompanies: ReadonlySet<string>;
  /** A province or state (or country), not a city or a metro area. */
  isProvince: (place: string) => boolean;
  /** The place itself, then each region above it. */
  ancestry: (place: string) => readonly string[];
}

const signature = (slugs: readonly string[]) => [...slugs].sort().join(",");

/** One decision per page, in the order given. */
export function decideTradePlaces(pages: readonly TradePlace[], facts: PlaceFacts): IndexDecision[] {
  const solid = pages.map((p) => p.companies.filter((c) => !facts.thinCompanies.has(c)));

  // How big each place is on PMRFP: distinct companies over all trades. Picks
  // which of several identical lists stays: the place with the most companies.
  // The choice can move when one place overtakes another.
  const companiesIn = new Map<string, Set<string>>();
  pages.forEach((p, i) => {
    const all = companiesIn.get(p.place) ?? new Set<string>();
    for (const c of solid[i]) all.add(c);
    companiesIn.set(p.place, all);
  });
  const size = (place: string) => companiesIn.get(place)?.size ?? 0;
  const depth = (place: string) => facts.ancestry(place).length;

  const byTenders = new Map<string, number[]>();
  const byList = new Map<string, number[]>();
  const add = (map: Map<string, number[]>, key: string, i: number) => map.set(key, [...(map.get(key) ?? []), i]);
  // Worked out once per page: a big board makes these long to sort.
  const tendersKey = pages.map((p) => `${p.trade}|${signature(p.listings)}`);
  const listKey = tendersKey.map((key, i) => `${key}|${signature(solid[i])}`);
  pages.forEach((p, i) => {
    if (p.listings.length) add(byTenders, tendersKey[i], i);
    add(byList, listKey[i], i);
  });

  // A bigger area that only repeats a place inside it: the most specific page keeps the content.
  const repeats = pages.map((page, i): number | undefined => {
    if (!page.listings.length) return undefined;
    return byTenders.get(tendersKey[i])!
      .filter((j) => j !== i && facts.ancestry(pages[j].place).slice(1).includes(page.place) &&
        solid[i].every((c) => pages[j].companies.includes(c)))
      .sort((a, b) => depth(pages[b].place) - depth(pages[a].place))[0];
  });

  return pages.map((page, i): IndexDecision => {
    const inner = repeats[i];
    if (inner !== undefined) return { indexable: false, reason: "same-tenders-as-smaller-place", sameAs: pages[inner].place };
    if (page.listings.length >= MIN_INDEX_LISTINGS) return { indexable: true, reason: "own-tenders" };
    if (facts.isProvince(page.place)) return { indexable: false, reason: "province-companies-only" };
    if (solid[i].length < MIN_INDEX_COMPANIES) return { indexable: false, reason: "companies-too-thin" };
    // Pages already set aside above can't be the one that stays, or none would.
    const twins = byList.get(listKey[i])!.filter((j) => repeats[j] === undefined && !facts.isProvince(pages[j].place));
    // An area never beats a place inside it, however many companies it has. Size decides between the rest.
    const mostSpecific = twins.filter((j) => !twins.some((k) => facts.ancestry(pages[k].place).slice(1).includes(pages[j].place)));
    const best = [...mostSpecific].sort((a, b) =>
      size(pages[b].place) - size(pages[a].place) || depth(pages[b].place) - depth(pages[a].place) ||
      pages[a].place.localeCompare(pages[b].place))[0];
    if (best !== i) return { indexable: false, reason: "same-list-as-another-place", sameAs: pages[best].place };
    return { indexable: true, reason: "own-companies" };
  });
}

/**
 * /regions/<place>: indexable with enough companies or listings of its own.
 * One ice-camp contract is not "Commercial property vendors & RFPs in Alaska".
 * `companies` = trade companies serving it that are in search themselves;
 * `listings` = everything the page lists there, open and past.
 */
export function decideRegion(input: { companies: number; listings: number }): IndexDecision {
  if (input.listings >= MIN_INDEX_LISTINGS) return { indexable: true, reason: "own-tenders" };
  if (input.companies >= MIN_INDEX_COMPANIES) return { indexable: true, reason: "own-companies" };
  return { indexable: false, reason: "too-little" };
}
