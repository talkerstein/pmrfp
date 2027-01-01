import type { Metadata } from "next";
import { isUsState } from "@/lib/geo";
import Image from "next/image";
import { notFound } from "next/navigation";
import { BidHelpCard } from "@/components/public/bid-help-card";
import { TrustDisclaimer } from "@/components/public/trust-disclaimer";
import { SaveButton } from "@/components/dashboard/save-button";
import { loadSavedRfps } from "@/lib/d1/saved-page";
import { ExpressInterestDialog } from "@/components/forms/express-interest-dialog";
import { BidChecklist } from "@/components/public/bid-checklist";
import { GcPackageCta } from "@/components/public/gc-package-cta";
import { KeyFacts, type Fact } from "@/components/rfp-detail/key-facts";
import { ProCta } from "@/components/rfp-detail/blocks";
import { PlainSummary } from "@/components/rfp-detail/plain-summary";
import { ChangeLog } from "@/components/rfp-detail/change-log";
import { BuyerProfile } from "@/components/rfp-detail/buyer-profile";
import { SimilarWorkCard } from "@/components/rfp-detail/similar-work";
import { RetenderCard } from "@/components/rfp-detail/retender";
import { PrepareChecklist } from "@/components/rfp-detail/prepare-checklist";
import { PurchasingRules } from "@/components/rfp-detail/purchasing-rules";
import { PlatformGuide } from "@/components/rfp-detail/platform-guide";
import { RelatedBlock } from "@/components/rfp-detail/related-block";
import { ProGateCta } from "@/components/trial/pro-gate-cta";
import { insightsUi } from "@/lib/insights/ui-copy";
import { buttonVariants } from "@/components/ui/button";
import { buildRfpMeta, metaBuyer, metaKindOf, specificIssuer } from "@/lib/rfp-detail/meta";
import { buyerKindOf, countdownOf, statedValue, workTypeOf } from "@/lib/rfp-detail/facts";
import { similarWorkFor, similarWorkView } from "@/lib/rfp-detail/similar-work";
import { findRetender, retenderView } from "@/lib/rfp-detail/retender";
import { loadRfpChanges } from "@/lib/rfp-detail/changes";
import { prepareFor } from "@/lib/rfp-detail/prepare";
import { hasRules, purchasingRulesFor } from "@/lib/rfp-detail/purchasing";
import { platformForListing } from "@/lib/rfp-detail/platforms";
import { moreFromBuyer, sameTradeNearby } from "@/lib/rfp-detail/related";
import { buyerOffice, buyerProfileData } from "@/lib/rfp-detail/buyer-profile";
import { valueLabel } from "@/lib/rfp-detail/format";
import { getManagedPagesSnapshot } from "@/lib/towns/managed-data";
import { trialsOpen } from "@/lib/entitlement/server";
import { gateOffer, whoFromSession } from "@/lib/entitlement/gate";
import type { TrialSource } from "@/lib/entitlement/trial";
import { loadBenchmarkData } from "@/lib/data/price-benchmarks-load";
import { torontoToday } from "@/lib/data/monthly-winners-load";
import { canonicalProvince } from "@/lib/data/price-benchmarks";
import { frenchProvinceWhere, shownTenderSummary } from "@/lib/tenders/summary-lang";
import { WhoElseBidPanel } from "@/components/intel/who-else-bid";
import { whoElseBidForBoardSlug } from "@/lib/bid-results/load";
import { SponsorSlot } from "@/components/sponsors/sponsor-slot";
import { AdSlot } from "@/components/ads/ad-slot";
import { opportunityContext } from "@/lib/ads/context";
import { getSponsorSnapshot } from "@/lib/sponsors/data";
import { ListingMatches } from "@/components/public/listing-matches";
import { BidAlertBox } from "@/components/growth/bid-alert-box";
import { canOpenOfficialLink, canSaveRfps, FREE_SAVE_ROLES, viewerOf } from "@/lib/access/free-actions";
import { relatedOpenListings } from "@/lib/data/related-listings";
import { PaywallPlans } from "@/components/v3-pages/paywall-plans";
import { PriceLine } from "@/components/v3-pages/price";
import { winnerKey, winnersFromRfps } from "@/lib/data/winners";
import { getFullRfp, getPublicTenderNoticeUrl, getRfpTeaser } from "@/lib/data/rfps";
import { publicRfpPhotoSource } from "@/lib/d1/public-asset-preview";
import { isVpsLiveCustomerAuth } from "@/lib/d1/staging-config";
import { listAllRfpsCached } from "@/lib/data/trade-city";
import { loadBuyers } from "@/lib/buyers/load";
import { buyerPageForRfp, findBuyerPage } from "@/lib/buyers/model";
import { buyerKey, parseBuyerKey } from "@/lib/towns/managed";
import { FollowPill } from "@/components/follows/blocks";
import { BuyerOfficeBlock } from "@/components/buyers/buyer-office";
import { buyerDisplayName } from "@/lib/towns/claimable";
import { inSentence } from "@/lib/towns/names";
import { buyerFromSummary as awardBuyerFromSummary } from "@/lib/data/monthly-winners";
import { getCategories, getRegions } from "@/lib/data/taxonomy";
import { getSession, hasActiveTradeAccess } from "@/lib/access/access";
import { isServiceConfigured, isSupabaseConfigured } from "@/lib/supabase/config";
import { createServiceClient } from "@/lib/supabase/service";
import { isPmJobSource } from "@/lib/pm-jobs/rules";
import { respondStateFor } from "@/lib/pm-jobs/server";
import { readVpsRfpRespondState } from "@/lib/d1/vps-rfp-interest";
import { isTownSource } from "@/lib/town-jobs/rules";
import { loadNativeManagedTownJob } from "@/lib/town-jobs/native-management";
import { getTownListing } from "@/lib/town-jobs/public-data";
import { TownAsideCtas, TownHeroCtas, TownListingBody, townTag } from "@/components/towns/jobs/listing";
import { publicTenderCountry, publicTenderSource } from "@/lib/tenders/sources";
import { localizeCredit } from "@/lib/data-credits";
import { RecordFooter } from "@/components/public/record-footer";
import { TrackListingView } from "@/components/track";
import { awardNoticeUrl } from "@/lib/tenders/awards";
import { closedArchiveAward, closedArchiveNoticeUrl } from "@/lib/tenders/closed-archive";
import { closingDayPassed, daysLeft } from "@/lib/data/closing-day";
import { daysUntil, parseAward } from "@/lib/data/fomo";
import { lastReadOn, publicFeedDates } from "@/lib/feeds/freshness";
import { tradePhotoForName } from "@/lib/photos";
import { signUpHrefForPlan } from "@/lib/billing/plan-intent";
import { upgradeInterval } from "@/lib/billing/checkout-flow";
import { isIndexableRfp } from "@/lib/seo/rfp-indexing";
import { buyerFromSummary, cleanTenderTitle, clip } from "@/lib/seo/rfp-meta";
import { JsonLd, breadcrumbSchema } from "@/lib/seo/jsonld";
import { getBidCheckBySlug } from "@/lib/bid-check/data";
import { getOpenRfpCounts } from "@/lib/data/rfp-counts";
import { isGcPackage, sourceTypeLabel, tradeWords } from "@/lib/gc/packages";
import { getAwardById, listPackagesForAward } from "@/lib/gc/data";
import { getAwardIndex } from "@/lib/data/award-intel";
import { loadOpenDataAwardRows } from "@/lib/open-data/load";
import { benchmarkView } from "@/lib/data/price-benchmarks";
import { benchmarkForListing, benchmarkPath } from "@/lib/data/price-benchmarks-load";
import { PriceBenchmarkCard } from "@/components/benchmarks/price-benchmark-card";
import { BidPositioningCard } from "@/components/insights/bid-positioning-card";
import { positioningForListing } from "@/lib/insights/load";
import { positioningView } from "@/lib/insights/positioning";
import { entitlementsOf } from "@/lib/insights/gating";
import { pickSponsor, type SponsorContext } from "@/lib/sponsors/registry";
import { rfpMarket } from "@/lib/visitor-geo";
import { PRICING } from "@/lib/site";
import type { RfpListItem } from "@/lib/data/types";
import { getLang, getT, setLangFrom } from "@/i18n/server";
import { getDictionary } from "@/i18n/dictionaries";
import { hasLocale, localizePath, type Locale } from "@/i18n/config";
import { alternatesFor } from "@/i18n/metadata";
import { fmt as fill, formatDate, formatNumber, plural } from "@/i18n/format";
import { propertyTypeName, regionName, tradeName } from "@/i18n/terms";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ lang: string; slug: string }>;
}): Promise<Metadata> {
  const { lang: raw, slug } = await params;
  const lang: Locale = hasLocale(raw) ? raw : "en";
  const dict = getDictionary(lang);
  const m = dict.rfpDepth.meta;
  const rfp = await getRfpTeaser(slug, { archived: true });
  if (!rfp) return { title: m.notFound };
  // Full tender name + city in the title (what searchers type, cut at a whole
  // word), buyer and closing date up front in the description (what bidders
  // check first). The wording follows the kind of listing: a public tender is
  // never described as a property manager's (lib/rfp-detail/meta).
  const src = rfp.sourceType === "public_source" ? publicTenderSource(rfp.slug) : null;
  const issuer = src ? (dict.board.detail.sources as Record<string, { issuer?: string } | undefined>)[src.key]?.issuer ?? src.issuer : null;
  const { title, description } = buildRfpMeta({
    t: m,
    kind: metaKindOf(rfp),
    title: rfp.title,
    buyer: metaBuyer(rfp, issuer, src?.key),
    city: rfp.city,
    province: rfp.province ? regionName(rfp.province, lang) : null,
    date: rfp.deadline && !pulledEarly(rfp) ? fmt(rfp.deadline, lang) : null,
    // A province on its own takes its own French preposition ("au Québec"), as on the page.
    where: frenchProvinceWhere(lang, rfp.city ? null : canonicalProvince(rfp.province)),
  });
  return {
    title,
    description,
    // ?view=locked and tracking params were being indexed as duplicates.
    alternates: alternatesFor(lang, `/rfps/${rfp.slug}`),
    ...(isIndexableRfp(rfp) ? {} : { robots: { index: false, follow: true } }),
  };
}

