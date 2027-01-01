import type { Metadata } from "next";
import Image from "next/image";
import { ReferBanner } from "@/components/public/refer-banner";
import { BidAlertBox } from "@/components/growth/bid-alert-box";
import { DigestSignupBlock } from "@/components/growth/digest-signup-block";
import { AdSlot } from "@/components/ads/ad-slot";
import { SponsorSlot } from "@/components/sponsors/sponsor-slot";
import { rotationSeed } from "@/lib/sponsors/model";
import { listContext } from "@/lib/ads/context";
import { PriceLine } from "@/components/v3-pages/price";
import { SubmitSelect } from "@/components/v3-pages/submit-select";
import { listRfps, withPublicRfpPhotos } from "@/lib/data/rfps";
import { resolveBoardCountry, type BoardCountry } from "@/lib/data/board-country";
import { bidAlertPlace } from "@/lib/digest/config";
import { getOpenRfpCounts } from "@/lib/data/rfp-counts";
import { getCategories, getPropertyTypes, getRegions } from "@/lib/data/taxonomy";
import { listAllRfpsCached } from "@/lib/data/trade-city";
import { getSession, hasActiveTradeAccess } from "@/lib/access/access";
import { accountsLive } from "@/lib/access/accounts-live";
import { compactDollars, daysUntil, isPastContract, parseAward } from "@/lib/data/fomo";
import { awardsOnRecord, boardStats, isOpenListing, isPmListing } from "@/lib/data/site-counters";
import { matchesSource, sourceLinkTarget, type BoardSource } from "@/lib/data/board-source";
import {
  BUYER_TYPES,
  VALUE_BANDS,
  boardQuery,
  boardRobots,
  buyerTypeOf,
  inClosingWindow,
  parseBoardParams,
  postedDate,
  valueBandOf,
  withBoardPatch,
  type BoardParams,
  type BuyerType,
  type ClosingWindow,
  type ValueBandKey,
} from "@/lib/data/board-filters";
import { isGcPackage } from "@/lib/gc/packages";
import { provinceFirst, regionCountry, rfpMarket } from "@/lib/visitor-geo";
import { getVisitorCountry } from "@/lib/visitor-geo.server";
import { publicTenderSource } from "@/lib/tenders/sources";
import { buyerFromSummary } from "@/lib/seo/rfp-meta";
import { signUpHrefForPlan } from "@/lib/billing/plan-intent";
import { PRICING } from "@/lib/site";
import type { RfpListItem } from "@/lib/data/types";
import { getLang, getT, setLangFrom } from "@/i18n/server";
import { getDictionary } from "@/i18n/dictionaries";
import { hasLocale, localizePath, type Locale } from "@/i18n/config";
import { alternatesFor } from "@/i18n/metadata";
import { fmt, formatDate, formatNumber, plural } from "@/i18n/format";
import { propertyTypeName, regionName, tradeName } from "@/i18n/terms";

const PAGE_SIZE = 30;
const AWARDED_PREVIEW = 9;
const SIDEBAR_TRADES = 11;
const HERO_IMG = "/images/photos/site-crew-deck.webp";

export async function generateMetadata({ params, searchParams }: { params: Promise<{ lang: string }>; searchParams: Promise<Record<string, string | undefined>> }): Promise<Metadata> {
  const { lang: raw } = await params;
  const lang: Locale = hasLocale(raw) ? raw : "en";
  const t = getDictionary(lang).board.meta;
  const [visitor, rawFilters] = await Promise.all([getVisitorCountry(), searchParams]);
  const filters = parseBoardParams(rawFilters);
  const country = resolveBoardCountry(filters, visitor.country);
  const countCountry = country === "all" ? null : country === "us" ? "US" : "CA";
  const open = (await getOpenRfpCounts(null, undefined, countCountry).catch(() => ({ totalOpen: 0 }))).totalOpen;
  return {
    // Live count + "free" in the title: searchers compare boards on volume and price.
    title: filters.view === "awarded" ? t.titleAwarded : open > 0 ? plural(open, t.titleCount, { n: lang === "en" ? String(open) : formatNumber(open, lang) }) : t.title,
    description: fmt(t.description, { lead: open > 0 ? plural(open, t.lead) : t.leadNone }),
    // Filtered views (trade, place, buyer type, value, closing window, tabs, page 2+) are the same
    // listings re-cut: out of the index, links still followed, canonical to the board itself.
    alternates: alternatesFor(lang, "/rfps"),
    robots: boardRobots(filters),
  };
}

type Country = BoardCountry;
type Closing = "all" | ClosingWindow;

/** "$498,992" / "498 992 $". */
function dollars(n: number, lang: Locale): string {
  const s = formatNumber(Math.round(n), lang === "es" ? "en" : lang);
  return lang === "fr" ? `${s} $` : `$${s}`;
}

