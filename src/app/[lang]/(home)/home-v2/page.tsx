import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ServerMarketProvider } from "@/components/geo/server-market";
import { PlatformShell } from "@/components/platform/platform-shell";
import { CineStory, type CineBeat, type CineCard, type CineHotspot } from "@/components/home-v2/cine-story";
import { HomeBoard, type BoardItem, type BoardTrade } from "@/components/home-v2/home-board";
import "@/components/home-v2/home-v2.css";
import { isDemoMode } from "@/lib/access/access";
import { compactDollars, daysUntil } from "@/lib/data/fomo";
import { listVendors } from "@/lib/data/directory";
import { listRfps } from "@/lib/data/rfps";
import type { VendorListItem } from "@/lib/data/types";
import { coverOf, listWork, spreadAcrossCompanies, workPath } from "@/lib/portfolio-imports/store";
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
import { setLangFrom } from "@/i18n/server";
import { localizePath, type Locale } from "@/i18n/config";
import { formatDate, formatNumber } from "@/i18n/format";
import { regionName, tradeName } from "@/i18n/terms";

/**
 * PROTOTYPE (Dec 20, 2026): the home as a short scroll story that ends in the
 * live board, usable in place. Not linked from anywhere, out of the index, and
 * a 404 in production unless PMRFP_HOME_V2=on, so the live home (app/[lang]/(home)/page.tsx)
 * is untouched. English copy only for now.
 *
 * Every record on the page comes from the same reads as the live home and the
 * board (openTenders, listWinners, awardsOnRecord, permit stats). In local demo
 * mode those reads return the built-in sample rows, so the page says so at the top.
 */
export const dynamic = "force-dynamic";

const BOARD_CAP = 300;
const TRADE_CHIPS = 7;

function enabled(): boolean {
  return process.env.NODE_ENV !== "production" || process.env.PMRFP_HOME_V2 === "on";
}