function fmt(d: string | null, lang: Locale) {
  return d ? formatDate(d, lang, { month: "long", day: "numeric", year: "numeric" }) : "—";
}

/**
 * A public tender that left the buyer's feed before its closing date, so that date isn't shown as the day it closed.
 * Known only until the date passes: the day the import archived it isn't read, so after that the page gives the old date again.
 */
const pulledEarly = (r: Pick<RfpListItem, "status" | "sourceType" | "deadline" | "province">) =>
  r.status !== "open" && r.sourceType === "public_source" && !closingDayPassed(r.deadline, r.province);

const LockIcon = ({ size = 16, stroke = "#1B1D3A" }: { size?: number; stroke?: string }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke={stroke} strokeWidth="2.2" aria-hidden><rect x="3" y="7" width="10" height="7" rx="2" /><path d="M5.5 7V5a2.5 2.5 0 015 0v2" /></svg>
);
const Bookmark = ({ stroke = "#91F2CF" }: { stroke?: string }) => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke={stroke} strokeWidth="2" aria-hidden><path d="M4 2h8v12l-4-3-4 3z" /></svg>
);
const LOCKED_ICONS = [
  "M4 2.5h7l3 3V15.5H4zM6.5 8h5M6.5 11h5",
  "M9 2.5v8M5.5 7.5L9 11l3.5-3.5M3 14.5h12",
  "M9 9a3 3 0 100-6 3 3 0 000 6zM3 15.5c.6-3 3-4.5 6-4.5s5.4 1.5 6 4.5",
];

