import type { Metadata } from "next";
import type { CSSProperties } from "react";
import { notFound } from "next/navigation";
import { ServerMarketProvider } from "@/components/geo/server-market";
import { PlatformShell } from "@/components/platform/platform-shell";
import { CineStory, type CineBeat, type CineHotspot } from "@/components/home-v2/cine-story";
import { HomeBoard, type BoardItem, type BoardTrade } from "@/components/home-v2/home-board";
import "@/components/home-v2/home-v2.css";
import { isDemoMode } from "@/lib/access/access";
import { compactDollars, daysUntil } from "@/lib/data/fomo";
import { listVendors } from "@/lib/data/directory";
import { listRfps } from "@/lib/data/rfps";
import { awardsOnRecord, isPmListing } from "@/lib/data/site-counters";
import { listAllRfpsCached } from "@/lib/data/trade-city";
import type { RfpListItem } from "@/lib/data/types";
import { listWinners, type Winner } from "@/lib/data/winners";
import { getUsdPerCad } from "@/lib/fx";
import { loadPermitCityStats } from "@/lib/open-data/permit-pages";
import { frenchLast, openTenders, platformContext } from "@/lib/platform/feed";
import { SIGN_UP } from "@/lib/platform/nav";
import { visitorStats, type VisitorStatKey } from "@/lib/platform/visitor-stats";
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

const STAT_LABEL: Record<VisitorStatKey, string> = {
  open: "open tenders right now",
  closing: "close within 7 days",
  awards: "in contract awards on record",
  permits: "building permits naming the contractor",
};
const STAT_HREF: Record<VisitorStatKey, string> = {
  open: "#board",
  closing: "#closing-soon",
  awards: "/contract-winners",
  permits: "/building-permits",
};

