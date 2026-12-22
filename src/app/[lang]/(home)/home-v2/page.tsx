import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ServerMarketProvider } from "@/components/geo/server-market";
import { PlatformShell } from "@/components/platform/platform-shell";
import { CineStory, type CineBeat, type Shot } from "@/components/home-v2/cine-story";
import { HomeBoard, type BoardItem, type BoardTrade } from "@/components/home-v2/home-board";
import { HomeTracker } from "@/components/home-v2/home-tracker";
import { Advertise, Businesses, FinishedWork, MajorProjects, Suppliers, Trades, type BizCard, type CtaLink, type MajorCard, type TradeTile, type WorkCard } from "@/components/home-v2/market";
import { BuyerNote, ProMember, TradePro, type MailPreview } from "@/components/home-v2/trade-pro";
import type { PriceOption } from "@/components/home-v2/pro-price";
import { GlobalFooter } from "@/components/footer/global-footer";
import "@/components/home-v2/home-v2.css";
import { getSession, isDemoMode } from "@/lib/access/access";
import { compactDollars, daysUntil } from "@/lib/data/fomo";
import { listVendors } from "@/lib/data/directory";
import { listRfps } from "@/lib/data/rfps";
import type { VendorListItem } from "@/lib/data/types";
import { homeV2Enabled, sampleMode } from "@/lib/home-v2/config";
import { areasIn, provincesFirst } from "@/lib/home-v2/live-rows";
import { majorSummary } from "@/lib/home-v2/major";
import { PREVIEW_COMPANIES, PREVIEW_PROJECTS } from "@/lib/home-v2/preview";
import { canUpgrade, compareRows, proOffer, proViewer } from "@/lib/home-v2/pro";
import { checkoutPath } from "@/lib/billing/checkout-flow";
import { signUpHrefForPlan } from "@/lib/billing/plan-intent";
import { digestSubject } from "@/lib/alerts/digest";
import { weeklyDigestEnabled } from "@/lib/digest/config";
import { amountLabel } from "@/lib/pricing/money";
import { FREE_PROJECT_LIMIT } from "@/lib/projects/limits";
import { getSponsorSnapshot } from "@/lib/sponsors/data";
import { rotationSeed } from "@/lib/sponsors/model";
import { pickSponsorUnit } from "@/lib/sponsors/pick";
import { sponsorPrice } from "@/lib/sponsors/pricing";
import { emailPreview } from "@/lib/tenders/email-preview";
import { MAJOR_PROJECT_CATEGORIES } from "@/lib/major-projects/model";
import { tradePhoto } from "@/lib/photos";
import { coverOf, listWork, portfolioFor, spreadAcrossCompanies, workPath } from "@/lib/portfolio-imports/store";
import { HeroSearch, type HeroSearchMode } from "@/components/home-v2/hero-search";
import { RoleEntryPicker, type RoleEntry } from "@/components/home-v2/role-entry";
import { awardsOnRecord, isPmListing } from "@/lib/data/site-counters";
import { listAllRfpsCached } from "@/lib/data/trade-city";
import type { RfpListItem } from "@/lib/data/types";
import { getUsdPerCad } from "@/lib/fx";
import { loadPermitCityStats } from "@/lib/open-data/permit-pages";
import { frenchLast, openTenders, platformContext } from "@/lib/platform/feed";
import { SIGN_UP } from "@/lib/platform/nav";
import { visitorStats } from "@/lib/platform/visitor-stats";
import { getVisitorCountry, getVisitorMarket } from "@/lib/visitor-geo.server";
import { getT, setLangFrom } from "@/i18n/server";
import { localizePath, type Locale } from "@/i18n/config";
import { formatDate, formatNumber } from "@/i18n/format";
import { regionName, tradeName } from "@/i18n/terms";

/**
 * The home as a short scroll story that ends in the live board, usable in place.
 * Shown at `/` to signed-out visitors in English ((home)/page.tsx, which also
 * sets the title and the rest of the metadata there). This address stays open so
 * a signed-in member can look at it too; it is not linked and out of the index.
 * PMRFP_HOME_V2=off hides both. English copy only for now.
 *
 * Every record on the page comes from the same reads as the members' home and the
 * board (openTenders, listWinners, awardsOnRecord, permit stats). In local demo
 * mode those reads return the built-in sample rows, so the page says so at the top.
 * Sample rows cannot reach production: see sampleMode (lib/home-v2/config).
 */
export const dynamic = "force-dynamic";

const BOARD_CAP = 300;
const TRADE_CHIPS = 7;
/** A count is only shown once it says something. Below this, the plain words do. */
const COUNT_MIN = 25;

export async function generateMetadata(): Promise<Metadata> {
  return { title: "New home", robots: { index: false, follow: false } };
}

/**
 * Local demo mode only: the built-in sample rows closed in mid-2026, so the
 * preview rolls their dates forward to show a working board. They stay marked
 * as sample everywhere they render. Production never reaches this (no demo mode there).
 */