export default async function RfpDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  await setLangFrom(params);
  const t = getT("board").detail;
  const tb = getT("board");
  const v = getT("v3Pages").detail;
  const lang = getLang();
  const L = (p: string) => localizePath(p, lang);
  // Counts: raw in English (as before), grouped the local way elsewhere.
  const num = (n: number) => (lang === "en" ? String(n) : formatNumber(n, lang));
  // "$120,000 CAD" from award summaries: as-is in English, "120 000 $ CAD" in French, "$120,000 CAD" in Spanish.
  const money = (val: string) => {
    if (lang === "en") return val;
    const n = Number(val.replace(/[^\d]/g, ""));
    return n ? fill(t.moneyCad, { n: formatNumber(n, lang) }) : val;
  };
  const budget = (n: number | null | undefined) =>
    n == null ? "—" : lang === "en" ? n.toLocaleString() : formatNumber(n, lang);
  const trade = (name: string) => tradeName(name, lang);
  const { slug } = await params;
  const sp = await searchParams;
  // On the live site every read is a trip to the database, so the reads on this page start
  // together wherever one doesn't need another's answer (test/unit/member-pages-read-together.test.tsx).
  const [teaser, session] = await Promise.all([getRfpTeaser(slug, { archived: true }), getSession()]);
  if (!teaser) notFound();

  const configured = isVpsLiveCustomerAuth() || isSupabaseConfigured();
  const access = await hasActiveTradeAccess();
  // A public buyer's job (PMRFP for Towns): free and never behind the paywall, with its Q&A and addenda.
  const town = isTownSource(teaser.sourceType) ? await getTownListing(slug) : null;
  // The posting town sees "Manage this post" instead of the respond button.
  let townManageHref: string | null = null;
  if (town && session?.organization?.organization_type === "public_buyer") {
    const owner = isVpsLiveCustomerAuth()
      ? await loadNativeManagedTownJob(session.userId,town.post.id).catch(() => null)
      : isServiceConfigured() ? (await createServiceClient().from("rfp_posts").select("posted_by_organization_id")
          .eq("id",town.post.id).maybeSingle<{posted_by_organization_id:string|null}>()).data : null;
    if (owner?.posted_by_organization_id === session.organization.id) townManageHref = `/buyer-dashboard/jobs/${town.post.id}`;
  }
  const townViewer = { signedIn: Boolean(session), userId: session?.userId ?? null, organizationId: session?.organization?.id ?? null };
  const forceLocked = sp.view === "locked";
  const showFull = configured ? access : !forceLocked;
  const full = showFull ? await getFullRfp(slug) : null;

  // Match-proof before the paywall: real liquidity in their region before
  // asking them to pay. Count queries on the public teaser view only.
  let regionMatchCount = 0;
  let totalOpenCount = 0;
  if (!showFull) {
    // Country-first: "N other open contracts" counts the listing's own country only.
    const counts = await getOpenRfpCounts(teaser.regionName, teaser.slug, rfpMarket(teaser));
    totalOpenCount = counts.totalOpen;
    regionMatchCount = counts.regionMatchCount;
  }
  const teaserIsOpen = teaser.status === "open";
  const isPublicTender = teaser.sourceType === "public_source";
  const tenderSource = publicTenderSource(teaser.slug);
  // Issuer, portal, bid label and credit line in the visitor's language (English: the lib as-is).
  // A source without its own copy still gets its licence credit translated (lib/data-credits).
  const sourceCopy = t.sources[tenderSource.key] as (typeof t.sources)[string] | undefined;
  const source = { ...tenderSource, ...sourceCopy, attribution: sourceCopy?.attribution ?? localizeCredit(tenderSource.attribution, lang) };
  const portalName = source.portal.replace(/^(the|le|la|les|el|los|las) /i, "");
  // The one body a feed's notices come from ("the City of Toronto"), for feeds that have a single issuer.
  // CanadaBuys is only the portal: it carries other governments' notices too, so it names no buyer.
  const singleIssuer = isPublicTender && !tenderSource.key.startsWith("canadabuys");
  const issuerBuyer = singleIssuer ? specificIssuer(source.issuer) : null;
  // The English name matches the buyer directory whatever the page's language.
  const issuerBuyerEn = singleIssuer ? specificIssuer(tenderSource.issuer) : null;
  // Listed with the buyer's own permission (lib/tenders/city-sources): the
  // official posting and the procurement contact are open to every visitor,
  // signed in or not, free or paid.
  const permission = isPublicTender ? (tenderSource.permission ?? null) : null;
  // Quebec SEAO notices are published in French; say so to Google and screen readers.
  const noticeLang = isPublicTender && tenderSource.key === "seao" ? "fr" : undefined;
  // Our SEAO sentence is English in storage; show it in the page language (lib/tenders/summary-lang).
  const shownSummary = teaser.summary ? shownTenderSummary(teaser.summary, lang) : null;
  // Past public contracts aren't biddable: show who won and for how much, never a paywall or a "bid" button.
  const isAward = isPublicTender && tenderSource.past;
  const awardUrl = !isAward
    ? null
    : tenderSource.key === "awards"
      ? awardNoticeUrl(teaser.slug.split("-cba-").pop() ?? "")
      : (full?.sourceUrl ?? null);
  const award = isAward ? parseAward(teaser.summary) : null;
  // Past its deadline but not an award notice: say so plainly and point at what's open.
  const isClosed = !isAward && !teaserIsOpen;
  const endedEarly = isClosed && pulledEarly(teaser);
  const closedHeading = endedEarly ? fill(t.closed.early, { portal: source.portal }) : fill(t.closed.title, { date: fmt(teaser.deadline, lang) });
  // A real closed tender from the buyer's historical open data: official
  // notice for everyone (nothing to bid on), plus the real award if one exists.
  const closedArchive = isClosed && isPublicTender && Boolean(tenderSource.closedArchive);
  const closedNotice = closedArchive ? closedArchiveNoticeUrl(teaser.slug) : null;
  const closedAward = closedArchive ? closedArchiveAward(teaser.summary) : null;
  const locked = !town && !isAward && !isClosed && !(showFull && full);
  // An open listing that isn't a town's own post gets the depth blocks (summary, buyer, similar work …).
  const openListing = !town && !isAward && !isClosed;
  // Free with an account (lib/access/free-actions): save, and a public tender's official notice.
  const viewer = viewerOf(session);
  const canSave = configured && canSaveRfps(viewer);
  // Their Bid Room for this job (/dashboard/saved-rfps/[slug]): trade and supplier accounts only, and only while there is something to bid on.
  const roomHref = configured && !isAward && !isClosed && viewer && (FREE_SAVE_ROLES as readonly string[]).includes(viewer.primaryRole) ? L(`/dashboard/saved-rfps/${teaser.slug}`) : null;
  const [bidCheck, changes, savedHere, freeNoticeHref, feedDates] = await Promise.all([
    !isAward && !isClosed ? getBidCheckBySlug(teaser.slug) : null,
    // Change log: what the importer saw change on notices we read.
    openListing && isPublicTender ? loadRfpChanges(teaser.slug) : [],
    // The member's own saved list, so a tender they saved reads "Saved" on every visit, not "Save".
    canSave && session ? loadSavedRfps(session.userId).then((rows) => rows.some((r) => r.slug === teaser.slug)).catch(() => false) : false,
    locked && configured && canOpenOfficialLink(viewer, teaser.sourceType, Boolean(permission)) ? getPublicTenderNoticeUrl(teaser.slug) : null,
    isPublicTender ? publicFeedDates() : null,
  ]);
  // The day our importer last read this tender's feed; not shown when we don't know it.
  const lastRead = lastReadOn(tenderSource.key, feedDates);
  // Ask for monthly only when a monthly price exists (a "monthly" link with no monthly price ended in "That plan isn't available yet").
  const askInterval = upgradeInterval(Boolean(process.env.STRIPE_PRICE_TRADE_PRO_MONTHLY));
  const upgradeHref = session ? `/dashboard/billing?plan=pro&interval=${askInterval}` : signUpHrefForPlan("pro", askInterval);
  const annualHref = session ? "/dashboard/billing?plan=pro&interval=annual" : signUpHrefForPlan("pro", "annual");
  // Trial-first: wherever this page offers Trade Pro, an eligible company gets a one-click free trial that
  // brings it back here unlocked; a visitor gets sign-up for the trial; everyone else keeps the paid link.
  const trialsOn = configured ? await trialsOpen().catch(() => false) : false;
  const gateWho = whoFromSession(session, trialsOn);
  const returnPath = `/rfps/${teaser.slug}`;
  const offerFor = (source: TrialSource) => gateOffer(gateWho, { source, returnPath, paidHref: upgradeHref });
  const gateBtn = (source: TrialSource, paidLabel: string, className?: string, extra: { showPlans?: boolean; plansClassName?: string } = {}) => (
    <ProGateCta offer={offerFor(source)} source={source} returnTo={returnPath} paidLabel={paidLabel} className={className} {...extra} />
  );
  const bidChecklist = bidCheck ? (
    // The plain-language summary has its own block on open listings, so the checklist doesn't repeat it.
    <BidChecklist check={bidCheck} locked={!showFull} proHref={upgradeHref} cta={gateBtn("checklist", getT("shared").checklist.lockedCta, buttonVariants({ size: "sm" }))} translated={isPublicTender && tenderSource.key === "seao"} showSummary={!openListing} />
  ) : null;
  // The board (cached): "the next one" on award pages, similar open RFPs everywhere.
  const [wholeBoard, categories, regions] = await Promise.all([
    listAllRfpsCached().catch(() => [] as RfpListItem[]),
    getCategories().catch(() => []),
    getRegions().catch(() => []),
  ]);
  // Country-first: similar listings, winners and counts from the listing's own country only.
  const boardRfps = wholeBoard.filter((r) => rfpMarket(r) === rfpMarket(teaser));
  // Same province/state first, labelled by it; else the same trade in the same country (lib/data/related-listings).
  const related = relatedOpenListings(boardRfps, teaser, new Map(regions.map((r) => [r.name, r.province ?? null])));
  const similar = related.items;
  const similarOpen = related.tradeCount;
  // Every named winner has a profile now (one-award ones are noindexed there).
  const winnerName = award?.winner ?? closedAward?.winner ?? null;
  const winnerPage = winnerName ? winnersFromRfps(boardRfps, 1).find((w) => winnerKey(w.name) === winnerKey(winnerName)) : undefined;
  const closedAwardListing = closedAward ? boardRfps.find((r) => r.slug.endsWith(closedAward.listingSuffix)) : undefined;
  const isGc = isGcPackage(teaser);
  const [gcAward, awardPackages] = await Promise.all([
    isGc ? getAwardById(teaser.awardedRfpId) : Promise.resolve(null),
    isAward ? listPackagesForAward(teaser.slug) : Promise.resolve([]),
  ]);
  // Award Intelligence: who else bid on this award (SEAO bid lists), for Intel subscribers only.
  // Read with the viewer's session, so row level security gates it a second time.
  const bidPanel = isAward && session?.hasIntelAccess ? await whoElseBidForBoardSlug(teaser.slug).catch(() => null) : null;
  const closesLabel = isGc ? t.facts.quotesDue : t.facts.closes;
  const dateLabel = isAward ? t.facts.awarded : isClosed ? t.facts.closed : closesLabel;
  // "What similar contracts sold for": the trade × province price benchmark
  // (last 24 months, range from 5 valued awards). Numbers for members only.
  const bench = await benchmarkForListing(teaser).catch(() => null);
  const benchCard = bench ? (
    <PriceBenchmarkCard
      view={benchmarkView(bench.benchmark, showFull)}
      href={benchmarkPath(bench.tradeSlug, bench.benchmark.province)}
      upgradeHref={upgradeHref}
      cta={gateBtn("benchmark", getT("benchmarks").card.ctaLocked, "inline-flex items-center gap-2 rounded-full bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-indigo-700", { plansClassName: "text-xs text-muted-foreground underline" })}
    />
  ) : null;
  // "What similar work sold for" on open listings is its own block (SimilarWorkCard, below):
  // the median is free, the band and the winners are Trade Pro, and it links to the full benchmark.
  // Award and closed pages: the benchmark sits in the side column.
  const asideBenchCard = (isAward || isClosed) && bench ? benchCard : null;
  // "Bid positioning" (open listings): price band (Trade Pro), the buyer's usual winners (Award Intelligence), counts for everyone.
  const positioning = !isAward && !isClosed ? await positioningForListing(teaser).catch(() => null) : null;
  const positioningCard = positioning ? (
    <BidPositioningCard
      view={positioningView(positioning, configured ? entitlementsOf(session) : { pro: showFull, intel: showFull })}
      lang={lang}
      upgradeHref={upgradeHref}
      cta={gateBtn("gate", insightsUi(lang).pos.unlockPro, "inline-block rounded-full bg-primary px-4 py-2 text-xs font-medium text-primary-foreground hover:bg-indigo-700", { plansClassName: "text-xs text-muted-foreground underline" })}
    />
  ) : null;

  const firstTrade = teaser.categories[0];
  const tradeSlug = firstTrade ? categories.find((c) => c.name === firstTrade)?.slug : undefined;
  const regionSlug = teaser.regionName ? regions.find((r) => r.name === teaser.regionName)?.slug : undefined;
  const heroPhoto = teaser.photoUrls[0] ? { ...publicRfpPhotoSource(teaser.photoUrls[0]), alt: "" } : tradePhotoForName(firstTrade);
  const noticeKind = town
    ? getT("townJobs").listing.kind[town.post.post_kind === "tender_mirror" ? "tender_mirror" : "quote_request"]
    : isAward ? t.kind.award : isGc ? t.kind.gc : isPublicTender ? t.kind.public : t.kind.private;
  const place =
    [teaser.city, teaser.province && regionName(teaser.province, lang)].filter(Boolean).join(", ") ||
    (teaser.regionName ? regionName(teaser.regionName, lang) : teaser.regionName);
  const buyer = town?.post.buyer_name ?? buyerFromSummary(teaser.summary) ?? (isGc ? t.facts.gc : isPublicTender ? issuerBuyer : t.facts.pm);
  // Canadian public listings link to their buyer's "where they post bids" page (same cached snapshots, no new query).
  // A town's own post names its page (rfp_posts.buyer_key), so it gets the same link and Follow button.
  const townKey = town?.post.buyer_key ? parseBuyerKey(town.post.buyer_key) : null;
  const buyerPage = townKey
    ? findBuyerPage((await loadBuyers()).pages, townKey.provinceSlug, townKey.slug)
    : isPublicTender && rfpMarket(teaser) === "CA"
      ? buyerPageForRfp((await loadBuyers()).pages, teaser, buyerFromSummary(teaser.summary) ?? awardBuyerFromSummary(teaser.summary) ?? issuerBuyerEn)
      : null;
  const sourceLabel = town ? townTag(town) : isPublicTender ? portalName : isGc ? t.facts.gc : t.facts.pm;
  const days = !isAward && !isClosed ? daysLeft(teaser.deadline, teaser.province) : null;
  const soon = days === null || days < 0 || days > 7 ? null : days;
  const closesIn = soon === null ? null : soon === 0 ? t.closesIn.today : soon === 1 ? t.closesIn.tomorrow : fill(t.closesIn.n, { n: soon });
  const status = isAward ? t.facts.awarded : isClosed ? t.facts.closed : closesIn ?? (teaser.deadline ? fill(v.closesOn, { date: formatDate(teaser.deadline, lang, { month: "short", day: "numeric" }) }) : t.facts.ongoing);
  const shortTitle = clip(cleanTenderTitle(teaser.title), 60);

  const sponsorCtx: SponsorContext = {
    placement: "rfp_detail",
    categories: teaser.categories,
    market: rfpMarket(teaser),
    // The trade × province slot: the listing's own province/state.
    province: teaser.province,
    publicTender: isPublicTender,
    seed: teaser.slug,
    paid: await getSponsorSnapshot(),
    lang,
    // Public teaser fields only, to match related-supplier house sponsors (registry houseTurf).
    topics: [teaser.title, teaser.propertyTypeName, teaser.gcProjectName],
  };
  const sponsorName = pickSponsor(sponsorCtx)?.sponsor.name;
  const monthlyEnabled = Boolean(process.env.STRIPE_PRICE_TRADE_PRO_MONTHLY);

  // Primary action, by state.
  const bidHref = showFull && full && isPublicTender ? full.sourceUrl : freeNoticeHref;

  /* ── The deeper tender page (depth plan, Step 2) ────────────────────────
     Every block below is fed only by data we hold or compute from the cached
     snapshots (no per-request full loads). Free vs Trade Pro is decided here,
     in the data each block receives, never by hiding it with CSS. */
  const d = getT("rfpDepth");
  const pro = showFull;
  // The buyer's name: in English to match against the directory and the award notices, and as shown.
  const buyerKeyName = buyerPage?.buyer.name ?? town?.post.buyer_name ?? buyerFromSummary(teaser.summary) ?? issuerBuyerEn ?? null;
  const buyerNamed = buyerPage ? buyerDisplayName(buyerPage, lang) : (town?.post.buyer_name ?? (isPublicTender ? buyerFromSummary(teaser.summary) ?? issuerBuyer : null) ?? null);
  const workType = workTypeOf(cleanTenderTitle(teaser.title));
  const buyerKind = buyerKindOf({ isPublicTender, isGc, isTown: Boolean(town), group: buyerPage?.buyer.group ?? null, buyerName: buyerKeyName, sourceKey: isPublicTender ? tenderSource.key : null });
  const currency = rfpMarket(teaser) === "US" ? "USD" : "CAD";
  const provinceName = canonicalProvince(teaser.province) ?? canonicalProvince(teaser.regionName) ?? buyerPage?.province ?? null;

  // 1. Key facts: only what the listing holds. The closing date counts down; a value shows only if someone stated it.
  const countdown = countdownOf(openListing ? days : null);
  const countdownText =
    countdown.kind === "today" ? d.facts.today : countdown.kind === "tomorrow" ? d.facts.tomorrow : countdown.kind === "days" ? fill(d.facts.inDays, { n: num(countdown.days ?? 0) }) : null;
  const stated = statedValue(full ? { min: full.budgetMin, max: full.budgetMax, isPublic: full.budgetPublic } : null);
  const facts = ([
    { k: dateLabel, v: endedEarly ? t.closed.earlyShort : teaser.deadline ? fmt(teaser.deadline, lang) : t.facts.ongoing, hi: true, sub: countdownText },
    stated ? { k: d.facts.value, v: valueLabel(stated, currency, lang, d.facts) } : null,
    teaser.categories.length ? { k: t.side.trade, v: teaser.categories.map(trade).join(", ") } : null,
    workType ? { k: d.facts.workType, v: d.facts.workTypes[workType] } : null,
    buyerKind ? { k: d.facts.funding, v: d.facts.buyerKinds[buyerKind] } : null,
    place ? { k: t.facts.location, v: place } : null,
    teaser.propertyTypeName ? { k: t.side.propertyType, v: propertyTypeName(teaser.propertyTypeName, lang) } : null,
    { k: t.facts.source, v: sourceLabel },
  ] as (Fact | null)[]).filter((f): f is Fact => f !== null);

  // 1b. Plain-language summary: the bid check's (free for everyone), else one built from the title, buyer and dates.
  const tradeText = firstTrade ? (lang === "es" ? tradeWords(trade(firstTrade)) : trade(firstTrade).toLowerCase()) : null;
  // A province on its own takes its own French preposition ("au Québec"; "à Québec" means Quebec City).
  const placeProvince = teaser.city ? null : canonicalProvince(teaser.province || teaser.regionName);
  const whereText = place ? (frenchProvinceWhere(lang, placeProvince) ?? fill(d.summary.where, { place })) : "";
  const closesText = teaser.deadline
    ? fill(countdownText ? d.summary.closes : d.summary.closesNoCountdown, { date: fmt(teaser.deadline, lang), countdown: countdownText ?? "" })
    : "";
  const summaryFallback = !openListing || isGc
    ? null
    : isPublicTender
      ? buyerNamed
        ? tradeText
          ? fill(d.summary.withBuyer, { buyer: buyerNamed, trade: tradeText, where: whereText })
          : fill(d.summary.withBuyerNoTrade, { buyer: buyerNamed, where: whereText })
        : tradeText
          ? fill(d.summary.noBuyer, { trade: tradeText, where: whereText })
          : null
      : tradeText
        ? fill(d.summary.pm, { trade: tradeText, where: whereText })
        : null;
  const summaryText = openListing ? bidCheck?.plainSummary ?? (summaryFallback ? `${summaryFallback}${closesText}` : null) : null;

  // 3. What similar work sold for: the median is free, the band and the winners are Trade Pro.
  const similarWork = openListing
    ? similarWorkFor(teaser, [...(await getAwardIndex().catch(() => [])), ...(await loadOpenDataAwardRows().catch(() => []))], torontoToday())
    : null;

  // 4. Looks like a re-tender: same buyer, same trade and place, same words in the title. Winner and amount are Trade Pro.
  const benchData = openListing && isPublicTender && buyerKeyName ? await loadBenchmarkData().catch(() => null) : null;
  const retenderRaw =
    benchData && buyerKeyName
      ? findRetender(
          {
            slug: teaser.slug,
            title: cleanTenderTitle(teaser.title),
            categories: teaser.categories,
            province: provinceName,
            deadline: teaser.deadline,
            buyer: buyerKeyName,
            country: rfpMarket(teaser),
          },
          benchData.awards,
          benchData.today,
        )
      : null;

  // The 14-day trial control inside the locked blocks below (never a way to hide their free parts).
  const proCta = <ProCta offer={offerFor("listing")} returnTo={returnPath} />;

  // 2. Buyer profile, with the office details the buyer made public (free for everyone).
  const managed = openListing && buyerPage ? (await getManagedPagesSnapshot()).get(buyerKey(buyerPage.provinceSlug, buyerPage.buyer.slug)) ?? null : null;
  const office = openListing && buyerPage ? buyerOffice(buyerPage, managed, permission) : null;
  const profile = openListing && buyerPage ? buyerProfileData(buyerPage) : null;
  const tradeBySlug = new Map(categories.map((c) => [c.slug, c.name]));
  const typicalTrades = profile ? profile.tradeSlugs.map((s) => tradeBySlug.get(s)).filter((n): n is string => Boolean(n)).map(trade) : [];

  // 6-8. What to prepare (a general guide by province/state), how the buyer buys (researched buyers only), the platform's guide.
  const prepare = openListing ? prepareFor({ province: provinceName ?? teaser.province, federal: isPublicTender && tenderSource.key === "sam", workType, publicBuyer: isPublicTender }) : null;
  const rules =
    openListing && isPublicTender && rfpMarket(teaser) === "CA"
      ? purchasingRulesFor({ buyerName: buyerKeyName, province: provinceName, kind: buyerKind, construction: workType === "construction", population: buyerPage?.town?.population ?? null })
      : null;
  const platform = openListing && isPublicTender ? platformForListing({ officialUrl: bidHref ?? permission?.officialUrl, sourceKey: tenderSource.key, buyerPlatforms: buyerPage?.buyer.platforms }) : null;

  // 9. Related: the buyer's other open bids, the same trade nearby.
  const provinceOfRegion = new Map(regions.map((r) => [r.name, r.province ?? null]));
  const nearby = openListing ? sameTradeNearby(boardRfps, teaser, provinceOfRegion) : [];
  const moreFromThis = openListing && buyerPage ? moreFromBuyer(buyerPage.openBids, teaser.slug) : [];

  const summaryBlock = summaryText ? (
    <div className="v3-tw mb-6">
      <PlainSummary
        text={summaryText}
        fromNotice={Boolean(bidCheck)}
        translated={Boolean(bidCheck) && isPublicTender && tenderSource.key === "seao"}
        translatedNote={getT("shared").checklist.translated}
      />
    </div>
  ) : null;
  const depthTop = openListing
    ? [
        changes.length ? <ChangeLog key="changes" changes={changes} /> : null,
        buyerPage && profile ? (
          <BuyerProfile
            key="buyer"
            name={buyerNamed ?? buyerPage.buyer.name}
            path={buyerPage.path}
            kindLabel={buyerKind ? d.facts.buyerKinds[buyerKind] : null}
            openCount={profile.openCount}
            awardCount={profile.awardCount}
            trades={typicalTrades}
            office={office}
          />
        ) : null,
        similarWork ? (
          <SimilarWorkCard
            key="similar"
            view={similarWorkView(similarWork, pro)}
            benchmark={bench && bench.benchmark.total > 0 ? { href: benchmarkPath(bench.tradeSlug, bench.benchmark.province), province: bench.benchmark.province } : null}
            cta={proCta}
          />
        ) : null,
        retenderRaw ? <RetenderCard key="retender" view={retenderView(retenderRaw, pro)} cta={proCta} /> : null,
      ].filter(Boolean)
    : [];
  const depthBottom = openListing
    ? [
        prepare && prepare.items.length ? <PrepareChecklist key="prepare" items={prepare.items} place={provinceName ? regionName(provinceName, lang) : ""} workType={workType} publicBuyer={isPublicTender} /> : null,
        rules && hasRules(rules) ? <PurchasingRules key="rules" rules={rules} buyerName={buyerNamed ?? ""} province={provinceName} /> : null,
        platform ? <PlatformGuide key="platform" platform={platform} /> : null,
        buyerPage || nearby.length ? (
          <RelatedBlock
            key="related"
            buyerName={buyerNamed}
            moreFromBuyer={moreFromThis}
            nearby={nearby.map((r) => ({ slug: r.slug, title: r.title, deadline: r.deadline, trade: r.categories[0] ?? null, place: r.city ?? r.regionName }))}
            follow={buyerPage ? <FollowPill page={buyerPage} name={inSentence(buyerDisplayName(buyerPage, lang), lang)} /> : null}
          />
        ) : null,
      ].filter(Boolean)
    : [];

  // Signed out: the free account is the first step ("save this bid and get alerts"), back to this page after.
  const freeSignupHref = `/sign-up?role=trade&next=${encodeURIComponent(`/rfps/${teaser.slug}`)}`;
  // PM jobs (lib/pm-jobs): any approved company responds, free accounts 3 a month. Public tenders never.
  const respond =
    configured && session?.organization && !isPublicTender && !isAward && !isClosed && (isPmJobSource(teaser.sourceType) || session.hasTradeAccess)
      ? isVpsLiveCustomerAuth() ? await readVpsRfpRespondState(teaser.slug, session).catch(() => null)
        : isServiceConfigured() ? await respondStateFor(createServiceClient(), teaser.slug, {
          userId: session.userId,
          pro: session.hasTradeAccess,
          org: session.organization,
        }).catch(() => null) : null
      : null;
  const tr = getT("pmJobs").respond;
  const respondNote = respond
    ? respond.already
      ? fill(tr.already, { date: fmt(respond.already, lang) })
      : respond.refusal === "not_approved"
        ? tr.notApproved
        : respond.allowance.unlimited
          ? tr.unlimited
          : respond.allowance.left > 0
            ? fill(tr.left, { left: respond.allowance.left, limit: respond.allowance.limit })
            : fill(tr.none, { limit: respond.allowance.limit })
    : null;
  // A free account on a PM job: the respond button (or "you responded" / out of free responses), not the paywall button.
  const freeRespond = Boolean(locked && respond && !respond.allowance.unlimited && (respond.already || respond.refusal === null || respond.refusal === "limit" || respond.refusal === "not_approved"));
  const respondButton = (cls: string, linkCls: string) =>
    respond && !respond.already && (respond.refusal === null || respond.refusal === "limit") ? (
      <span className={cls}>
        <ExpressInterestDialog
          rfpId={respond.rfpId}
          rfpTitle={respond.title}
          currency={respond.currency}
          allowance={respond.allowance.unlimited ? null : { unlimited: false, left: respond.allowance.left, limit: respond.allowance.limit }}
        />
      </span>
    ) : respond?.already ? (
      <a href={L("/dashboard/interests")} className={linkCls}>{tr.seeResponses}</a>
    ) : null;
  const saveLink = (cls: string, stroke?: string) =>
    canSave ? (
      <span className="v3-tw vp-tw-btn"><SaveButton rfpSlug={teaser.slug} rfpId={full?.id} initialSaved={savedHere} /></span>
    ) : (
      <a href={L(session ? upgradeHref : freeSignupHref)} className={cls}><Bookmark stroke={stroke} />{v.save}</a>
    );
  const roomLink = roomHref && <a href={roomHref} className="vp-ghost light vp-ic" data-cta="bid-room">{getT("bidRoom").work}</a>;

  return (
    <>
      {/* One view per visitor per listing per day (rfp_views), sent from the browser: no extra work on this render. */}
      <TrackListingView slug={teaser.slug} />
      <JsonLd
        data={breadcrumbSchema([
          { name: tb.hero.eyebrow, path: L("/rfps") },
          ...(firstTrade && tradeSlug ? [{ name: trade(firstTrade), path: L(`/rfps?category=${tradeSlug}`) }] : []),
          { name: shortTitle, path: L(`/rfps/${teaser.slug}`) },
        ])}
      />
      <div className="v3-top">
        <section className="v3-wrap vp-dhero">
          <nav aria-label={t.breadcrumb.aria} className="vp-crumbs">
            <a href={L("/rfps")}>{t.breadcrumb.board}</a><span aria-hidden>/</span>
            {firstTrade && (
              <>
                <a href={tradeSlug ? L(`/rfps?category=${tradeSlug}`) : L("/rfps")}>{trade(firstTrade)}</a><span aria-hidden>/</span>
              </>
            )}
            {teaser.regionName && regionSlug && (
              <>
                <a href={L(`/rfps?region=${regionSlug}`)}>{regionName(teaser.regionName, lang)}</a><span aria-hidden>/</span>
              </>
            )}
            <span className="cur" lang={noticeLang}>{shortTitle}</span>
          </nav>

          {!configured && (
            <div className="vp-demo">
              <b>{t.demo.title}</b>{" "}
              {showFull ? (
                <>{t.demo.fullView} <a href={L(`/rfps/${slug}?view=locked`)}>{t.demo.seeLocked}</a>.</>
              ) : (
                <>{t.demo.lockedView} <a href={L(`/rfps/${slug}`)}>{t.demo.seeFull}</a>.</>
              )}
            </div>
          )}

          <div className="vp-dhero-grid">
            <div className="vp-dhero-main">
              <div className="vp-dtags">
                {teaser.categories.map((c) => <span key={c} className="mint">{trade(c)}</span>)}
                {place && <span className="navy">{place}</span>}
                <span className="line">{noticeKind}</span>
                {isGc && <span className="line">{sourceTypeLabel(teaser.sourceType, teaser.slug, lang)}</span>}
                {teaser.isDemo && <span className="line">{t.kind.sample.replace(/^·\s*/, "")}</span>}
              </div>
              <h1 lang={noticeLang} className="vp-dh1">{teaser.title}</h1>
              <dl className="vp-dfacts">
                {buyer && <div><dt>{v.buyer}</dt><dd>{buyer}</dd></div>}
                <div><dt>{t.facts.source}</dt><dd>{sourceLabel}</dd></div>
                <div><dt>{t.facts.reference}</dt><dd className="ref">{teaser.reference ?? t.facts.notPublished}</dd></div>
              </dl>
              <div className="vp-dctas">
                {town ? (
                  <>
                    <TownHeroCtas listing={town} respond={respond} viewer={townViewer} slug={teaser.slug} manageHref={townManageHref} />
                    {roomLink}
                  </>
                ) : isAward ? (
                  awardUrl ? <a href={awardUrl} target="_blank" rel="noopener noreferrer" className="v3-pill mint vp-big">{t.award.official} ↗</a> : <a href={L(annualHref)} className="v3-pill mint vp-big">{t.award.cta}</a>
                ) : closedNotice ? (
                  <a href={closedNotice} target="_blank" rel="noopener noreferrer" className="v3-pill mint vp-big">{t.closedArchive.official} ↗</a>
                ) : isClosed ? (
                  <a href={L(annualHref)} className="v3-pill mint vp-big">{t.closed.cta}</a>
                ) : locked && !session && permission && bidHref ? (
                  <>
                    <a href={bidHref} target="_blank" rel="noopener noreferrer" className="v3-pill mint vp-big" data-cta="official-posting">{source.bidLabel} ↗</a>
                    <a href={L(freeSignupHref)} className="vp-ghost light vp-ic" data-cta="free-account"><Bookmark stroke="#91F2CF" />{v.freeCta}</a>
                    <span className="vp-dnote">{t.permission.free}</span>
                  </>
                ) : locked && !session ? (
                  <>
                    <a href={L(freeSignupHref)} className="v3-pill mint vp-big vp-ic" data-cta="free-account"><Bookmark stroke="#1B1D3A" />{v.freeCta}</a>
                    {gateBtn("gate", v.unlock, "vp-ghost light vp-ic", { plansClassName: "vp-dnote" })}
                    <span className="vp-dnote">{v.freeNote}</span>
                  </>
                ) : freeRespond ? (
                  <>
                    {respondButton("v3-tw vp-tw-btn", "v3-pill mint vp-big")}
                    {saveLink("vp-ghost light vp-ic")}
                    {roomLink}
                    <span className="vp-dnote" data-respond="free">
                      {respondNote}{" "}
                      {!respond?.already && respond?.refusal !== "not_approved" && <a href={L(upgradeHref)}>{tr.upgrade}</a>}
                    </span>
                  </>
                ) : locked ? (
                  <>
                    {bidHref ? (
                      <a href={bidHref} target="_blank" rel="noopener noreferrer" className="v3-pill mint vp-big">{permission ? source.bidLabel : v.officialNotice} ↗</a>
                    ) : (
                      gateBtn("gate", v.unlock, "v3-pill mint vp-big vp-ic", { plansClassName: "vp-dnote" })
                    )}
                    {saveLink("vp-ghost light vp-ic")}
                    {roomLink}
                    {bidHref && gateBtn("gate", v.unlock, "vp-ghost light vp-ic", { plansClassName: "vp-dnote" })}
                  </>
                ) : (
                  <>
                    {bidHref ? (
                      <a href={bidHref} target="_blank" rel="noopener noreferrer" className="v3-pill mint vp-big">{source.bidLabel} ↗</a>
                    ) : full && !isPublicTender ? (
                      respond?.already ? (
                        <a href={L("/dashboard/interests")} className="vp-ghost light vp-ic">{tr.seeResponses}</a>
                      ) : (
                        <span className="v3-tw vp-tw-btn"><ExpressInterestDialog rfpId={full.id} rfpTitle={full.title} currency={respond?.currency} /></span>
                      )
                    ) : null}
                    {full && <span className="v3-tw vp-tw-btn"><SaveButton rfpId={full.id} rfpSlug={teaser.slug} initialSaved={savedHere} /></span>}
                    {roomLink}
                  </>
                )}
              </div>
            </div>

            <div className="vp-dcard zoom">
              <Image {...heroPhoto} alt={heroPhoto.alt} fill priority sizes="(max-width: 1023px) 100vw, 480px" className="kb vp-hero-img" />
              <div className="vp-dcard-shade" />
              {teaser.deadline && !endedEarly && (
                <div className="vp-float float">
                  <div className="mo">{dateLabel} · {formatDate(teaser.deadline, lang, { month: "short", year: "numeric" })}</div>
                  <div className="n">{Number(teaser.deadline.slice(8, 10))}</div>
                </div>
              )}
              <div className="vp-dcard-foot">
                <div className="st">
                  {!isAward && !isClosed && <span className="vp-ping lg" aria-hidden><span className="ping" /><span /></span>}
                  <span>{status}</span>
                </div>
                <p>
                  {endedEarly ? `${t.closed.earlyShort}. ` : teaser.deadline ? `${fmt(teaser.deadline, lang)}. ` : ""}
                  {(isPublicTender && !isAward) || town?.post.post_kind === "tender_mirror" ? v.directToIssuer : isAward ? v.awardNote : v.viaPmrfp}
                </p>
              </div>
            </div>
          </div>
        </section>
      </div>

      <section className="v3-wrap">
        <KeyFacts facts={facts} note={openListing && (workType || (buyerKind && buyerKind !== "private" && buyerKind !== "gc")) ? d.facts.note : null} />
      </section>

      <section className="v3-wrap vp-dgrid">
        <div className="vp-dmain">
          {isGc && (
            <p className="vp-note teal">
              <b>{t.gcNote.title}</b>{" "}{t.gcNote.collecting}
              {firstTrade ? fill(t.gcNote.quotesTrade, { trade: tradeWords(trade(firstTrade)) }) : t.gcNote.quotes}
              {teaser.gcProjectName ? <>{t.gcNote.forProject}<b>{teaser.gcProjectName}</b></> : null}
              {t.gcNote.end}
              {gcAward && (
                <>
                  {t.gcNote.partOf}
                  <a href={L(`/rfps/${gcAward.slug}`)}>{gcAward.title}</a>
                  {gcAward.winner ? fill(t.gcNote.wonBy, { winner: gcAward.winner }) : ""}
                  {gcAward.value ? fill(t.gcNote.value, { value: money(gcAward.value) }) : ""}
                  {t.gcNote.end}
                </>
              )}
            </p>
          )}
          {permission && !isAward && (
            <p className="vp-note teal" data-permission={permission.buyerSlug}>
              <b>{fill(t.permission.listed, { buyer: source.issuer })}</b>
              {!isClosed && (
                <>
                  {" · "}
                  <a href={bidHref ?? permission.officialUrl} target="_blank" rel="noopener noreferrer" data-link="official-posting">{t.permission.view} ↗</a>
                </>
              )}
              {(permission.contactEmail || permission.contactPhone) && (
                <>
                  <br />
                  {t.permission.contact}:{" "}
                  {permission.contactEmail && <a href={`mailto:${permission.contactEmail}`}>{permission.contactEmail}</a>}
                  {permission.contactEmail && permission.contactPhone && " · "}
                  {permission.contactPhone}
                </>
              )}
            </p>
          )}
          {full?.status === "awarded" && <p className="vp-note ok"><b>{t.status.awardedTitle}</b> {t.status.awardedBody}</p>}
          {full?.status === "closed" && <p className="vp-note"><b>{t.status.closedTitle}</b> {t.status.closedBody}</p>}

          {summaryBlock}

          {teaser.summary && (
            <>
              <div className="vp-dsec-head">
                {locked && <span className="pill">{v.freePreview}</span>}
                <span className="v3-label">{v.description}</span>
              </div>
              <div className={`vp-desc${locked ? " fade" : ""}`}>
                <p lang={shownSummary?.ours ? undefined : noticeLang}>{shownSummary?.text ?? teaser.summary}</p>
              </div>
            </>
          )}

          {teaser.photoUrls.length > 0 && (
            <div className="vp-photos">
              {teaser.photoUrls.slice(0, 6).map((u, i) => {
                const photo = publicRfpPhotoSource(u);
                return (
                  <a key={u} href={photo.src} target="_blank" rel="noopener noreferrer" className={i === 0 ? "first" : undefined}>
                    <Image {...photo} alt={fill(t.photos.alt, { n: i + 1 })} fill sizes={i === 0 ? "(min-width: 1024px) 800px, 100vw" : "(min-width: 1024px) 280px, 33vw"} className="vp-img" />
                  </a>
                );
              })}
              {teaser.photoUrls.length > 6 && <p className="more">{plural(teaser.photoUrls.length - 6, t.photos.more)}</p>}
            </div>
          )}

          {/* Supplier ad after the scope (lib/ads, off unless PMRFP_ADS_ENABLED). Public listing fields only. */}
          {openListing && (
            <AdSlot
              className="v3-tw mt-8"
              placement="opportunity_detail_supplier"
              context={opportunityContext(teaser, { country: rfpMarket(teaser), lang, isAward })}
            />
          )}

          {depthTop.length > 0 && <div className="v3-tw mt-8 flex flex-col gap-4" data-depth="top">{depthTop}</div>}

          {town ? (
            <TownListingBody listing={town} viewer={townViewer} slug={teaser.slug} manageHref={townManageHref} respond={respond} />
          ) : isAward ? (
            <div className="vp-awardbox">
              {award?.winner && (
                <div className="vp-winner">
                  <div className="v3-label">{t.award.wonBy}</div>
                  <div className="nm">
                    {winnerPage ? <a href={L(`/contract-winners/${winnerPage.slug}`)}>{award.winner}</a> : award.winner}
                  </div>
                  {award.value && <div className="val">{money(award.value)}</div>}
                  {winnerPage && winnerPage.awards.length > 1 && <a href={L(`/contract-winners/${winnerPage.slug}`)} className="all">{fill(t.award.allWins, { n: num(winnerPage.awards.length) })} →</a>}
                </div>
              )}
              {awardPackages.length > 0 && (
                <div className="vp-winner">
                  <div className="v3-label">{t.award.hiringSubs}</div>
                  <ul className="vp-pkgs">
                    {awardPackages.map((p) => (
                      <li key={p.slug}>
                        <a href={L(`/rfps/${p.slug}`)}>{p.title}</a>
                        {p.deadline && <span>{fill(t.award.quotesDue, { date: fmt(p.deadline, lang) })}</span>}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {bidPanel && (
                <div className="vp-winner">
                  <WhoElseBidPanel panel={bidPanel} t={getT("bidResults")} lang={lang} />
                </div>
              )}
              <h2 className="vp-h3">
                {t.award.gone}{" "}
                {similarOpen > 0
                  ? plural(similarOpen, t.award.similar, {
                      n: num(similarOpen),
                      trade: firstTrade
                        ? fill(t.award.tradePhrase, { trade: lang === "en" ? firstTrade.toLowerCase() : tradeWords(trade(firstTrade)) })
                        : t.award.tradeFallback,
                    })
                  : t.award.nextWontWait}
              </h2>
              <p className="vp-p">{t.award.pitch}</p>
              <div className="vp-row-btns">
                <a href={L(annualHref)} className="v3-pill navy">{t.award.cta}</a>
                {similarOpen > 0 && firstTrade && <a href={L(tradeSlug ? `/rfps?category=${tradeSlug}` : "/rfps")} className="vp-textlink">{t.award.seeOpen} →</a>}
              </div>
              <p className="vp-attr">{source.attribution}</p>
            </div>
          ) : closedArchive ? (
            <div className="vp-closedbox">
              <h2 className="vp-h3">{closedHeading}</h2>
              {closedAward ? (
                <div className="vp-winner">
                  <div className="v3-label">{t.closedArchive.awardedTo}</div>
                  <div className="nm">
                    {winnerPage ? <a href={L(`/contract-winners/${winnerPage.slug}`)}>{closedAward.winner}</a> : closedAward.winner}
                  </div>
                  {closedAward.value && <div className="val">{money(closedAward.value)}</div>}
                  <div className="vp-row-btns">
                    <a href={closedAward.noticeUrl} target="_blank" rel="noopener noreferrer" className="vp-textlink">{t.closedArchive.awardNotice} ↗</a>
                    {closedAwardListing && <a href={L(`/rfps/${closedAwardListing.slug}`)} className="vp-textlink">{t.closedArchive.awardListing} →</a>}
                  </div>
                </div>
              ) : (
                <p className="vp-p">{t.closedArchive.noAward}</p>
              )}
              <p className="vp-p">{t.closed.body}</p>
              <div className="vp-row-btns">
                {closedNotice && <a href={closedNotice} target="_blank" rel="noopener noreferrer" className="v3-pill navy">{t.closedArchive.official} ↗</a>}
                <a href={L(annualHref)} className="vp-textlink">{t.closed.cta} →</a>
                <a href={L("/rfps")} className="vp-textlink">{t.closed.seeOpen} →</a>
              </div>
              <p className="vp-attr">{source.attribution}</p>
            </div>
          ) : showFull && full ? (
            <div className="vp-full">
              {/* A member still reads everything on a closed listing; it just says it is over (the poster's own "closed" note is above). */}
              {isClosed && full.status !== "closed" && full.status !== "awarded" && (
                <p className="vp-note" data-closed="member"><b>{closedHeading}</b> <a href={L("/rfps")}>{t.closed.seeOpen} →</a></p>
              )}
              {bidChecklist && <div className="v3-tw vp-tw-stack">{bidChecklist}</div>}
              <Block title={t.full.scope} body={full.scope} />
              <Block title={t.full.requirements} body={full.requirements} />
              {full.budgetPublic && (full.budgetMin || full.budgetMax) ? (
                <section className="vp-block">
                  <h2>{t.full.budget}</h2>
                  <p>{fill(t.full.budgetRange, { min: budget(full.budgetMin), max: budget(full.budgetMax), currency: isUsState(full.province) ? "USD" : "CAD" })}</p>
                </section>
              ) : null}
              <Block title={t.full.submission} body={full.submissionInstructions} />
              <section className="vp-block">
                <h2>{t.full.contact}</h2>
                <p>
                  {full.contactVisibility === "public_contact"
                    ? [full.contactName, full.contactEmail, full.contactPhone].filter(Boolean).join(" · ") || t.full.afterSignIn
                    : full.contactVisibility === "anonymous_until_interest_approved"
                      ? t.full.afterApproval
                      : t.full.mediated}
                </p>
              </section>
              {isPublicTender && full.sourceUrl && (
                <div className="vp-block">
                  <a href={full.sourceUrl} target="_blank" rel="noopener noreferrer" className="v3-pill navy">{fill(t.full.openNotice, { portal: source.portal })} ↗</a>
                  <p className="vp-attr">{source.attribution}</p>
                </div>
              )}
              <div className="v3-tw"><TrustDisclaimer /></div>
            </div>
          ) : isClosed ? (
            <div className="vp-closedbox">
              <h2 className="vp-h3">
                {closedHeading}{" "}
                {regionMatchCount > 0 && teaser.regionName
                  ? plural(regionMatchCount, t.closed.region, { n: num(regionMatchCount), region: regionName(teaser.regionName, lang) })
                  : totalOpenCount > 0
                    ? plural(totalOpenCount, t.closed.total, { n: num(totalOpenCount) })
                    : ""}
              </h2>
              <p className="vp-p">{t.closed.body}</p>
              <div className="vp-row-btns">
                <a href={L(annualHref)} className="v3-pill navy">{t.closed.cta}</a>
                <a href={L("/rfps")} className="vp-textlink">{t.closed.seeOpen} →</a>
              </div>
              {isPublicTender && <p className="vp-attr">{source.attribution}</p>}
            </div>
          ) : (
            <>
              <div className="vp-pay">
                <div className="vp-pay-top">
                  <div>
                    <div className="v3-label mint vp-ic"><LockIcon size={15} stroke="#91F2CF" />Trade Pro</div>
                    <h2 className="vp-pay-h">{v.paywall.title}</h2>
                    <p className="vp-pay-p">{v.paywall.body}</p>
                  </div>
                  <div className="vp-locked">
                    {v.paywall.items.map((name, i) => (
                      <div key={name} className="it">
                        <span className="ic" aria-hidden><svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="#91F2CF" strokeWidth="1.8"><path d={LOCKED_ICONS[i]} /></svg></span>
                        <span><b>{name}</b><span className="shim" aria-hidden style={{ animationDelay: `${i * 0.4}s` }}><span style={{ width: ["46%", "34%", "52%"][i] }} /><span style={{ width: ["28%", "40%", "20%"][i] }} /></span></span>
                        <LockIcon size={15} stroke="#C9CCE6" />
                      </div>
                    ))}
                  </div>
                </div>
                {offerFor("gate").mode !== "paid" && (
                  <div className="vp-pay-trial" data-gate-row="trial">
                    {gateBtn("gate", v.unlock, "v3-pill mint vp-big")}
                    <p className="vp-dnote">{getT("trialFirst").cta.note}</p>
                  </div>
                )}
                <PaywallPlans t={v.paywall.plans} lang={lang} monthlyEnabled={monthlyEnabled} hrefs={{ monthly: upgradeHref, annual: annualHref }}>
                  {saveLink("vp-ghost light vp-ic")}
                  <span className="vp-pay-note">
                    <PriceLine tpl={monthlyEnabled ? v.priceBoth : v.priceAnnual} cad={{ monthly: PRICING.proMonthly, annual: PRICING.proAnnual }} lang={lang} />
                    <br />
                    <a href={L("/pricing")}>{v.paywall.seePricing}</a> · <a href={L("/sign-up?role=trade")}>{v.paywall.joinFree}</a> {v.paywall.decideLater}
                  </span>
                </PaywallPlans>
              </div>

              {bidChecklist && <div className="v3-tw vp-tw-stack mt-5">{bidChecklist}</div>}
            </>
          )}

          {depthBottom.length > 0 && <div className="v3-tw mt-8 flex flex-col gap-4" data-depth="bottom">{depthBottom}</div>}

          {/* "Email me bids like this": this listing's trade and province/state, one field.
              A public tender with no province/state (federal) asks for the visitor's own, in the tender's country. */}
          <BidAlertBox
            source="rfp"
            province={related.area ?? teaser.province}
            country={isPublicTender ? publicTenderCountry(teaser.slug) : null}
            trades={teaser.categories}
            signedIn={Boolean(session)}
          />

          {/* Second ad spot, mid-page: a different house sponsor from the side column's. Not shown to Trade Pro members. */}
          {!access && <SponsorSlot ctx={sponsorCtx} spot={1} className="v3-tw mt-8" />}

          {isPublicTender && !isAward && !isClosed && (
            <div className="v3-tw vp-tw-gap">
              <BidHelpCard rfpSlug={teaser.slug} rfpTitle={teaser.title} trade={firstTrade} portal={tenderSource.portal} />
            </div>
          )}

          {isPublicTender && (
            <div className="vp-info">
              <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="#4B4F6B" strokeWidth="1.8" aria-hidden><circle cx="10" cy="10" r="8" /><path d="M10 9v5M10 6v.5" /></svg>
              <div>
                {isAward ? (
                  <><b>{t.publicNote.pastTitle}</b> {fill(t.publicNote.pastBody, { issuer: source.issuer })}</>
                ) : closedArchive ? (
                  <><b>{t.closedArchive.noteTitle}</b> {fill(t.closedArchive.noteBody, { issuer: source.issuer })}</>
                ) : (
                  <><b>{t.publicNote.openTitle}</b> {fill(t.publicNote.openBody, { issuer: source.issuer, portal: source.portal })}</>
                )}{" "}
                {!isAward && !(showFull && full) && source.attribution}
                {lastRead && <p className="vp-attr" data-last-read={lastRead}>{fill(t.publicNote.lastRead, { portal: source.portal, date: fmt(lastRead, lang) })}</p>}
              </div>
            </div>
          )}
          {/* Open listings link their buyer (and its Follow button) from the profile and related blocks above. */}
          {buyerPage && !openListing && (
            <p className="small" data-link="buyer">
              <a href={L(buyerPage.path)}>{fill(getT("buyers").page.rfpLink, { name: buyerPage.buyer.name })} →</a>{" "}
              {/* Follow the buyer: its next bids by email (PMRFP for Towns, Part B1). */}
              <FollowPill page={buyerPage} name={inSentence(buyerDisplayName(buyerPage, lang), lang)} />
            </p>
          )}
          {/* The buyer's general office details (website, bids page, procurement inbox, phone) are public, so free.
              The contact named on the notice and the bid checklist stay in Trade Pro (lib/buyers/office). */}
          {buyerPage && isPublicTender && <BuyerOfficeBlock page={buyerPage} pro={showFull} />}
          {/* Credits are printed above; this adds the correction / removal link. */}
          <RecordFooter credits={[]} lang={lang} kind="rfp" path={`/rfps/${teaser.slug}`} refId={teaser.slug} />
        </div>

        <aside className="vp-daside">
          <div className="vp-closecard">
            <div className="hd">
              <span className="v3-label">{dateLabel}</span>
              {closesIn && <span className="badge">{closesIn}</span>}
            </div>
            {endedEarly ? <p className="nt">{closedHeading}</p> : <div className="dt">{teaser.deadline ? fmt(teaser.deadline, lang) : t.facts.ongoing}</div>}
            {openListing && isPublicTender && teaser.deadline && <p className="nt" data-note="exact-time">{t.side.exactTime}</p>}
            {town ? (
              <div className="vp-tw-col"><TownAsideCtas listing={town} respond={respond} viewer={townViewer} slug={teaser.slug} /></div>
            ) : isAward ? (
              awardUrl && <a href={awardUrl} target="_blank" rel="noopener noreferrer" className="v3-pill navy vp-block-btn">{t.award.official} ↗</a>
            ) : closedArchive ? (
              <>
                {closedNotice && <a href={closedNotice} target="_blank" rel="noopener noreferrer" className="v3-pill navy vp-block-btn">{t.closedArchive.official} ↗</a>}
                <p className="nt">{t.side.closedNote}</p>
              </>
            ) : showFull && full ? (
              <div className="vp-tw-col">
                {isPublicTender ? (
                  // Closed: the same link, named for what it is now (a record, not a place to bid).
                  full.sourceUrl && <a href={full.sourceUrl} target="_blank" rel="noopener noreferrer" className="v3-pill navy vp-block-btn">{isClosed ? t.closedArchive.official : source.bidLabel} ↗</a>
                ) : isClosed ? (
                  <p className="nt">{t.side.closedNote}</p>
                ) : respond?.already ? (
                  <p className="nt">{respondNote} <a href={L("/dashboard/interests")}>{tr.seeResponses}</a></p>
                ) : (
                  <span className="v3-tw"><ExpressInterestDialog rfpId={full.id} rfpTitle={full.title} currency={respond?.currency} /></span>
                )}
                <span className="v3-tw"><SaveButton rfpId={full.id} rfpSlug={teaser.slug} initialSaved={savedHere} /></span>
              </div>
            ) : !isClosed && freeRespond ? (
              <>
                {respondButton("v3-tw vp-block-btn", "v3-pill navy vp-block-btn")}
                {saveLink("vp-ghost vp-block-btn vp-ic", "#1B1D3A")}
                <p className="nt" data-respond="free">
                  {respondNote}
                  {!respond?.already && respond?.refusal !== "not_approved" && (
                    <>
                      {" "}
                      <a href={L(upgradeHref)}>{tr.upgrade}</a>
                    </>
                  )}
                </p>
              </>
            ) : !isClosed && !session && permission && bidHref ? (
              <>
                <a href={bidHref} target="_blank" rel="noopener noreferrer" className="v3-pill navy vp-block-btn">{source.bidLabel} ↗</a>
                <a href={L(freeSignupHref)} className="vp-ghost vp-block-btn">{v.freeCta}</a>
                <p className="nt">{t.permission.free}</p>
              </>
            ) : !isClosed && !session ? (
              <>
                <a href={L(freeSignupHref)} className="v3-pill navy vp-block-btn">{v.freeCta}</a>
                <a href={L(upgradeHref)} className="vp-ghost vp-block-btn vp-ic"><LockIcon />{t.side.unlock}</a>
                <p className="nt">{v.freeNote}</p>
              </>
            ) : (
              <>
                {!isClosed && bidHref && <a href={bidHref} target="_blank" rel="noopener noreferrer" className="v3-pill navy vp-block-btn">{permission ? source.bidLabel : v.officialNotice} ↗</a>}
                <a href={L(isClosed ? annualHref : upgradeHref)} className={!isClosed && bidHref ? "vp-ghost vp-block-btn vp-ic" : "v3-pill navy vp-block-btn"}>{isClosed ? t.side.alerts : t.side.unlock}</a>
                {!isClosed && saveLink("vp-ghost vp-block-btn vp-ic", "#1B1D3A")}
                <p className="nt">{isClosed ? t.side.closedNote : t.side.unlockNote}</p>
              </>
            )}
          </div>

          {similar.length > 0 && (
            <div className="vp-similar" data-scope={related.scope}>
              <div className="v3-label mint">{v.similar.eyebrow}</div>
              {related.scope === "area" && related.area ? (
                <div className="cnt">
                  <span className="n">{num(related.areaCount)}</span>
                  <span>{plural(related.areaCount, v.similar.region, { region: regionName(related.area, lang) })}</span>
                </div>
              ) : similarOpen > 0 && firstTrade ? (
                <div className="cnt">
                  <span className="n">{num(similarOpen)}</span>
                  <span>{plural(similarOpen, v.similar.trade, { trade: trade(firstTrade) })}</span>
                </div>
              ) : null}
              <div className="list">
                {similar.map((r) => {
                  const d = daysUntil(r.deadline);
                  const tone = d !== null && d <= 0 ? "today" : d === 1 ? "tomorrow" : "later";
                  return (
                    <a key={r.slug} className="blk" href={L(`/rfps/${r.slug}`)}>
                      <span className={`dd ${tone}`}>
                        <span className="mo">{r.deadline ? formatDate(r.deadline, lang, { month: "short" }) : ""}</span>
                        <span className="n">{r.deadline ? Number(r.deadline.slice(8, 10)) : "—"}</span>
                      </span>
                      <span>
                        <span className="tg">
                          {[r.categories[0] ? trade(r.categories[0]) : null, r.regionName ? regionName(r.regionName, lang) : null].filter(Boolean).join(" · ")}
                          {d !== null && ` · ${d <= 0 ? v.similar.today : d === 1 ? v.similar.tomorrow : fill(v.similar.daysLeft, { n: num(d) })}`}
                        </span>
                        <span className="ti">{r.title}</span>
                      </span>
                    </a>
                  );
                })}
              </div>
              {firstTrade && <a href={L(tradeSlug ? `/rfps?category=${tradeSlug}` : "/rfps")} className="all">{fill(v.similar.all, { trade: trade(firstTrade) })}</a>}
            </div>
          )}

          {asideBenchCard && <div className="v3-tw">{asideBenchCard}</div>}
          {positioningCard && <div className="v3-tw">{positioningCard}</div>}
          {isAward && award?.winner && <div className="v3-tw"><GcPackageCta awardSlug={teaser.slug} /></div>}
          <div className="v3-tw"><SponsorSlot ctx={sponsorCtx} /></div>
          {!isAward && (
            <div className="v3-tw vp-matches">
              <ListingMatches
                listing={{ categories: teaser.categories, regionName: teaser.regionName, province: teaser.province, market: rfpMarket(teaser) }}
                seed={teaser.slug}
                exclude={sponsorName ? [sponsorName] : undefined}
              />
            </div>
          )}
          {/* Third ad spot, under "Who can do this job". Not shown to Trade Pro members. */}
          {!access && <div className="v3-tw"><SponsorSlot ctx={sponsorCtx} spot={2} /></div>}
        </aside>
      </section>

      {!town && !(showFull && full) && (
        <section className="vp-mint">
          <div className="v3-wrap vp-mint-in two">
            <div>
              <div className="v3-eyebrow ink">{v.adds.eyebrow}</div>
              <h2 className="h">{isPublicTender ? v.adds.titlePublic : v.adds.titlePrivate}</h2>
              <p className="b">{isPublicTender ? v.adds.bodyPublic : v.adds.bodyPrivate}</p>
            </div>
            <div className="ctas">
              <a href={L(annualHref)} className="v3-pill ink">{v.adds.start}</a>
              {!isAward && !isClosed && saveLink("vp-ghost ink", "#1B1D3A")}
              <div className="pl"><PriceLine tpl={monthlyEnabled ? v.priceBoth : v.priceAnnual} cad={{ monthly: PRICING.proMonthly, annual: PRICING.proAnnual }} lang={lang} /></div>
            </div>
          </div>
        </section>
      )}

      <div className="v3-sticky">
        <div className="v3-sticky-in">
          <span className="v3-dot d" style={{ width: 10, height: 10 }} />
          <div className="txt ell">
            <b>{shortTitle}{buyer ? ` · ${buyer}.` : "."}</b>{" "}
            <span className="c">{status}{teaser.deadline && !isAward && !isClosed ? `, ${formatDate(teaser.deadline, lang, { month: "long", day: "numeric" })}.` : "."}</span>
          </div>
          {town?.post.post_kind === "tender_mirror" && town.post.official_url ? (
            <a href={town.post.official_url} target="_blank" rel="noopener noreferrer nofollow" className="v3-pill mint">{townTag(town)} ↗</a>
          ) : isAward || isClosed ? (
            <a href={L(tradeSlug ? `/rfps?category=${tradeSlug}` : "/rfps")} className="v3-pill mint">{t.closed.seeOpen} →</a>
          ) : locked && !(permission && bidHref) ? (
            <>
              {saveLink("v3-pill ghost vp-ic d")}
              <a href={L(upgradeHref)} className="v3-pill mint">{v.unlockArrow}</a>
            </>
          ) : bidHref ? (
            <a href={bidHref} target="_blank" rel="noopener noreferrer" className="v3-pill mint">{source.bidLabel} ↗</a>
          ) : null}
        </div>
      </div>
    </>
  );
}

function Block({ title, body }: { title: string; body: string | null }) {
  if (!body) return null;
  return (
    <section className="vp-block">
      <h2>{title}</h2>
      <p className="pre">{body}</p>
    </section>
  );
}