async function topWinners(country: "CA" | "US"): Promise<Winner[]> {
  try {
    return (await listWinners(country)).sort((a, b) => b.totalValue - a.totalValue).slice(0, 3);
  } catch {
    return [];
  }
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

interface WinnerView { name: string; value: number; awards: number; issuer: string | null; href: string | null; sample: boolean }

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
  const [rawOpen, awardsValue, permits, winners, fx, vendors] = await Promise.all([
    sample ? sampleOpen(country) : openTenders(country),
    listAllRfpsCached().then((rows) => awardsOnRecord(rows, country).value).catch(() => 0),
    loadPermitCityStats().then((cities) => cities.filter((c) => c.country === country).reduce((a, c) => a + c.count, 0)).catch(() => 0),
    topWinners(country),
    getUsdPerCad(),
    listVendors({ country }).catch(() => []),
  ]);
  const open = frenchLast(rawOpen, lang);
  const stats = visitorStats({ open, awardsValue, permits });
  const demo = sample || open.some((r) => r.isDemo);
  const num = (n: number) => formatNumber(n, lang);
  // Sample rows stand for jobs property managers posted (that is what the demo set is).
  const postedByPm = (r: RfpListItem) => isPmListing(r) || (sample && r.isDemo);

  // Story records: a job a property manager posted and the top winner.
  const pmJob = open.find(postedByPm) ?? null;
  const top = winners[0];
  const winner: WinnerView | null = top
    ? { name: top.name, value: top.totalValue, awards: top.awards.length, issuer: top.issuers[0] ?? null, href: L(`/contract-winners/${top.slug}`), sample: false }
    : sample
      ? { name: "Northline Roofing Ltd.", value: 1_284_500, awards: 3, issuer: "City of Toronto", href: null, sample: true }
      : null;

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

  // Real tenders for the story: a property manager's job first, then other trades.
  const storyTenders: RfpListItem[] = [];
  for (const r of [pmJob, ...open]) {
    if (!r || storyTenders.some((t) => t.slug === r.slug)) continue;
    if (storyTenders.some((t) => t.categories[0] && t.categories[0] === r.categories[0])) continue;
    storyTenders.push(r);
    if (storyTenders.length === 3) break;
  }
  const featured = storyTenders[0] ?? null;
  // Real businesses from the directory, the ones in the featured tender's trade first.
  const featuredTrade = featured?.categories[0];
  const matched = featuredTrade ? vendors.filter((v) => v.categories.includes(featuredTrade)) : [];
  const storyVendors = [...matched, ...vendors.filter((v) => !matched.includes(v))].slice(0, 3);

  const tenderCard = (r: RfpListItem, k = 0) => {
    const { day, month } = closesParts(r.deadline, lang);
    const days = daysUntil(r.deadline);
    return (
      <a key={r.slug} href={L(`/rfps/${r.slug}`)} className="cine-card hv2-mini" style={{ "--k": k } as CSSProperties}>
        <span className="hv2-mini-tile"><b>{day}</b><i>{month}</i></span>
        <span className="hv2-mini-main">
          <strong>{r.title}</strong>
          <span>{[r.categories[0] ? tradeName(r.categories[0], lang) : null, placeOf(r, lang)].filter(Boolean).join(" - ")}</span>
          <span className="hv2-mini-foot">
            {days !== null && days >= 0 && <em>{days === 0 ? "Closes today" : days === 1 ? "Closes tomorrow" : `${days} days left`}</em>}
            {r.isDemo && <span className="hv2-sample-tag">Sample</span>}
          </span>
        </span>
      </a>
    );
  };

  const beats: CineBeat[] = [
    {
      key: "need",
      step: "Need",
      line: "Every property has a need.",
      sub: "Roof, boiler, glazing, brick, lighting, grounds. Every system in a building comes up for work.",
      cta: { label: "Post a project", href: postHref },
      cta2: { label: "See open tenders", href: "#board" },
      still: "/images/home-v2/property.webp",
    },
    {
      key: "rfp",
      step: "RFP",
      line: "Every need becomes an RFP.",
      sub: "Scope, building, closing date. Posted free, in front of the trades who do that work.",
      cta: { label: "Post an RFP free", href: postHref },
      cta2: { label: "Use an RFP template", href: L("/rfp-templates") },
      still: "/images/home-v2/property.webp",
      over: storyTenders.length > 0 ? <div className="cine-deck">{storyTenders.map((r, k) => tenderCard(r, k))}</div> : undefined,
    },
    {
      key: "bids",
      step: "Bids",
      line: "The right trades and suppliers answer.",
      sub: "Contractors see work in their trade and area. Suppliers get found by both sides.",
      cta: { label: "Find work to bid", href: joinTrade },
      cta2: { label: "Browse the directory", href: L("/directory") },
      still: "/images/home-v2/crew.webp",
      over:
        storyVendors.length > 0 ? (
          <div className="cine-graph">
            {featured && tenderCard(featured)}
            <ul>
              {storyVendors.map((v, k) => (
                <li key={v.slug} style={{ "--k": k } as CSSProperties}>
                  <a href={L(`/directory/${v.slug}`)}>
                    <b>{v.name}</b>
                    <span>
                      {[v.categories[0] ? tradeName(v.categories[0], lang) : null, [v.city, v.province].filter(Boolean).join(", ")].filter(Boolean).join(" - ")}
                      {sample && <em className="hv2-sample-tag">Sample</em>}
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ) : undefined,
    },
    {
      key: "work",
      step: "Work",
      line: "Compare. Award. Get it done.",
      sub: "Line the bids up side by side, pick one, and the work starts.",
      cta: { label: "Compare bids free", href: L("/bid-comparison") },
      cta2: { label: "Find a contractor", href: L("/directory") },
      still: "/images/home-v2/tech.webp",
    },
    {
      key: "award",
      step: "Reputation",
      line: "Finished work builds a name.",
      sub: "Every award becomes a page: who won, what it was worth, who bought it.",
      cta: { label: "See who wins contracts", href: L("/contract-winners") },
      cta2: { label: "List your business", href: L("/become-a-supplier") },
      still: "/images/home-v2/dusk.webp",
      over: winner
        ? (() => {
            const body = (
              <>
                <span className="hv2-kicker">Contract winner page{winner.sample ? " (sample)" : ""}</span>
                <strong className="cine-win-name">{winner.name}</strong>
                <span className="cine-win-n">{compactDollars(winner.value, lang)}</span>
                <span className="cine-win-meta">
                  {winner.awards} {winner.awards === 1 ? "award" : "awards"}
                  {winner.issuer ? ` from ${winner.issuer}` : ""}
                </span>
              </>
            );
            return winner.href ? <a href={winner.href} className="cine-win">{body}</a> : <div className="cine-win">{body}</div>;
          })()
        : undefined,
    },
  ];

  // The ecosystem: three sides, ten audiences, each door a page or sign-up path that exists today.
  const sides = [
    {
      title: "They need work done",
      note: "They post projects and RFPs, and check the quotes they get.",
      doors: [
        { who: "Property managers", does: "Post an RFP", href: postHref },
        { who: "Condo boards", does: "Check a quote", href: L("/for/condo-boards") },
        { who: "Builders and general contractors", does: "Find subcontractors", href: L("/for/general-contractors") },
        { who: "Real estate professionals", does: "Join and find trades", href: session ? L("/directory") : signUp("real_estate_agent", "/directory") },
        { who: "Homeowners", does: "Check a contractor quote", href: L("/quote-check") },
      ],
    },
    {
      title: "They do the work",
      note: "They bid on tenders, answer jobs and get hired from their profile.",
      doors: [
        { who: "Contractors", does: "Find tenders to bid", href: "#board" },
        { who: "Tradespeople", does: "Get listed and get alerts", href: joinTrade },
        { who: "Job seekers", does: "Explore jobs", href: L("/jobs") },
      ],
    },
    {
      title: "They supply it",
      note: "They get found by the people buying and the people building.",
      doors: [
        { who: "Suppliers", does: "List your business", href: L("/become-a-supplier") },
        { who: "Distributors", does: "See the supplier directory", href: L("/suppliers") },
      ],
    },
  ];
  const audiences = sides.flatMap((s) => s.doors.map((d) => d.who));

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
            audiences={audiences}
            skipHref="#board"
            hero={
              <>
                <div className="hv2-hero-copy">
                  <h1 id="hv2-h1">
                    An entire industry. <span>Connected.</span>
                  </h1>
                  <p className="hv2-sub">
                    Open tenders, jobs posted by property managers and the companies that win them, across property and construction in {countryName}. Free to join.
                  </p>
                  <div className="hv2-hero-ctas">
                    <a href="#board" className="pf-btn mint hv2-cta">Find opportunities</a>
                    <a href={L("/directory")} className="hv2-cta2">Browse the directory</a>
                    <a href={postHref} className="hv2-cta3">Post a project</a>
                  </div>
                </div>
                {stats.length > 1 && (
                  <nav className="hv2-stats" aria-label="The board in numbers">
                    {stats.map(({ key, n }) => (
                      <a key={key} href={STAT_HREF[key].startsWith("#") ? STAT_HREF[key] : L(STAT_HREF[key])}>
                        <b>{key === "awards" ? compactDollars(n, lang) : num(n)}</b>
                        <span>{STAT_LABEL[key]}</span>
                      </a>
                    ))}
                  </nav>
                )}
              </>
            }
          />

          <section className="hv2-eco" aria-labelledby="hv2-eco-h">
            <div className="hv2-eco-head">
              <h2 id="hv2-eco-h">What brings you to PMRFP?</h2>
              {!session && <a href={L(SIGN_UP)} className="pf-btn mint hv2-cta">Join free</a>}
            </div>
            <div className="hv2-eco-grid">
              {sides.map((s) => (
                <div key={s.title} className="hv2-side">
                  <h3>{s.title}</h3>
                  <p>{s.note}</p>
                  <ul>
                    {s.doors.map((d) => (
                      <li key={d.who}>
                        <a href={d.href}>
                          <span>{d.who}</span>
                          <b>{d.does}</b>
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </section>

          <HomeBoard
            items={items}
            total={open.length}
            countryName={countryName}
            regions={regionOptions}
            trades={trades}
            signedIn={!!session}
            hrefs={{ tender: L("/rfps/"), board: L("/rfps"), signUp: joinTrade, alert: L("/weekly-email") }}
          />

          <section className="hv2-final" aria-labelledby="hv2-final-h">
            <h2 id="hv2-final-h">Your next opportunity starts here.</h2>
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