async function sampleOpen(country: "CA" | "US"): Promise<RfpListItem[]> {
  const rows = await listRfps({ country }).catch(() => [] as RfpListItem[]);
  const day = 86_400_000;
  return rows.map((r, i) => ({ ...r, status: "open" as const, deadline: new Date(Date.now() + (1 + i * 3) * day).toISOString().slice(0, 10) }));
}

function placeOf(r: RfpListItem, lang: Locale): string {
  return regionName(r.city ? `${r.city}${r.province ? `, ${r.province}` : ""}` : (r.regionName ?? r.province ?? ""), lang);
}

function closesParts(deadline: string | null, lang: Locale): { day: string; month: string } {
  if (!deadline) return { day: "-", month: "" };
  const at = `${deadline.slice(0, 10)}T12:00:00Z`;
  return { day: String(Number(deadline.slice(8, 10))), month: formatDate(at, lang, { month: "short" }).replace(".", "") };
}

export default async function HomeV2Page({ params }: { params: Promise<object> }) {
  if (!homeV2Enabled()) notFound();
  const lang = await setLangFrom(params);
  const L = (p: string) => localizePath(p, lang);
  const mode = sampleMode(isDemoMode());
  const sample = mode === "sample";
  const blank = mode === "blank";
  // The country comes from the request itself, so every read starts at once. None may wait
  // for another: each trip to the database adds about a third of a second to every visit.
  const country = await getVisitorMarket();
  const countryName = country === "US" ? "the U.S." : "Canada";
  const visitorProvince = () => getSession().catch(() => null).then((session) => getVisitorCountry({ session })).then((c) => c.province ?? null, () => null);
  const [{ regions, categories, session }, sponsors, rawOpen, awardsValue, permits, fx, allVendors, allSuppliers, major] = await Promise.all([
    platformContext(),
    getSponsorSnapshot().catch(() => []),
    blank ? [] : sample ? sampleOpen(country) : openTenders(country).then((rows) => rows.filter((r) => !r.isDemo)),
    blank ? 0 : listAllRfpsCached().then((rows) => awardsOnRecord(rows, country).value).catch(() => 0),
    loadPermitCityStats().then((cities) => cities.filter((c) => c.country === country).reduce((a, c) => a + c.count, 0)).catch(() => 0),
    getUsdPerCad(),
    listVendors({ country }).catch(() => [] as VendorListItem[]),
    listVendors({ orgType: "supplier", country }).catch(() => [] as VendorListItem[]),
    // Canada only, like the page it leads to.
    country === "CA" && mode === "real" ? visitorProvince().then(majorSummary).catch(() => null) : null,
  ]);
  const vendors = blank ? [] : allVendors;
  const suppliers = blank ? [] : allSuppliers;
  const open = frenchLast(rawOpen, lang);
  const stats = visitorStats({ open, awardsValue, permits });
  const demo = sample;
  const num = (n: number) => formatNumber(n, lang);
  // Sample rows stand for jobs property managers posted (that is what the demo set is).
  const postedByPm = (r: RfpListItem) => isPmListing(r) || (sample && r.isDemo);

  // The board: this country's open tenders, the soonest closing ones when there are many, slimmed to what a card shows.
  const regionSlug = (r: RfpListItem): string | null =>
    regions.find((g) => g.name === r.regionName)?.slug ??
    regions.find((g) => g.province && (g.province === r.province || g.name === r.province))?.slug ??
    null;
  const items: BoardItem[] = frenchLast(rawOpen.slice(0, BOARD_CAP), lang).map((r) => {
    const { day, month } = closesParts(r.deadline, lang);
    return {
      slug: r.slug,
      title: r.title.length > 140 ? `${r.title.slice(0, 138)}…` : r.title,
      trade: r.categories[0] ? tradeName(r.categories[0], lang) : null,
      tradeKey: r.categories[0] ?? null,
      place: placeOf(r, lang),
      region: regionSlug(r),
      days: daysUntil(r.deadline),
      day,
      month,
      pm: postedByPm(r),
      demo: r.isDemo,
    };
  });
  const tradeCounts = new Map<string, number>();
  for (const it of items) if (it.tradeKey) tradeCounts.set(it.tradeKey, (tradeCounts.get(it.tradeKey) ?? 0) + 1);
  const trades: BoardTrade[] = [...tradeCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, TRADE_CHIPS)
    .map(([key, count]) => ({ key, count, label: tradeName(key, lang), slug: categories.find((c) => c.name === key)?.slug ?? null }));
  const regionOptions = provincesFirst(regions)
    .filter((g) => items.some((it) => it.region === g.slug))
    .map((g) => ({ slug: g.slug, label: regionName(g.name, lang) }));


  // Where "Post a project" goes: straight to the RFP form when signed in, else sign-up that returns there.
  const postPath = "/pm-dashboard/rfps/new";
  const signUp = (role: string, next?: string) => `${L(SIGN_UP)}?role=${role}${next ? `&next=${encodeURIComponent(next)}` : ""}`;
  const postHref = session ? L(postPath) : signUp("property_manager", postPath);
  const joinTrade = session ? L("/rfps") : signUp("trade", "/rfps");

  // Real photos of finished work, from businesses whose listing is live in this country.
  // On localhost the sample directory has none of them, so the preview uses the ones in this repo.
  const nameOf = new Map([...vendors, ...suppliers].map((v) => [v.slug, v.name]));
  const workNames = sample && country === "CA" ? new Map(Object.entries(PREVIEW_COMPANIES)) : nameOf;
  const workPage = `${L("/directory")}?photos=1`;
  const wide = spreadAcrossCompanies(
    listWork(workNames.keys()).filter((w) => coverOf(w.entry).width > coverOf(w.entry).height),
    40,
  );
  const shot = (w: (typeof wide)[number]): Shot => ({ src: coverOf(w.entry).thumb, alt: coverOf(w.entry).alt });
  // Five for the grid, then the story borrows others where there are enough.
  // A whole building leads when there is one (it is shown largest); otherwise the first in line.
  const gridWork = wide.slice(0, 5).sort((a, b) => Number(/building/i.test(b.entry.title)) - Number(/building/i.test(a.entry.title)));
  const storyWork = wide.length >= 11 ? wide.slice(5, 11) : wide;

  // The story stays general on purpose (owner's call, Dec 20): categories and kinds of
  // members that lead to general pages, never one tender, one business or one award.
  // Slides 2 and 3 follow one thread: a leak in one unit, then that leak written up as one RFP.
  // The card lists what the real RFP form asks for; it is not a listing.
  const roofing = categories.find((c) => c.name.toLowerCase().includes("roof"));
  const roofingHref = roofing ? `${L("/rfps")}?category=${roofing.slug}` : L("/rfps");
  const awards = stats.find((s) => s.key === "awards")?.n ?? 0;

  const beats: CineBeat[] = [
    {
      key: "need",
      step: "Need",
      line: "Behind every property is an",
      accent: "opportunity.",
      sub: "One leak on the top floor. For the building it is a problem. For a roofer it is the next job.",
      cta: { label: "Find work like this", href: roofingHref },
      still: "/images/home-v2/leak.webp",
      focus: { kicker: "The problem", label: "Water coming through the ceiling", also: "Draft around the windows" },
    },
    {
      key: "rfp",
      step: "RFP",
      line: "Turn requirements into",
      accent: "opportunities.",
      sub: "Write the leak up once. Every roofer prices the same job, by the same closing date.",
      cta: { label: "Post a project free", href: postHref },
      still: "/images/home-v2/property.webp",
      focus: {
        kicker: "Example RFP",
        label: "Roof leak repair",
        rows: [
          { k: "Problem", v: "Water coming through the ceiling" },
          { k: "Trade", v: "Roofing" },
          { k: "Site visit", v: "Before bids close" },
          { k: "Insurance", v: "Proof required" },
          { k: "Bids close", v: "On the date you set" },
        ],
        done: "Ready to post",
      },
    },
    {
      key: "bids",
      step: "Bids",
      line: "Connect with the people who",
      accent: "make it happen.",
      sub: "Contractors see the job and decide to bid. Suppliers are listed where contractors look.",
      cta: { label: "Browse the directory", href: L("/directory") },
      cta2: { label: "Find work to bid", href: joinTrade },
      still: "/images/home-v2/crew.webp",
      graph: {
        head: "Your RFP is open",
        rows: [
          {
            key: "trades", kicker: "Directory", label: "Contractors and trades", at: 2.56,
            href: storyWork.length >= 3 ? workPage : L("/directory"),
            ...(storyWork.length >= 3 ? { meta: "Real jobs by businesses in the directory", thumbs: storyWork.slice(0, 3).map(shot) } : { meta: "Trades, service areas and past work" }),
          },
          // the supply yard comes into view at 2.9
          { key: "suppliers", kicker: "Suppliers", label: "Suppliers and distributors", meta: "Materials and equipment, by trade", href: L("/suppliers"), at: 2.94 },
        ],
      },
    },
    {
      key: "work",
      step: "Work",
      line: "From first bid to",
      accent: "finished project.",
      sub: "Line the bids up side by side and pick one. The roof gets fixed, then the ceiling under it.",
      cta: { label: "Compare bids free", href: L("/bid-comparison") },
      cta2: { label: "Find a contractor", href: L("/directory") },
      still: "/images/home-v2/membrane.webp",
    },
    {
      key: "award",
      step: "Reputation",
      line: "Finished work",
      accent: "builds a name.",
      sub: "Put the finished job on your profile, with photos. Public contract awards become pages too: who won, what it was worth, who bought it.",
      cta: { label: "Get your business found", href: joinTrade },
      cta2: { label: "See who wins", href: L("/contract-winners") },
      still: "/images/home-v2/dusk.webp",
      shots: storyWork.length >= 3 ? { href: workPage, label: "Real jobs by businesses in the directory", photos: (storyWork.length >= 6 ? storyWork.slice(3, 6) : storyWork.slice(0, 3)).map(shot) } : undefined,
      stat:
        awards > 0
          ? { kicker: `Contract awards on record${demo ? " (sample)" : ""}`, value: compactDollars(awards, lang), meta: `Public awards in ${countryName}, by winner`, href: L("/contract-winners") }
          : undefined,
    },
  ];

  // "What brings you to PMRFP?": one entry per kind of member. Every benefit is something the
  // site does today; every button is a sign-up link that carries the role and the place to land
  // (the existing sign-up reads both), or that place itself when already signed in.
  // The weekly email is only promised as something you get once it is being sent; until then it is a list to join.
  const weekly = weeklyDigestEnabled();
  const weeklyLabel = weekly ? "Get the weekly email" : "Join the weekly email list";
  const enter = (role: string, next: string) => (session ? L(next) : signUp(role, next));
  // The hero search: four modes, each an existing results page with the filters it already reads.
  // The line under the field says what joining gives that kind of member today (same claims as the
  // entries below), and its button carries the role and where they were heading into sign-up.
  const post = { label: "Post a project free", href: postHref, role: "property_manager" };
  const found = { label: "Get your business found", href: joinTrade, role: "trade" };
  const searchModes: HeroSearchMode[] = [
    {
      key: "work", label: "Find work", action: L("/rfps"), placeholder: "Roof replacement, snow removal, HVAC", byTrade: true, byRegion: true,
      pitch: weekly ? "A free profile buyers can find, and a weekly email of open work." : "A free profile buyers can find, with photos of your finished work.",
      join: session ? { label: "Open the board", href: L("/rfps"), role: "trade" } : found,
      other: post,
    },
    {
      key: "businesses", label: "Find businesses", action: L("/directory"), placeholder: "Company name or service", byTrade: true, byRegion: true,
      pitch: "Post the job once, free, and line the bids up side by side.",
      join: post,
      other: session ? undefined : found,
    },
    {
      key: "suppliers", label: "Find suppliers", action: L("/suppliers"), placeholder: "Materials, equipment, distributor", byTrade: true, byRegion: true,
      pitch: "Your own page in the supplier directory, by trade and by place.",
      join: { label: "Get your business found", href: session ? L("/become-a-supplier") : signUp("supplier"), role: "supplier" },
      other: post,
    },
    // Major projects are Canada only for now, so a U.S. visitor is not sent there.
    ...(country === "CA"
      ? [{
          key: "projects", label: "Find projects", action: L("/major-projects"), placeholder: "Hospital, transit, a city or a builder", byTrade: false, byRegion: false,
          pitch: "Major projects by province, and who wins public contracts.",
          join: { label: session ? "Open the GC hub" : "Join free as a builder", href: enter("general_contractor", "/gc-hub"), role: "general_contractor" },
          other: post,
        }]
      : []),
  ];
  const searchTrades = categories.map((c) => ({ slug: c.slug, label: tradeName(c.name, lang) })).sort((a, b) => a.label.localeCompare(b.label));
  const searchRegions = provincesFirst(regions).map((g) => ({ slug: g.slug, label: regionName(g.name, lang) }));
  // The scene's cards name the trade with the most open tenders right now, so the three are one story:
  // a tender in that trade, the businesses that do it, the suppliers behind them. Categories, not single records.
  const lead = trades.find((t) => t.slug) ?? null;
  const openCount = open.length > 0 ? `${num(open.length)} open tenders${demo ? " (sample)" : ""}` : "Open tenders";
  const roles: RoleEntry[] = [
    {
      key: "contractors",
      photo: { src: "/images/home-v2/tech.webp", alt: "A technician working on a rooftop unit" },
      label: "Contractors and trades",
      headline: "Find your next contract.",
      pitch: `Open tenders and jobs posted by property managers across ${countryName}, sorted by trade and place.`,
      benefits: ["A company profile in the directory, with photos of your work", weekly ? "A free weekly email of open bids in your trade" : "Tenders you save, kept in one place", "Every open tender on one board, filtered to your trade"],
      links: [{ label: openCount, href: "#board" }, { label: "Who wins contracts", href: L("/contract-winners") }, { label: weekly ? "Weekly email" : "Weekly email list", href: L("/weekly-email") }],
      cta: { label: session ? "Open the board" : "Join free as a contractor", href: enter("trade", "/rfps") },
      browse: { label: "Browse tenders first", href: "#board" },
      lands: "After sign-up you land on the open tenders.",
    },
    {
      key: "suppliers",
      photo: { src: "/images/home-v2/yard.webp", alt: "A building supply yard with a loaded truck" },
      label: "Suppliers",
      headline: "Get discovered by contractors and property professionals.",
      pitch: "A listing in the supplier directory, in front of the people buying materials and the people specifying them.",
      benefits: ["Your own page, listed under the trades that buy from you", "Your contact details on it, so buyers reach you directly", "Sponsored placements when you want more reach"],
      links: [{ label: "Supplier directory", href: L("/suppliers") }, { label: "How listing works", href: L("/become-a-supplier") }, { label: "Advertise", href: L("/advertise") }],
      cta: { label: session ? "List your business" : "Join free as a supplier", href: session ? L("/become-a-supplier") : signUp("supplier") },
      browse: { label: "See the directory", href: L("/suppliers") },
      lands: "After sign-up you set up your supplier listing.",
    },
    {
      key: "pm",
      photo: { src: "/images/home/pm-lobby.webp", alt: "The lobby of a managed building" },
      label: "Property managers",
      headline: "Find contractors and publish procurement opportunities.",
      pitch: "Post the job once. It goes in front of the trades who do that work in your area.",
      benefits: ["Post RFPs at no cost, from a template if you like", "Shortlist the trades you would call again", "Line bids up side by side before you award"],
      links: [{ label: "RFP templates", href: L("/rfp-templates") }, { label: "Compare bids", href: L("/bid-comparison") }, { label: "Find a contractor", href: L("/directory") }],
      cta: { label: "Post a project free", href: postHref },
      browse: { label: "Browse contractors first", href: L("/directory") },
      lands: "After sign-up you land on the new RFP form.",
    },
    {
      key: "condo",
      photo: { src: "/images/photos/condo-midrise.webp", alt: "A mid-rise condominium building" },
      label: "Condo boards",
      headline: "Find businesses for your next building project.",
      pitch: "Check a quote you already have, compare two, or ask for more before the board votes.",
      benefits: ["Check a contractor quote", "Compare quotes side by side", "Ask for more quotes when you only have one"],
      links: [{ label: "For condo boards", href: L("/for/condo-boards") }, { label: "Find a contractor", href: L("/directory") }],
      cta: { label: session ? "Open the condo tools" : "Join free as a board", href: enter("property_manager", "/for/condo-boards") },
      browse: { label: "See the condo tools", href: L("/for/condo-boards") },
      lands: "After sign-up you land on the condo board tools.",
    },
    {
      key: "realestate",
      photo: { src: "/images/photos/keys-in-door.webp", alt: "Keys in an open front door" },
      label: "Real estate professionals",
      headline: "Build your industry network.",
      pitch: "Find the trades and suppliers behind a listing, a client's renovation or a building you manage.",
      benefits: ["Browse businesses by trade and place", "See who wins public contracts", "Find trades for a client or a listing"],
      links: [{ label: "Directory", href: L("/directory") }, { label: "For real estate", href: L("/for/real-estate") }],
      cta: { label: session ? "Open the directory" : "Join free", href: enter("real_estate_agent", "/directory") },
      browse: { label: "Browse the directory", href: L("/directory") },
      lands: "After sign-up you land on the directory.",
    },
    {
      key: "builders",
      photo: { src: "/images/photos/site-crew-deck.webp", alt: "A construction crew on a concrete deck" },
      label: "Builders and GCs",
      headline: "Find subcontractors and suppliers for the job.",
      pitch: "Trades by specialty, suppliers by material, and the tenders you can bid as the general.",
      benefits: ["Subcontractors by trade and place", "Suppliers and distributors in one list", "Open tenders to bid as general contractor"],
      links: [{ label: "GC hub", href: L("/gc-hub") }, { label: "Directory", href: L("/directory") }, { label: "Suppliers", href: L("/suppliers") }],
      cta: { label: session ? "Open the GC hub" : "Join free as a builder", href: enter("general_contractor", "/gc-hub") },
      browse: { label: "See the GC hub", href: L("/gc-hub") },
      lands: "After sign-up you land on the GC hub.",
    },
    {
      key: "homeowners",
      photo: { src: "/images/photos/carpentry-framing.webp", alt: "A carpenter framing a house" },
      label: "Homeowners",
      headline: "Find professionals for your next project.",
      pitch: "Check a contractor's quote before you sign, and find businesses that do the work.",
      benefits: ["Check a contractor quote free", "Browse businesses by trade and place"],
      links: [{ label: "Quote check", href: L("/quote-check") }, { label: "Directory", href: L("/directory") }],
      cta: { label: session ? "Check a quote" : "Join free", href: enter("visitor", "/quote-check") },
      browse: { label: "Check a quote, no account", href: L("/quote-check") },
      lands: "After sign-up you land on the quote check.",
    },
    {
      key: "jobs",
      photo: { src: "/images/photos/floor-coating-crew.webp", alt: "A crew coating a warehouse floor" },
      label: "Job seekers",
      headline: "Find work with the companies doing the building.",
      pitch: "Jobs in property and construction, from the businesses on the platform.",
      benefits: ["Browse open jobs", "A profile employers can find"],
      links: [{ label: "Jobs", href: L("/jobs") }, { label: "Talent profiles", href: L("/talent") }],
      cta: { label: session ? "See the jobs" : "Join free", href: enter("talent", "/jobs") },
      browse: { label: "Browse jobs first", href: L("/jobs") },
      lands: "After sign-up you land on the jobs.",
    },
  ];

  // Below the board: real records only. A section with nothing real to show is left out, or says so.
  const tradeSlug = (name: string) => categories.find((c) => c.name === name)?.slug;
  const here = new Set(regions.map((r) => r.name));
  const areaOf = (v: VendorListItem) => {
    const areas = areasIn(v.regions, here, country === "US" ? "United States" : "Canada").map((r) => regionName(r, lang));
    return areas.length === 0 ? null : areas.length <= 2 ? areas.join(" and ") : `${areas[0]} and ${areas.length - 1} more areas`;
  };
  const used = new Set(gridWork.map((w) => coverOf(w.entry).id));
  const bizPhoto = (slug: string): { photo: Shot; jobs: number } | null => {
    const entries = portfolioFor(slug)?.entries ?? [];
    const landscape = entries.map(coverOf).filter((c) => c.width > c.height);
    const c = landscape.find((x) => !used.has(x.id)) ?? landscape[0];
    return c ? { photo: { src: c.thumb, alt: c.alt }, jobs: entries.length } : null;
  };
  const toCard = (v: VendorListItem): BizCard => ({
    key: v.slug,
    name: v.name,
    href: L(`/directory/${v.slug}`),
    trades: v.categories.slice(0, 3).map((c) => tradeName(c, lang)),
    place: [v.city, v.province ? regionName(v.province, lang) : null].filter(Boolean).join(", ") || null,
    area: areaOf(v),
    verified: v.verified,
    logo: v.logoUrl,
    sample,
    ...(bizPhoto(v.slug) ?? {}),
  });
  // Paid tiers come first (listVendors sorts them); inside that, businesses that show their work lead.
  const cards = vendors.map(toCard);
  const previewCards: BizCard[] = sample && country === "CA"
    ? Object.entries(PREVIEW_COMPANIES).slice(0, 3).map(([slug, name]) => {
        const e = portfolioFor(slug)?.entries[0];
        return { key: slug, name, href: workPage, trades: e ? [e.trade] : [], place: e?.city ?? null, area: null, verified: false, logo: null, ...(bizPhoto(slug) ?? {}) };
      })
    : [];
  const photoCards = [...previewCards, ...cards.filter((c) => c.photo)].slice(0, 3);
  const plainCards = cards.filter((c) => !photoCards.some((p) => p.key === c.key)).slice(0, 6);
  const supplierCards = suppliers.slice(0, 4).map(toCard);

  const supplierCounts = new Map<string, number>();
  for (const v of suppliers) for (const c of v.categories) supplierCounts.set(c, (supplierCounts.get(c) ?? 0) + 1);
  const supplierTrades: CtaLink[] = (supplierCounts.size > 0 ? [...supplierCounts].sort((a, b) => b[1] - a[1]).map(([c]) => c) : trades.map((t) => t.key))
    .filter(tradeSlug)
    .slice(0, 8)
    .map((c) => ({ label: tradeName(c, lang), href: `${L("/suppliers")}?category=${tradeSlug(c)}` }));

  const work: WorkCard[] = gridWork.map((w, i) => {
    const cover = coverOf(w.entry);
    return {
      key: `${w.orgSlug}/${w.entry.slug}`,
      href: nameOf.has(w.orgSlug) ? L(workPath(w.orgSlug, w.entry.slug)) : workPage,
      title: w.entry.title,
      company: workNames.get(w.orgSlug) ?? "",
      city: w.entry.city,
      // the first one is shown large
      photo: { src: i === 0 ? cover.src : cover.thumb, alt: cover.alt },
    };
  });

  const mp = getT("majorProjects");
  const majorPage = L("/major-projects");
  const majorCards: MajorCard[] = sample
    ? PREVIEW_PROJECTS.map((p) => ({ ...p, href: majorPage }))
    : (major?.top ?? []).map((p) => ({
        key: p.slug,
        href: L(`/major-projects/${p.slug}`),
        name: p.name,
        place: [p.city, p.province ? regionName(p.province, lang) : null].filter(Boolean).join(", ") || null,
        value: compactDollars(p.value, lang),
        status: mp.statuses[p.status],
        kind: mp.categories[p.category],
      }));
  const majorSub = major && major.count >= COUNT_MIN
    ? `${num(major.count)} projects on file across Canada${major.value > 0 ? `, worth ${compactDollars(major.value, lang)}` : ""}. Hospitals, transit, towers and plants, from proposal to construction.`
    : "Hospitals, transit, towers and plants, from proposal to construction.";
  const majorKinds: CtaLink[] = MAJOR_PROJECT_CATEGORIES.filter((c) => c !== "other").map((c) => ({ label: mp.categories[c], href: `${majorPage}?category=${c}` }));

  // Photo tiles: busiest trades first, one picture each.
  const seenPhoto = new Set<string>();
  const tradeTiles: TradeTile[] = categories
    .map((c) => ({ c, open: open.filter((r) => r.categories.includes(c.name)).length }))
    .sort((a, b) => b.open - a.open || a.c.name.localeCompare(b.c.name))
    .filter(({ c }) => {
      const src = tradePhoto(c.slug).src;
      return seenPhoto.has(src) ? false : Boolean(seenPhoto.add(src));
    })
    .slice(0, 8)
    .map(({ c, open: n }) => ({ slug: c.slug, label: tradeName(c.name, lang), href: `${L("/rfps")}?category=${c.slug}`, photo: tradePhoto(c.slug).src, note: n > 0 ? `${num(n)} open${demo ? " (sample)" : ""}` : "See tenders" }));

  // The four ways in along the bottom of the hero. A number only once it is worth showing.
  const count = (n: number, words: string, plain: string) => (n >= COUNT_MIN || (sample && n > 0) ? `${num(n)} ${words}${sample ? " (sample)" : ""}` : plain);
  const ways = [
    { key: "tenders", label: "Open tenders", note: count(open.length, "open now", "By trade and place"), href: "#board" },
    { key: "businesses", label: "Businesses", note: count(vendors.length, "listed", "By trade and place"), href: "#hv2-biz-h" },
    { key: "suppliers", label: "Suppliers", note: count(suppliers.length, "listed", "Materials and equipment"), href: "#hv2-sup-h" },
    ...(country === "CA" ? [{ key: "projects", label: "Major projects", note: count(major?.count ?? 0, "on file", "By province and value"), href: "#hv2-major-h" }] : []),
  ];
  const audiences = roles.map((r) => r.label);

  // Trade Pro: the price this country's checkout charges, for whoever is looking.
  const viewer = proViewer(session);
  const offer = proOffer(country);
  const cash = (n: number) => amountLabel(n, lang);
  const buy = (interval: "monthly" | "annual") => L(viewer === "guest" ? signUpHrefForPlan("pro", interval) : checkoutPath("pro", interval));
  const proOptions: PriceOption[] = [
    ...(offer.monthly !== null
      ? [{ key: "monthly" as const, tab: "Monthly", price: cash(offer.monthly), per: `${offer.currency}/month`, note: `Or ${cash(offer.annual)}/year${offer.save ? `. Save ${cash(offer.save)}` : ""}.`, href: buy("monthly") }]
      : []),
    { key: "annual" as const, tab: "Yearly", price: cash(offer.annual), per: `${offer.currency}/year`, note: offer.save ? `Save ${cash(offer.save)} against paying monthly.` : null, href: buy("annual") },
  ];
  // The email shows real open tenders (sample ones on localhost), as text: the way in is the board, not one listing.
  const preview = canUpgrade(viewer) ? emailPreview(open, country) : null;
  const previewTrade = preview ? tradeName(preview.trade, lang) : "";
  const mail: MailPreview | null = preview && {
    subject: digestSubject({ items: preview.items, tradeLabel: previewTrade }),
    trade: previewTrade === "HVAC" ? previewTrade : previewTrade.toLowerCase(),
    board: preview.trade && tradeSlug(preview.trade) ? `${L("/rfps")}?category=${tradeSlug(preview.trade)}` : L("/rfps"),
    sample,
    items: preview.items.map((r) => ({
      key: r.slug,
      title: r.title,
      meta: [previewTrade, placeOf(r, lang), r.deadline ? `Closes ${formatDate(`${r.deadline.slice(0, 10)}T12:00:00Z`, lang, { month: "short", day: "numeric", year: "numeric" })}` : "No fixed closing date"].filter(Boolean).join(" · "),
    })),
  };

  // The advertising spot: the live sponsor unit for this country, and what a province slot costs.
  const sponsor = pickSponsorUnit({ placement: "home", market: country, seed: rotationSeed("home") }, sponsors, lang);
  const adPrice = sponsorPrice("province", country);

  return (
    <ServerMarketProvider value={{ market: country, usdPerCad: fx.usdPerCad }}>
      <PlatformShell lang={lang} bare footer={<GlobalFooter t={getT("homeV3").footer} lang={lang} />}>
        <div className="hv2">
          <HomeTracker />
          {demo && (
            <p className="hv2-sample" role="note">
              Local preview on sample data. These tenders, awards and companies are not real.
            </p>
          )}

          <CineStory
            beats={beats}
            word="CONNECTED"
            endLine="One industry. Endless opportunities."
            audiences={audiences}
            skipHref="#board"
            scene={[
              {
                key: "rfp", kicker: "Opportunities", thumb: "/images/home-v2/thumb-rfp.webp",
                label: lead ? `${lead.label} tenders` : "Open tenders",
                meta: "Posted by property managers and public buyers", action: "Explore opportunities",
                href: lead ? `${L("/rfps")}?category=${lead.slug}` : L("/rfps"),
              },
              {
                key: "trade", kicker: "Businesses", thumb: "/images/home-v2/thumb-trade.webp",
                label: lead ? `${lead.label} contractors` : "Contractors and trades",
                meta: "Profiles, service areas and past work", action: "Explore contractors",
                href: lead ? `${L("/directory")}?category=${lead.slug}` : L("/directory"),
              },
              {
                key: "supplier", kicker: "Suppliers", thumb: "/images/home-v2/thumb-supplier.webp",
                label: "Materials and equipment", meta: "Listed by trade and by place", action: "Explore suppliers",
                href: L("/suppliers"),
              },
            ]}
            hero={
              <>
                <div className="hv2-hero-copy">
                  <p className="hv2-eyebrow">{country === "US" ? "The U.S. property and construction marketplace" : "Canada's property and construction marketplace"}</p>
                  <h1 id="hv2-h1">
                    Somewhere, <br />a building needs <span>what you do.</span>
                  </h1>
                  <p className="hv2-sub">
                    Find open work, hire contractors, source suppliers and get your business found. Searching is free, no account needed.
                  </p>
                  <HeroSearch modes={searchModes} trades={searchTrades} regions={searchRegions} regionLabel={country === "US" ? "All states" : "All provinces"} />
                </div>
                <nav className="hv2-ways" aria-label="Go straight to">
                  {ways.map((w) => (
                    <a key={w.key} href={w.href} data-ev="home_card_clicked" data-ev-place="hero-bar" data-ev-kind={w.key}>
                      <strong>{w.label}</strong>
                      <span>{w.note}</span>
                    </a>
                  ))}
                </nav>
              </>
            }
          />

          <RoleEntryPicker roles={roles} signedIn={!!session} />

          <HomeBoard
            items={items}
            total={open.length}
            countryName={countryName}
            areaLabel={country === "US" ? "State" : "Province or city"}
            regions={regionOptions}
            trades={trades}
            signedIn={!!session}
            hrefs={{ tender: L("/rfps/"), board: L("/rfps"), signUp: joinTrade, alert: L("/weekly-email") }}
            alertLabel={weeklyLabel}
          />

          <div className="hv2-market">
            <Businesses
              photo={photoCards}
              plain={plainCards}
              sub={`${count(vendors.length, `businesses listed in ${country === "US" ? "the United States" : countryName}`, `Contractors and trades in ${country === "US" ? "the United States" : countryName}`)}. Search by trade and place.`}
              main={{ label: "Browse the directory", href: L("/directory") }}
              side={{ label: "Get your business found", href: joinTrade, role: "trade" }}
            />
            <FinishedWork items={work} main={{ label: "See more work", href: workPage }} side={{ label: "Show your own work", href: joinTrade, role: "trade" }} />
            {country === "CA" && <MajorProjects items={majorCards} sub={majorSub} kinds={majorKinds} main={{ label: "See major projects", href: majorPage }} />}
            <Suppliers
              items={supplierCards}
              trades={supplierTrades}
              sub="Materials and equipment, listed under the trades that buy them."
              main={{ label: "See all suppliers", href: L("/suppliers") }}
              side={{ label: "List your supply business", href: session ? L("/become-a-supplier") : signUp("supplier"), role: "supplier" }}
            />
            <Advertise
              price={`${cash(adPrice.amount)} ${adPrice.currency}/month`}
              area={country === "US" ? "state" : "province"}
              main={{ label: "Advertise on PMRFP", href: L("/advertise"), role: "supplier" }}
              unit={sponsor}
              label={sponsor ? getT("common").sponsor[sponsor.label] : ""}
            />
            <Trades tiles={tradeTiles} sub="Open tenders in each category." main={{ label: weeklyLabel, href: L("/weekly-email") }} />
          </div>

          {canUpgrade(viewer) ? (
            <TradePro
              canada={country === "CA"}
              options={proOptions}
              cta={viewer === "trial" ? "Keep Trade Pro" : "Upgrade to Trade Pro"}
              second={viewer === "guest" ? { label: "Start free", href: signUp("trade"), role: "trade" } : { label: "Open your dashboard", href: L("/dashboard") }}
              mail={mail}
              rows={compareRows()}
              prices={{ free: cash(0), pro: offer.monthly !== null ? `${cash(offer.monthly)} ${offer.currency}/month` : `${cash(offer.annual)} ${offer.currency}/year` }}
              freeProjects={FREE_PROJECT_LIMIT}
              postHref={postHref}
              termsHref={L("/terms")}
            />
          ) : viewer === "pro" ? (
            <ProMember feed={L("/dashboard/rfps")} billing={L("/dashboard/billing")} />
          ) : viewer === "buyer" ? (
            <BuyerNote postHref={postHref} termsHref={L("/terms")} />
          ) : null}

          <section className="hv2-final" aria-labelledby="hv2-final-h">
            <h2 id="hv2-final-h"><span>Your next project. </span><span>Your next client. </span><span>Your next opportunity.</span></h2>
            <div className="hv2-hero-ctas">
              {session ? (
                <a href={L("/rfps")} className="pf-btn mint hv2-cta" data-ev="home_cta_clicked" data-ev-place="final">Open the full board</a>
              ) : (
                <a href={L(SIGN_UP)} className="pf-btn mint hv2-cta" data-ev="home_cta_clicked" data-ev-place="final">Create your free account</a>
              )}
              {canUpgrade(viewer) && <a href={L("/pricing")} className="hv2-cta2" data-ev="home_cta_clicked" data-ev-place="final-plans">Explore Trade Pro</a>}
            </div>
          </section>
        </div>
      </PlatformShell>
    </ServerMarketProvider>
  );
}