export async function generateMetadata(): Promise<Metadata> {
  return { title: "Home v2 (prototype)", robots: { index: false, follow: false } };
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
  if (!enabled()) notFound();
  const lang = await setLangFrom(params);
  const L = (p: string) => localizePath(p, lang);
  const ctx = await platformContext();
  const { country, regions, categories, session } = ctx;
  const countryName = country === "US" ? "the U.S." : "Canada";

  const sample = isDemoMode();
  const [rawOpen, awardsValue, permits, fx, vendors, suppliers] = await Promise.all([
    sample ? sampleOpen(country) : openTenders(country),
    listAllRfpsCached().then((rows) => awardsOnRecord(rows, country).value).catch(() => 0),
    loadPermitCityStats().then((cities) => cities.filter((c) => c.country === country).reduce((a, c) => a + c.count, 0)).catch(() => 0),
    getUsdPerCad(),
    listVendors({ country }).catch(() => [] as VendorListItem[]),
    listVendors({ orgType: "supplier", country }).catch(() => [] as VendorListItem[]),
  ]);
  const open = frenchLast(rawOpen, lang);
  const stats = visitorStats({ open, awardsValue, permits });
  const demo = sample || open.some((r) => r.isDemo);
  const num = (n: number) => formatNumber(n, lang);
  // Sample rows stand for jobs property managers posted (that is what the demo set is).
  const postedByPm = (r: RfpListItem) => isPmListing(r) || (sample && r.isDemo);

  // The board: every open tender in this country (soonest closing first), slimmed to what a card shows.
  const regionSlug = (r: RfpListItem): string | null =>
    regions.find((g) => g.name === r.regionName)?.slug ??
    regions.find((g) => g.province && (g.province === r.province || g.name === r.province))?.slug ??
    null;
  const items: BoardItem[] = open.slice(0, BOARD_CAP).map((r) => {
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
  const regionOptions = regions
    .filter((g) => items.some((it) => it.region === g.slug))
    .map((g) => ({ slug: g.slug, label: regionName(g.name, lang) }));


  // Where "Post a project" goes: straight to the RFP form when signed in, else sign-up that returns there.
  const postPath = "/pm-dashboard/rfps/new";
  const signUp = (role: string, next?: string) => `${L(SIGN_UP)}?role=${role}${next ? `&next=${encodeURIComponent(next)}` : ""}`;
  const postHref = session ? L(postPath) : signUp("property_manager", postPath);
  const joinTrade = session ? L("/rfps") : signUp("trade", "/rfps");

  // Building systems lit up on the picture. Each one is a real trade; the count is its open tenders now.
  const SYSTEMS = [
    { key: "roof", label: "Roofing", match: "roof", x: 880, y: 205 },
    { key: "hvac", label: "HVAC", match: "hvac", x: 1150, y: 158 },
    { key: "glazing", label: "Windows and glazing", match: "window", x: 1012, y: 320 },
    { key: "masonry", label: "Masonry", match: "mason", x: 1232, y: 560 },
    { key: "electrical", label: "Electrical", match: "electric", x: 905, y: 772 },
    { key: "landscape", label: "Landscaping", match: "landscap", x: 1262, y: 826 },
  ];
  const hotspots: CineHotspot[] = SYSTEMS.map((s) => {
    const cat = categories.find((c) => c.name.toLowerCase().includes(s.match));
    const count = cat ? open.filter((r) => r.categories.includes(cat.name)).length : 0;
    return {
      key: s.key,
      label: cat ? tradeName(cat.name, lang) : s.label,
      x: s.x,
      y: s.y,
      count,
      href: cat ? `${L("/rfps")}?category=${cat.slug}` : null,
    };
  });

  // The story stays general on purpose (owner's call, Dec 20): categories and kinds of
  // members that lead to general pages, never one tender, one business or one award.
  const openNote = (n: number) => (n > 0 ? `${num(n)} open now${demo ? " (sample)" : ""}` : "See what is open");
  const systemCards: CineCard[] = hotspots
    .filter((h) => h.href)
    .sort((a, b) => b.count - a.count)
    .slice(0, 3)
    .map((h) => ({ key: h.key, kicker: "RFPs and tenders", label: h.label, meta: openNote(h.count), href: h.href as string }));
  const awards = stats.find((s) => s.key === "awards")?.n ?? 0;

  const beats: CineBeat[] = [
    {
      key: "need",
      step: "Need",
      line: "Behind every property is an opportunity.",
      sub: "A stain on a ceiling. A boiler near the end of its life. Every building has a list, and every item on it is work for someone.",
      cta: { label: "Find opportunities", href: "#board" },
      cta2: { label: "Post a project", href: postHref },
      still: "/images/home-v2/interior.webp",
    },
    {
      key: "rfp",
      step: "RFP",
      line: "Turn requirements into opportunities.",
      sub: "Roof, boiler, glazing, brick, lighting, grounds. Post the scope and the closing date. It goes in front of the trades who do that work.",
      cta: { label: "Post an RFP free", href: postHref },
      cta2: { label: "Use an RFP template", href: L("/rfp-templates") },
      still: "/images/home-v2/property.webp",
      cards: systemCards,
      cardDelay: 0.36,
    },
    {
      key: "bids",
      step: "Bids",
      line: "Connect with the people who make it happen.",
      sub: "Contractors find work in their trade and area. Suppliers get found by both sides.",
      cta: { label: "Browse the directory", href: L("/directory") },
      cta2: { label: "Find work to bid", href: joinTrade },
      still: "/images/home-v2/crew.webp",
      graph: {
        head: "Your project",
        rows: [
          { key: "trades", kicker: "Directory", label: "Contractors and trades", href: L("/directory") },
          { key: "suppliers", kicker: "Suppliers", label: "Suppliers and distributors", href: L("/suppliers") },
          { key: "gcs", kicker: "Builders", label: "Builders and general contractors", href: L("/for/general-contractors") },
        ],
      },
    },
    {
      key: "work",
      step: "Work",
      line: "From first bid to finished project.",
      sub: "Homes, storefronts, offices, warehouses. Line the bids up side by side, pick one, and the work starts.",
      cta: { label: "Compare bids free", href: L("/bid-comparison") },
      cta2: { label: "Find a contractor", href: L("/directory") },
      still: "/images/home-v2/tech.webp",
    },
    {
      key: "award",
      step: "Reputation",
      line: "Finished work builds a name.",
      sub: "Public contract awards become pages: who won, what it was worth, who bought it.",
      cta: { label: "See who wins contracts", href: L("/contract-winners") },
      cta2: { label: "List your business", href: L("/become-a-supplier") },
      still: "/images/home-v2/dusk.webp",
      stat:
        awards > 0
          ? { kicker: `Contract awards on record${demo ? " (sample)" : ""}`, value: compactDollars(awards, lang), meta: `Public awards in ${countryName}, by winner`, href: L("/contract-winners") }
          : undefined,
    },
  ];

  // "What brings you to PMRFP?": one entry per kind of member. Every benefit is something the
  // site does today; every button is a sign-up link that carries the role and the place to land
  // (the existing sign-up reads both), or that place itself when already signed in.
  const enter = (role: string, next: string) => (session ? L(next) : signUp(role, next));
  // The hero search: four modes, each an existing results page with the filters it already reads.
  // The line under the field says what joining gives that kind of member today (same claims as the
  // entries below), and its button carries the role and where they were heading into sign-up.
  const searchModes: HeroSearchMode[] = [
    {
      key: "work", label: "Find work", action: L("/rfps"), placeholder: "Roof replacement, snow removal, HVAC...", byTrade: true, byRegion: true,
      pitch: "Contractors: a free business profile buyers can find in the directory, and a weekly email of new work.",
      join: { label: session ? "Open the board" : "Create your free profile", href: enter("trade", "/rfps") },
    },
    {
      key: "businesses", label: "Find businesses", action: L("/directory"), placeholder: "Company name or service", byTrade: true, byRegion: true,
      pitch: "Property managers and condo boards: post an RFP free and line the bids up side by side.",
      join: { label: "Post an RFP free", href: postHref },
    },
    {
      key: "suppliers", label: "Find suppliers", action: L("/suppliers"), placeholder: "Materials, equipment, distributor", byTrade: true, byRegion: true,
      pitch: "Suppliers: your own page in the supplier directory, shown by trade and by province or state.",
      join: { label: "List your business", href: session ? L("/become-a-supplier") : signUp("supplier") },
    },
    {
      key: "projects", label: "Find projects", action: L("/major-projects"), placeholder: "Hospital, transit, a city or a builder", byTrade: false, byRegion: false,
      pitch: "Builders: browse major projects by province and see who wins public contracts.",
      join: { label: session ? "Open the GC hub" : "Join free as a builder", href: enter("general_contractor", "/gc-hub") },
    },
  ];
  const searchTrades = categories.map((c) => ({ slug: c.slug, label: tradeName(c.name, lang) })).sort((a, b) => a.label.localeCompare(b.label));
  const searchRegions = regions.map((g) => ({ slug: g.slug, label: regionName(g.name, lang) }));
  // The scene's cards name the trade with the most open tenders right now, so the three are one story:
  // a tender in that trade, the businesses that do it, the suppliers behind them. Categories, not single records.
  const lead = trades.find((t) => t.slug) ?? null;
  const openCount = open.length > 0 ? `${num(open.length)} open tenders${demo ? " (sample)" : ""}` : "Open tenders";
  const roles: RoleEntry[] = [
    {
      key: "contractors",
      label: "Contractors and trades",
      headline: "Find your next contract.",
      pitch: `Open tenders and jobs posted by property managers across ${countryName}, sorted by trade and place.`,
      benefits: ["Every open tender on one board, filtered to your trade", "A free weekly email of new work", "A business profile buyers can find in the directory"],
      links: [{ label: openCount, href: "#board" }, { label: "Who wins contracts", href: L("/contract-winners") }, { label: "Weekly email", href: L("/weekly-email") }],
      cta: { label: session ? "Open the board" : "Join free as a contractor", href: enter("trade", "/rfps") },
      browse: { label: "Browse tenders first", href: "#board" },
      lands: "After sign-up you land on the open tenders.",
    },
    {
      key: "suppliers",
      label: "Suppliers",
      headline: "Get discovered by contractors and property professionals.",
      pitch: "A listing in the supplier directory, in front of the people buying materials and the people specifying them.",
      benefits: ["Your own page in the supplier directory", "Shown by trade and by province or state", "Sponsored placements when you want more reach"],
      links: [{ label: "Supplier directory", href: L("/suppliers") }, { label: "How listing works", href: L("/become-a-supplier") }, { label: "Advertise", href: L("/advertise") }],
      cta: { label: session ? "List your business" : "Join free as a supplier", href: session ? L("/become-a-supplier") : signUp("supplier") },
      browse: { label: "See the directory", href: L("/suppliers") },
      lands: "After sign-up you set up your supplier listing.",
    },
    {
      key: "pm",
      label: "Property managers",
      headline: "Find contractors and publish procurement opportunities.",
      pitch: "Post the job once. It goes in front of the trades who do that work in your area.",
      benefits: ["Post an RFP free", "Start from an RFP template", "Line bids up side by side before you award"],
      links: [{ label: "RFP templates", href: L("/rfp-templates") }, { label: "Compare bids", href: L("/bid-comparison") }, { label: "Find a contractor", href: L("/directory") }],
      cta: { label: "Post an RFP free", href: postHref },
      browse: { label: "Browse contractors first", href: L("/directory") },
      lands: "After sign-up you land on the new RFP form.",
    },
    {
      key: "condo",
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

  // Below the board: real records only. A section with nothing real to show is left out.
  const placeLine = (v: VendorListItem) => [v.categories[0] ? tradeName(v.categories[0], lang) : null, [v.city, v.province].filter(Boolean).join(", ")].filter(Boolean).join(" - ");
  const shownVendors = vendors.slice(0, 6);
  const shownSuppliers = suppliers.slice(0, 4);
  const nameOf = new Map([...vendors, ...suppliers].map((v) => [v.slug, v.name]));
  const work = spreadAcrossCompanies(listWork(nameOf.keys()), 6);
  const tradeTiles = categories
    .map((c) => ({ slug: c.slug, label: tradeName(c.name, lang), open: open.filter((r) => r.categories.includes(c.name)).length }))
    .sort((a, b) => b.open - a.open || a.label.localeCompare(b.label))
    .slice(0, 12);
  const vendorCard = (v: VendorListItem) => (
    <li key={v.slug}>
      <a href={L(`/directory/${v.slug}`)} className="hv2-biz">
        <strong>{v.name}</strong>
        <span>{placeLine(v)}</span>
        {(v.verified || sample) && (
          <span className="hv2-biz-tags">
            {v.verified && <em>Verified</em>}
            {sample && <span className="hv2-sample-tag">Sample</span>}
          </span>
        )}
      </a>
    </li>
  );
  const audiences = roles.map((r) => r.label);

  return (
    <ServerMarketProvider value={{ market: country, usdPerCad: fx.usdPerCad }}>
      <PlatformShell lang={lang} bare>
        <div className="hv2">
          {demo && (
            <p className="hv2-sample" role="note">
              Local preview on sample data. These tenders, awards and companies are not real.
            </p>
          )}

          <CineStory
            beats={beats}
            hotspots={hotspots}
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
                  <p className="hv2-eyebrow">The property and construction marketplace</p>
                  <h1 id="hv2-h1">
                    An entire <br />industry. <span>Connected.</span>
                  </h1>
                  <p className="hv2-sub">
                    Where property managers, contractors and suppliers find each other. Search open tenders, businesses, suppliers and major projects across {countryName}, free.
                  </p>
                  <HeroSearch modes={searchModes} trades={searchTrades} regions={searchRegions} regionLabel={country === "US" ? "All states" : "All provinces"} />
                </div>
                <nav className="hv2-jump" aria-label="Skip the story">
                  <span>Jump to</span>
                  <a href="#board">Open tenders</a>
                  {shownVendors.length > 0 && <a href="#hv2-biz-h">Businesses</a>}
                  {work.length > 0 && <a href="#hv2-work-h">Finished work</a>}
                  {shownSuppliers.length > 0 && <a href="#hv2-sup-h">Suppliers</a>}
                </nav>
              </>
            }
          />

          <RoleEntryPicker roles={roles} signedIn={!!session} />

          <HomeBoard
            items={items}
            total={open.length}
            countryName={countryName}
            regions={regionOptions}
            trades={trades}
            signedIn={!!session}
            hrefs={{ tender: L("/rfps/"), board: L("/rfps"), signUp: joinTrade, alert: L("/weekly-email") }}
          />

          <div className="hv2-market">
            {shownVendors.length > 0 && (
              <section className="hv2-shelf" aria-labelledby="hv2-biz-h">
                <div className="hv2-shelf-head">
                  <div>
                    <h2 id="hv2-biz-h">Businesses you can hire</h2>
                    <p>{num(vendors.length)} listed in {countryName}{sample ? " (sample)" : ""}. Search by trade and place.</p>
                  </div>
                  <div className="hv2-shelf-ctas">
                    <a href={L("/directory")} className="pf-btn hv2-cta-dark">Browse the directory</a>
                    <a href={joinTrade} className="hv2-shelf-link">List your business free</a>
                  </div>
                </div>
                <ul className="hv2-biz-grid">{shownVendors.map(vendorCard)}</ul>
              </section>
            )}

            {work.length > 0 && (
              <section className="hv2-shelf" aria-labelledby="hv2-work-h">
                <div className="hv2-shelf-head">
                  <div>
                    <h2 id="hv2-work-h">Finished work</h2>
                    <p>Real jobs from businesses in the directory.</p>
                  </div>
                  <div className="hv2-shelf-ctas">
                    <a href={`${L("/directory")}?photos=1`} className="pf-btn hv2-cta-dark">See more work</a>
                    <a href={joinTrade} className="hv2-shelf-link">Show your own work</a>
                  </div>
                </div>
                <ul className="hv2-work-grid">
                  {work.map((w) => {
                    const cover = coverOf(w.entry);
                    return (
                      <li key={`${w.orgSlug}/${w.entry.slug}`}>
                        <a href={L(workPath(w.orgSlug, w.entry.slug))}>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={cover.thumb} alt={cover.alt} width={cover.width} height={cover.height} loading="lazy" decoding="async" />
                          <strong>{w.entry.title}</strong>
                          <span>{nameOf.get(w.orgSlug)}</span>
                        </a>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}

            {shownSuppliers.length > 0 && (
              <section className="hv2-shelf" aria-labelledby="hv2-sup-h">
                <div className="hv2-shelf-head">
                  <div>
                    <h2 id="hv2-sup-h">Suppliers and distributors</h2>
                    <p>Materials and equipment, by trade and by province or state.</p>
                  </div>
                  <div className="hv2-shelf-ctas">
                    <a href={L("/suppliers")} className="pf-btn hv2-cta-dark">See all suppliers</a>
                    <a href={L("/advertise")} className="hv2-shelf-link">Sponsor your trade</a>
                  </div>
                </div>
                <ul className="hv2-biz-grid">{shownSuppliers.map(vendorCard)}</ul>
              </section>
            )}

            {tradeTiles.length > 0 && (
              <section className="hv2-shelf" aria-labelledby="hv2-trades-h">
                <div className="hv2-shelf-head">
                  <div>
                    <h2 id="hv2-trades-h">Browse by trade</h2>
                    <p>Open tenders in each category{demo ? " (sample counts)" : ""}.</p>
                  </div>
                  <div className="hv2-shelf-ctas">
                    <a href={L("/weekly-email")} className="pf-btn hv2-cta-dark">Get the weekly email</a>
                  </div>
                </div>
                <ul className="hv2-trade-grid">
                  {tradeTiles.map((t) => (
                    <li key={t.slug}>
                      <a href={`${L("/rfps")}?category=${t.slug}`}>
                        <strong>{t.label}</strong>
                        <span>{t.open > 0 ? `${num(t.open)} open` : "See tenders"}</span>
                      </a>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>

          <section className="hv2-final" aria-labelledby="hv2-final-h">
            <h2 id="hv2-final-h">Your next project. Your next client. Your next opportunity.</h2>
            <div className="hv2-hero-ctas">
              {session ? (
                <a href={L("/rfps")} className="pf-btn mint hv2-cta">Open the full board</a>
              ) : (
                <a href={L(SIGN_UP)} className="pf-btn mint hv2-cta">Join free</a>
              )}
              <a href={L("/pricing")} className="hv2-cta2">See the plans</a>
            </div>
          </section>
        </div>
      </PlatformShell>
    </ServerMarketProvider>
  );
}