const LockIcon = ({ size = 16, stroke = "#4B4F6B" }: { size?: number; stroke?: string }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke={stroke} strokeWidth="2" aria-hidden><rect x="3" y="7" width="10" height="7" rx="2" /><path d="M5.5 7V5a2.5 2.5 0 015 0v2" /></svg>
);

export default async function RfpsPage({
  searchParams,
  params,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
} & { params: Promise<object> }) {
  await setLangFrom(params);
  const t = getT("board");
  const v = getT("v3Pages").board;
  const lang = getLang();
  const L = (p: string) => localizePath(p, lang);
  const num = (n: number) => (lang === "en" ? String(n) : formatNumber(n, lang));
  const trade = (name: string) => tradeName(name, lang);
  // Known parameters with valid values only (lib/data/board-filters); the rest of the query string is ignored.
  const sp: BoardParams = parseBoardParams(await searchParams);
  const [allRfps, board, categories, allRegions, propertyTypes, access, session, visitor] = await Promise.all([
    listRfps({
      category: sp.category,
      region: sp.region,
      propertyType: sp.propertyType,
      q: sp.q,
      sort: sp.sort ?? "closing",
    }),
    listAllRfpsCached().catch(() => [] as RfpListItem[]),
    getCategories(),
    getRegions(),
    getPropertyTypes(),
    hasActiveTradeAccess(),
    getSession(),
    getVisitorCountry(),
  ]);
  const market = visitor.country;

  // Country: the visitor's market by default (U.S. visitors see U.S. work
  // first, Canadians Canadian), switchable with the tabs. A region filter
  // already picks a place, so it shows every country.
  const country = resolveBoardCountry(sp, market);
  const closing: Closing = sp.closing ?? "all";
  const source: BoardSource = sp.source ?? "all";
  const fb = getT("listDepth");
  const inCountry = (c: Country) => (r: RfpListItem) => c === "all" || (rfpMarket(r) === "US") === (c === "us");
  const inSource = (r: RfpListItem) => matchesSource(r, source);
  const inClosing = (r: RfpListItem) => inClosingWindow(r.deadline, closing);
  const rfps = allRfps.filter(inCountry(country)).filter(inSource);
  const openIn = (c: Country) => allRfps.filter((r) => isOpenListing(r) && inCountry(c)(r)).length;
  // Honest split of the headline: public tenders vs RFPs posted by property managers.
  const openPmIn = (c: Country) => allRfps.filter((r) => isOpenListing(r) && isPmListing(r) && inCountry(c)(r)).length;
  const openPublicIn = (c: Country) => allRfps.filter((r) => isOpenListing(r) && r.sourceType === "public_source" && inCountry(c)(r)).length;
  // Property-manager RFPs open anywhere in this country (whatever the trade/area filter).
  const pmOpenCountry = board.filter((r) => isOpenListing(r) && isPmListing(r) && inCountry(country)(r)).length;

  // Every number here is counted from the listings with the site-wide rules in
  // lib/data/site-counters (open now, closing in 7 days, award notices on record).
  const locked = accountsLive() && !access;
  const stats = boardStats(rfps);
  // Every award notice on record in this country (lib/data/site-counters). Only
  // the explicit "Canada and the U.S." view adds the two, like its open count.
  const awards = (() => {
    if (country !== "all") return awardsOnRecord(board, country === "us" ? "US" : "CA");
    const ca = awardsOnRecord(board, "CA");
    const us = awardsOnRecord(board, "US");
    return { contracts: ca.contracts + us.contracts, value: ca.value + us.value };
  })();
  // Country-first, then province/state-first: the visitor's own province leads
  // ("Ontario first, then the rest of Canada") unless they picked a region.
  const localProvince = !sp.region && country !== "all" && (country === "us") === (market === "US") ? visitor.province : null;
  const open = provinceFirst(rfps.filter((r) => r.status === "open"), localProvince, (r) => r.province);
  // Region pickers list the chosen country's regions.
  const regions = country === "all" ? allRegions : allRegions.filter((r) => (regionCountry(r) === "US") === (country === "us"));
  const past = rfps.filter((r) => r.status !== "open" && isPastContract(r));
  const otherClosed = rfps.filter((r) => r.status !== "open" && !isPastContract(r));
  const showAwarded = sp.view === "awarded";
  const gcOpen = open.filter(isGcPackage);
  const showGc = sp.view === "gc";
  const pageNum = Math.max(1, Number(sp.page) || 1);
  // The tab's listings after the closing window; buyer type and value narrow it further, and each
  // facet's counts come from the list narrowed by every OTHER filter.
  const scoped = (showAwarded ? [...past, ...otherClosed] : showGc ? gcOpen : open).filter(showAwarded ? () => true : inClosing);
  const buyerOk = (r: RfpListItem) => !sp.buyer || buyerTypeOf(r) === sp.buyer;
  const valueOk = (r: RfpListItem) => !sp.value || valueBandOf(r) === sp.value;
  const listing = scoped.filter(buyerOk).filter(valueOk);
  const buyerCounts = new Map<BuyerType, number>();
  for (const r of scoped.filter(valueOk)) {
    const b = buyerTypeOf(r);
    if (b) buyerCounts.set(b, (buyerCounts.get(b) ?? 0) + 1);
  }
  const valueCounts = new Map<ValueBandKey, number>();
  for (const r of scoped.filter(buyerOk)) valueCounts.set(valueBandOf(r), (valueCounts.get(valueBandOf(r)) ?? 0) + 1);
  // A filter only shows when it can tell listings apart: value needs at least one stated value
  // (open public tenders state none), buyer type needs two kinds of buyer.
  const showValue = Boolean(sp.value) || [...valueCounts.keys()].some((k) => k !== "not-stated");
  const showBuyer = Boolean(sp.buyer) || buyerCounts.size > 1;
  const pages = Math.max(1, Math.ceil(listing.length / PAGE_SIZE));
  const visible = listing.slice((pageNum - 1) * PAGE_SIZE, pageNum * PAGE_SIZE);
  const recent = !showAwarded && !showGc ? past.slice(0, AWARDED_PREVIEW) : [];
  const hydrated = await withPublicRfpPhotos([...visible, ...recent]);
  const pageItems = hydrated.slice(0, visible.length);
  const recentItems = hydrated.slice(visible.length);

  // URL helpers: every filter is a link or a GET form, so the board works without JS and stays crawlable.
  const href = (patch: { [K in keyof BoardParams]?: BoardParams[K] | null }) => {
    const qs = boardQuery(withBoardPatch(sp, patch));
    return L(qs ? `/rfps?${qs}` : "/rfps");
  };
  const pageHref = (n: number) => href({ page: n > 1 ? n : null });
  const clearAll = href({ category: null, region: null, propertyType: null, q: null, closing: null, source: null, value: null, buyer: null });

  // Sidebar: open listings per trade in this country (not narrowed by the trade filter, so you can switch).
  const tradeCounts = new Map<string, number>();
  for (const r of board) {
    if (r.status !== "open" || !inCountry(country)(r)) continue;
    for (const c of r.categories) tradeCounts.set(c, (tradeCounts.get(c) ?? 0) + 1);
  }
  const topTrades = categories
    .map((c) => ({ ...c, n: tradeCounts.get(c.name) ?? 0 }))
    .filter((c) => c.n > 0 || c.slug === sp.category)
    .sort((a, b) => b.n - a.n)
    .slice(0, SIDEBAR_TRADES);
  const maxTrade = Math.max(1, ...topTrades.map((c) => c.n));

  const category = sp.category ? categories.find((c) => c.slug === sp.category) : undefined;
  const region = sp.region ? regions.find((r) => r.slug === sp.region) : undefined;
  const propertyType = sp.propertyType ? propertyTypes.find((p) => p.slug === sp.propertyType) : undefined;
  const chips: { kind: string; label: string; href: string }[] = [];
  if (category) chips.push({ kind: v.chips.category, label: trade(category.name), href: href({ category: null }) });
  if (region) chips.push({ kind: v.chips.region, label: regionName(region.name, lang), href: href({ region: null }) });
  if (propertyType) chips.push({ kind: v.chips.propertyType, label: propertyTypeName(propertyType.name, lang), href: href({ propertyType: null }) });
  if (sp.q) chips.push({ kind: v.chips.q, label: sp.q, href: href({ q: null }) });
  if (closing !== "all") chips.push({ kind: v.chips.closing, label: fb.windows[closing], href: href({ closing: null }) });
  if (sp.buyer) chips.push({ kind: fb.chips.buyer, label: fb.buyer.types[sp.buyer], href: href({ buyer: null }) });
  if (sp.value) chips.push({ kind: fb.chips.value, label: fb.value.bands[sp.value], href: href({ value: null }) });
  if (source !== "all") chips.push({ kind: v.chips.source, label: source === "public" ? v.filters.sourcePublic : v.filters.sourcePm, href: href({ source: null }) });
  const hasFilters = chips.length > 0;

  const tabs = [
    { key: "open", label: t.tabs.open, count: open.length, href: href({ view: null }), active: !showAwarded && !showGc, show: true },
    { key: "gc", label: t.tabs.gc, count: gcOpen.length, href: href({ view: "gc" }), active: showGc, show: gcOpen.length > 0 || showGc },
    { key: "awarded", label: t.tabs.awarded, count: past.length + otherClosed.length, href: href({ view: "awarded" }), active: showAwarded, show: true },
  ].filter((x) => x.show);

  const countryWord = t.country[country];
  const proHref = L(signUpHrefForPlan("pro", "monthly"));
  const keep = (names: (keyof BoardParams)[]) =>
    names.filter((k) => sp[k] !== undefined).map((k) => <input key={k} type="hidden" name={k} value={String(sp[k])} />);

  // Weekly-email sign-ups: the visitor's filters, preselected. An area that is a whole country
  // ("United States") has no province to fill in, but still says which country's list to offer.
  // With no area picked and both countries showing, the long form starts from the visitor's own country.
  const signupPlace = region ? bidAlertPlace(region.province ?? region.name) : null;
  const signupCountry = signupPlace?.country ?? (region ? regionCountry(region) : country === "all" ? undefined : country === "us" ? "US" : "CA");
  const signupTrades = category ? [category.slug] : [];
  const weeklyEmail = <DigestSignupBlock source="board" className="vp-signup" country={signupCountry} province={signupPlace?.province} trades={signupTrades} />;

  const row = (r: RfpListItem) => {
    const isOpen = r.status === "open";
    const d = isOpen ? daysUntil(r.deadline) : null;
    const tone = !isOpen ? "past" : d !== null && d <= 0 ? "today" : d === 1 ? "tomorrow" : "later";
    const award = !isOpen && isPastContract(r) ? parseAward(r.summary) : null;
    const src = r.sourceType === "public_source" ? publicTenderSource(r.slug) : null;
    const portal = src ? (t.detail.sources[src.key]?.portal ?? src.portal).replace(/^(the|le|la|les|el|los|las) /i, "") : null;
    const kind = isGcPackage(r) ? v.row.gc : !isOpen && award ? v.row.award : src ? v.row.publicTender : v.row.pmRfp;
    const buyer = buyerFromSummary(r.summary) ?? (src ? null : v.row.pmBuyer);
    const where = regionName(r.city ? `${r.city}${r.province ? `, ${r.province}` : ""}` : (r.regionName ?? r.province ?? ""), lang);
    const left = !isOpen
      ? award ? v.row.awarded : v.row.closed
      : d === null ? v.row.noDate : d <= 0 ? v.row.today : d === 1 ? v.row.tomorrow : fmt(v.row.daysLeft, { n: num(d) });
    const mon = r.deadline ? formatDate(r.deadline, lang, { month: "short" }) : "";
    const day = r.deadline ? String(Number(r.deadline.slice(8, 10))) : "—";
    const link = L(`/rfps/${r.slug}`);
    // When the buyer posted it (or, failing that, when we first stored it). No "updated" date: we don't keep a trustworthy one.
    const posted = postedDate(r);
    return (
      <article key={r.slug} className="vp-row">
        <div className={`vp-date ${tone}`}>
          <span className="mo">{isOpen ? fmt(v.row.closes, { mon }) : mon}</span>
          <span className="n">{day}</span>
          <span className="l">{left}</span>
        </div>
        <div className="vp-row-main">
          <div className="vp-row-tags">
            {r.categories[0] && <span className="vp-tag">{trade(r.categories[0])}</span>}
            <span className="vp-kind">{portal ? `${kind} · ${portal}` : kind}</span>
          </div>
          <h3 className="vp-row-title"><a href={link}>{r.title}</a></h3>
          <div className="vp-row-meta">
            {buyer && (
              <span><svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="#4B4F6B" strokeWidth="1.8" aria-hidden><path d="M2.5 14V4.5L8 2l5.5 2.5V14M6 14v-3.5h4V14M1.5 14h13" /></svg>{buyer}</span>
            )}
            {where && (
              <span><svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="#4B4F6B" strokeWidth="1.8" aria-hidden><path d="M8 14.5s4.5-4.2 4.5-7.8a4.5 4.5 0 00-9 0c0 3.6 4.5 7.8 4.5 7.8z" /><circle cx="8" cy="6.5" r="1.6" /></svg>{where}</span>
            )}
            {posted && (
              <span className="vp-posted"><svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="#4B4F6B" strokeWidth="1.8" aria-hidden><rect x="2" y="3" width="12" height="11" rx="2" /><path d="M2 7h12M5.5 1.5v3M10.5 1.5v3" /></svg>{fmt(fb.posted, { date: formatDate(`${posted}T12:00:00Z`, lang, { month: "short", day: "numeric" }) })}</span>
            )}
          </div>
        </div>
        <div className="vp-row-side">
          {award ? (
            <div>
              <div className="vp-kicker">{v.row.value}</div>
              <div className="vp-row-val">{award.amount ? dollars(award.amount, lang) : "—"}</div>
              {award.winner && <div className="vp-row-win">{fmt(v.row.wonBy, { winner: award.winner })}</div>}
            </div>
          ) : locked && isOpen ? (
            <div>
              <div className="vp-kicker"><LockIcon size={13} />{v.row.locked}</div>
              <div className="vp-shim shim" aria-hidden><span style={{ width: "100%" }} /><span style={{ width: "82%" }} /><span style={{ width: "58%" }} /></div>
            </div>
          ) : (
            <div className="vp-kicker">{isOpen ? v.row.unlocked : v.row.closedNote}</div>
          )}
          <div className="vp-row-ctas">
            {locked && isOpen && (
              <a href={link} className="vp-save" aria-label={v.row.save} title={v.row.save}>
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#1B1D3A" strokeWidth="1.8" aria-hidden><path d="M4 2h8v12l-4-3-4 3z" /></svg>
              </a>
            )}
            <a href={link} className="vp-view">{v.row.view} <span className="go" aria-hidden>→</span></a>
          </div>
        </div>
      </article>
    );
  };

  // Numbered pages around the current one.
  const pageList: number[] = [];
  const from = Math.max(1, Math.min(pageNum - 4, pages - 8));
  for (let p = from; p <= Math.min(pages, from + 8); p++) pageList.push(p);

  return (
    <>
      <div className="v3-top">
        <section className="v3-wrap vp-hero">
          <div className="vp-hero-main">
            <div className="vp-eyebrow"><span className="vp-ping" aria-hidden><span className="ping" /><span /></span>{fmt(v.eyebrow, { country: countryWord })}</div>
            <h1 className="vp-h1">{t.hero.title}</h1>
            <p className="vp-lead">{t.hero.body}</p>
            <nav aria-label={t.country.aria} className="vp-ctabs">
              {(["ca", "us", "all"] as const).map((c) => (
                <a key={c} href={href({ country: c })} aria-current={country === c ? "page" : undefined}>
                  {t.country[c]}<span className="c">{num(openIn(c))}</span>
                </a>
              ))}
            </nav>
          </div>
          <div className="vp-hero-card zoom">
            <Image src={HERO_IMG} alt="" fill priority sizes="(max-width: 1023px) 100vw, 480px" className="kb vp-hero-img" />
            <div className="vp-hero-shade" />
            <div className="vp-hero-stats">
              <div className="big">{num(openIn(country))}</div>
              <div className="sub">{v.openIn[country]}</div>
              <div className="split">
                {plural(openPublicIn(country), v.openSplit.public, { n: num(openPublicIn(country)) })}
                {/* A "0 property-manager RFPs" half reads as an empty board: shown only once there is one. */}
                {openPmIn(country) > 0 && <>{" · "}{plural(openPmIn(country), v.openSplit.pm, { n: num(openPmIn(country)) })}</>}
              </div>
              <div className="two">
                <div><span className="n">{num(stats.closingThisWeek)}</span><div className="l">{v.closing7}</div></div>
                <div>
                  <a href={L("/contract-winners")} className="n nu">{awards.value > 0 ? compactDollars(awards.value, lang) : num(stats.pastContracts)}</a>
                  <div className="l">{awards.value > 0 ? plural(awards.contracts, v.awarded, { n: num(awards.contracts) }) : t.stats.pastAwards}</div>
                </div>
              </div>
            </div>
          </div>
        </section>
        <div className="v3-wrap vp-searchwrap">
          <form action={L("/rfps")} method="get" className="vp-pillform">
            {keep(["country", "view", "sort", "propertyType", "closing", "source", "value", "buyer"])}
            <label className="vp-pf first">
              <span>{v.search.trade}</span>
              <select name="category" defaultValue={sp.category ?? ""}>
                <option value="">{v.search.allTrades}</option>
                {categories.map((c) => <option key={c.slug} value={c.slug}>{trade(c.name)}</option>)}
              </select>
            </label>
            <label className="vp-pf">
              <span>{v.search.area}</span>
              <select name="region" defaultValue={sp.region ?? ""}>
                <option value="">{v.search.allRegions}</option>
                {regions.map((r) => <option key={r.slug} value={r.slug}>{regionName(r.name, lang)}</option>)}
              </select>
            </label>
            <label className="vp-pf grow">
              <span>{v.search.keyword}</span>
              <input type="search" name="q" defaultValue={sp.q ?? ""} placeholder={v.search.placeholder} />
            </label>
            <button type="submit" className="vp-pf-go">{v.search.submit}</button>
          </form>
        </div>
      </div>

      <section className="v3-wrap">
        <div className="vp-bar">
          <div className="vp-bar-l">
            <nav aria-label={t.tabs.aria} className="vp-tabs">
              {tabs.map((tab) => (
                <a key={tab.key} href={tab.href} aria-current={tab.active ? "page" : undefined} className={tab.active ? "on" : "lift"}>
                  {tab.label}<span className="c">{num(tab.count)}</span>
                </a>
              ))}
            </nav>
            <span className="vp-count">
              <b>{plural(listing.length, t.count, { n: num(listing.length) })}</b>
              {pages > 1 && fmt(t.pageOf, { page: num(pageNum), pages: num(pages) })}
            </span>
          </div>
          <div className="vp-bar-r">
            {locked && (
              <span className="vp-lockline"><LockIcon />{t.locked.previews} <a href={L("/pricing")}>{t.locked.unlock}</a></span>
            )}
            <form action={L("/rfps")} method="get" className="vp-sort">
              {keep(["country", "view", "category", "region", "propertyType", "q", "closing", "source", "value", "buyer"])}
              <label>
                <span>{v.sort}</span>
                <SubmitSelect name="sort" defaultValue={sp.sort ?? "closing"}>
                  <option value="closing">{t.sort.closing}</option>
                  <option value="newest">{t.sort.newest}</option>
                </SubmitSelect>
              </label>
              <noscript><button type="submit">{v.filters.apply}</button></noscript>
            </form>
          </div>
        </div>

        <div className="vp-grid">
          <div className="vp-filters">
            <input type="checkbox" id="vp-ft" className="vp-ft-cb v3-sr" />
            <label htmlFor="vp-ft" className="vp-filters-toggle">{v.filters.title}{hasFilters && <span className="c">{num(chips.length)}</span>}</label>
            <aside className="vp-aside">
              <div className="vp-aside-head">
                <h2>{v.filters.title}</h2>
                <a href={clearAll}>{v.filters.clear}</a>
              </div>

              <div>
                <div className="v3-label">{v.filters.category}</div>
                <div className="vp-trades">
                  {topTrades.map((c) => {
                    const on = c.slug === sp.category;
                    return (
                      <a key={c.slug} href={href({ category: on ? null : c.slug })} aria-current={on ? "true" : undefined} className="fbtn">
                        <span className="nm">{trade(c.name)}</span><span className="ct">{num(c.n)}</span>
                        <span className="tr"><span style={{ width: `${Math.max(5, Math.round((c.n / maxTrade) * 100))}%` }} /></span>
                      </a>
                    );
                  })}
                </div>
                <a href={L("/trades")} className="vp-more">{fmt(v.filters.seeAllTrades, { n: num(categories.length) })}</a>
              </div>

              {!showAwarded && (
                <div>
                  <div className="v3-label">{v.filters.closing}</div>
                  <div className="vp-wins">
                    {(["all", "today", "tomorrow", "week", "two-weeks", "month", "later"] as const).map((w) => (
                      <a key={w} href={href({ closing: w === "all" ? null : w })} aria-current={closing === w ? "true" : undefined}>{fb.windows[w]}</a>
                    ))}
                  </div>
                </div>
              )}

              {showBuyer && (
                <div>
                  <div className="v3-label">{fb.buyer.title}</div>
                  <div className="vp-wins">
                    <a href={href({ buyer: null })} aria-current={sp.buyer ? undefined : "true"}>{fb.buyer.any}</a>
                    {BUYER_TYPES.filter((b) => buyerCounts.has(b) || b === sp.buyer).map((b) => (
                      <a key={b} href={href({ buyer: sp.buyer === b ? null : b })} aria-current={sp.buyer === b ? "true" : undefined}>
                        {fb.buyer.types[b]} <span className="c">{num(buyerCounts.get(b) ?? 0)}</span>
                      </a>
                    ))}
                  </div>
                </div>
              )}

              {showValue && (
                <div>
                  <div className="v3-label">{fb.value.title}</div>
                  <div className="vp-wins">
                    <a href={href({ value: null })} aria-current={sp.value ? undefined : "true"}>{fb.value.any}</a>
                    {[...VALUE_BANDS.map((b) => b.key), "not-stated" as const].filter((k) => valueCounts.has(k) || k === sp.value).map((k) => (
                      <a key={k} href={href({ value: sp.value === k ? null : k })} aria-current={sp.value === k ? "true" : undefined}>
                        {fb.value.bands[k]} <span className="c">{num(valueCounts.get(k) ?? 0)}</span>
                      </a>
                    ))}
                  </div>
                  <p className="small muted" style={{ marginTop: 8 }}>{fb.value.note}</p>
                </div>
              )}

              <div>
                <div className="v3-label">{v.filters.source}</div>
                {/* Each option shows that source only (lib/data/board-source); the active one links back to all. */}
                <div className="vp-wins">
                  {(["all", "public", "pm"] as const).map((s) => {
                    const target = sourceLinkTarget(source, s);
                    const label = s === "all" ? v.filters.sourceAll : s === "public" ? v.filters.sourcePublic : v.filters.sourcePm;
                    return (
                      <a key={s} href={href({ source: target === "all" ? null : target })} aria-current={source === s ? "true" : undefined}>
                        {label}
                      </a>
                    );
                  })}
                </div>
              </div>

              <form action={L("/rfps")} method="get" className="vp-aside-form">
                {keep(["country", "view", "category", "q", "sort", "closing", "source", "value", "buyer"])}
                <label>
                  <span className="v3-label">{v.filters.region}</span>
                  <SubmitSelect name="region" defaultValue={sp.region ?? ""}>
                    <option value="">{v.search.allRegions}</option>
                    {regions.map((r) => <option key={r.slug} value={r.slug}>{regionName(r.name, lang)}</option>)}
                  </SubmitSelect>
                </label>
                <a href={L("/regions")} className="vp-more">{fmt(v.filters.browseRegions, { n: num(regions.length) })}</a>
                <label>
                  <span className="v3-label">{v.filters.propertyType}</span>
                  <SubmitSelect name="propertyType" defaultValue={sp.propertyType ?? ""}>
                    <option value="">{v.filters.allPropertyTypes}</option>
                    {propertyTypes.map((p) => <option key={p.slug} value={p.slug}>{propertyTypeName(p.name, lang)}</option>)}
                  </SubmitSelect>
                </label>
                <noscript><button type="submit" className="v3-pill navy">{v.filters.apply}</button></noscript>
              </form>

              <a className="vp-promo blk" href={proHref}>
                <span className="v3-label mint">{v.promo.eyebrow}</span>
                <span className="t">{v.promo.title}</span>
                <span className="p"><PriceLine tpl={v.promo.price} cad={{ monthly: PRICING.proMonthly, annual: PRICING.proAnnual }} lang={lang} /></span>
                <span className="b">{v.promo.cta}</span>
              </a>

              {/* The same weekly email, one field. Trade Pro members already get a daily one. */}
              {!access && (
                <BidAlertBox source="board" className="vp-signup" province={signupPlace?.province} country={signupCountry ?? market} trades={signupTrades} signedIn={Boolean(session)} />
              )}
            </aside>
          </div>

          <div className="vp-results">
            {hasFilters && (
              <div className="vp-chips">
                {chips.map((c) => (
                  <a key={c.kind} href={c.href} aria-label={fmt(v.chips.remove, { kind: c.kind, label: c.label })}>
                    <span>{c.kind}: <b>{c.label}</b></span>
                    <svg width="10" height="10" viewBox="0 0 16 16" fill="none" stroke="#1B1D3A" strokeWidth="3" aria-hidden><path d="M3 3l10 10M13 3L3 13" /></svg>
                  </a>
                ))}
              </div>
            )}

            {/* No property-manager RFPs open in this country: say so, and invite the first one (never a made-up listing). */}
            {pmOpenCountry === 0 && !showAwarded && source !== "public" && (
              <div className="vp-pmcard">
                <div>
                  <div className="v3-label">{v.pmEmpty.eyebrow}</div>
                  <h2 className="h">{v.pmEmpty.title}</h2>
                  <p className="b">{v.pmEmpty.body}</p>
                </div>
                <a href={L("/rfp-writer")} className="v3-pill navy">{v.pmEmpty.cta}</a>
              </div>
            )}

            {pageItems.length === 0 && source === "pm" && pmOpenCountry === 0 && !showAwarded ? null : pageItems.length > 0 ? (
              <>
                <div className="vp-rows">
                  {pageItems.slice(0, 5).map(row)}
                  {/* Supplier ad after 5 organic results, only on a one-trade view (lib/ads, off unless PMRFP_ADS_ENABLED). */}
                  {!showAwarded && pageItems.length > 5 && category && (
                    <AdSlot
                      className="v3-tw my-3"
                      placement="opportunity_list_inline"
                      context={listContext(
                        {
                          trade: category.slug,
                          country: country === "us" || (country === "all" && market === "US") ? "US" : "CA",
                          province: region ? (region.province ?? region.name) : null,
                          organicCount: pageItems.length,
                          subject: `list:${category.slug}:${region?.slug ?? "all"}:${pageNum}`,
                        },
                        { lang },
                      )}
                    />
                  )}
                  {weeklyEmail}
                  {pageItems.slice(5).map(row)}
                </div>
                {pages > 1 && (
                  <nav aria-label={t.pagination.aria} className="vp-pages">
                    <span className="lbl">{fmt(v.page, { page: num(pageNum), pages: num(pages) })}</span>
                    <div className="nums">
                      {pageList.map((p) => (
                        <a key={p} href={pageHref(p)} aria-current={p === pageNum ? "page" : undefined}>{num(p)}</a>
                      ))}
                    </div>
                    <div className="pn">
                      {pageNum > 1 && <a href={pageHref(pageNum - 1)} className="prev">{v.prev}</a>}
                      {pageNum < pages && <a href={pageHref(pageNum + 1)} className="next">{v.next}</a>}
                    </div>
                  </nav>
                )}
              </>
            ) : (
              <>
                <div className="vp-empty fadeup">
                  <div className="z" aria-hidden>0</div>
                  <div>
                    <div className="v3-label">{v.empty.eyebrow}</div>
                    <h2 className="h">{showAwarded ? t.empty.awarded : showGc ? t.empty.gc : v.empty.title}</h2>
                    <p className="b">{hasFilters ? v.empty.body : t.empty.unfiltered}</p>
                    <div className="ctas">
                      {hasFilters && <a href={clearAll} className="v3-pill navy">{v.empty.clear}</a>}
                      <a href="#weekly-email" className="vp-ghost">{v.empty.email}</a>
                    </div>
                  </div>
                </div>
                <div id="weekly-email" style={{ marginTop: 20, scrollMarginTop: 110 }}>{weeklyEmail}</div>
              </>
            )}
            {/* One labelled sponsor card under the list (never above it); it changes every hour. Not shown to Trade Pro members. */}
            {!access && (
              <SponsorSlot
                className="v3-tw mt-8 max-w-md"
                ctx={{
                  placement: "rfp_board",
                  market: country === "us" || (country === "all" && market === "US") ? "US" : "CA",
                  province: region ? (region.province ?? region.name) : null,
                  categories: category ? [category.slug] : [],
                  seed: rotationSeed(`board|${category?.slug ?? ""}|${region?.slug ?? ""}`),
                }}
              />
            )}
          </div>
        </div>
      </section>

      {recentItems.length > 0 && (
        <section className="vp-awards">
          <div className="v3-wrap vp-awards-in">
            <div className="vp-awards-head">
              <div>
                <div className="v3-eyebrow mint">{t.recent.eyebrow}</div>
                <h2 className="vp-h2 light">{t.recent.title}</h2>
              </div>
              <p>
                {t.recent.body}{" "}
                <a href={href({ view: "awarded" })}>{plural(past.length, t.recent.all, { n: num(past.length) })} →</a>
              </p>
            </div>
            <div className="vp-awards-grid">
              {recentItems.map((r) => {
                const a = parseAward(r.summary);
                return (
                  <a key={r.slug} className="vp-award blk" href={L(`/rfps/${r.slug}`)}>
                    <span className="hd"><span className="tg">{r.categories[0] ? trade(r.categories[0]) : t.tabs.awarded}</span><span className="dt">{r.deadline ? formatDate(r.deadline, lang) : ""}</span></span>
                    <span className="val">{a.amount ? dollars(a.amount, lang) : "—"} <span className="cur">{rfpMarket(r) === "US" ? "USD" : "CAD"}</span></span>
                    <span className="ti">{r.title}</span>
                    {a.winner && <span className="ft">{fmt(v.awardsWonBy, { winner: a.winner })}{buyerFromSummary(r.summary) ? ` · ${buyerFromSummary(r.summary)}` : ""}</span>}
                  </a>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* Plain crawlable links to the other list pages. */}
      <nav className="v3-wrap" aria-label={fb.browse.title} style={{ display: "flex", flexWrap: "wrap", gap: "8px 20px", padding: "24px 0" }}>
        <b>{fb.browse.title}:</b>
        <a href={L("/trades")}>{fb.browse.trades}</a>
        <a href={L("/regions")}>{fb.browse.regions}</a>
        <a href={L("/buyers")}>{fb.browse.buyers}</a>
        <a href={L("/directory")}>{fb.browse.directory}</a>
        <a href={L("/contract-winners")}>{fb.browse.awards}</a>
      </nav>

      <div className="v3-wrap vp-refer v3-tw">
        <ReferBanner variant="subtle" />
      </div>

      <section className="vp-mint">
        <div className="v3-wrap vp-mint-in">
          <div className="big">{num(stats.closingThisWeek)}</div>
          <div>
            <h2 className="h">{v.mint.title}</h2>
            <p className="b"><PriceLine tpl={v.mint.body} cad={{ monthly: PRICING.proMonthly, annual: PRICING.proAnnual }} lang={lang} w="22em" /></p>
          </div>
          <div className="ctas">
            <a href={proHref} className="v3-pill ink">{v.mint.start}</a>
            <a href={L("/sign-up?role=trade")} className="vp-ghost ink">{v.mint.join}</a>
          </div>
        </div>
      </section>

      <div className="v3-sticky">
        <div className="v3-sticky-in">
          <span className="v3-dot d" style={{ width: 10, height: 10 }} />
          <div className="txt">
            <b>{fmt(v.sticky.open[country], { n: num(openIn(country)) })}</b>{" "}
            <span className="c">{fmt(v.sticky.closing, { n: num(stats.closingThisWeek) })}</span>
          </div>
          {/* Property managers write their RFP first; sign-up only at "Post it free". */}
          <a href={L("/rfp-writer")} className="v3-pill ghost">{v.sticky.post}</a>
          <a href={proHref} className="v3-pill mint">{v.sticky.cta}</a>
        </div>
      </div>
    </>
  );
}
