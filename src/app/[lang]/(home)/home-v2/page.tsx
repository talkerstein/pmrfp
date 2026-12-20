import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import { ServerMarketProvider } from "@/components/geo/server-market";
import { PlatformShell } from "@/components/platform/platform-shell";
import { CineStory, type CineScene } from "@/components/home-v2/cine-story";
import { CineVideo } from "@/components/home-v2/cine-video";
import { HomeBoard, type BoardItem, type BoardTrade } from "@/components/home-v2/home-board";
import "@/components/home-v2/home-v2.css";
import { isDemoMode } from "@/lib/access/access";
import { compactDollars, daysUntil } from "@/lib/data/fomo";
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
  const [rawOpen, awardsValue, permits, winners, fx] = await Promise.all([
    sample ? sampleOpen(country) : openTenders(country),
    listAllRfpsCached().then((rows) => awardsOnRecord(rows, country).value).catch(() => 0),
    loadPermitCityStats().then((cities) => cities.filter((c) => c.country === country).reduce((a, c) => a + c.count, 0)).catch(() => 0),
    topWinners(country),
    getUsdPerCad(),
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


  const tenderCard = (r: RfpListItem) => {
    const { day, month } = closesParts(r.deadline, lang);
    const days = daysUntil(r.deadline);
    return (
      <a key={r.slug} href={L(`/rfps/${r.slug}`)} className="hv2-mini">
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

  // Where "Post a project" goes: straight to the RFP form when signed in, else sign-up that returns there.
  const postPath = "/pm-dashboard/rfps/new";
  const postHref = session ? L(postPath) : `${L(SIGN_UP)}?role=property_manager&next=${encodeURIComponent(postPath)}`;

  // Role doors. Every one lands on a page that exists today.
  const roles = [
    { who: "Property managers", does: "Post an RFP", href: postHref },
    { who: "Condo boards", does: "Check a quote", href: L("/for/condo-boards") },
    { who: "Trades and contractors", does: "Find work to bid", href: "#board" },
    { who: "Suppliers", does: "List your business", href: L("/become-a-supplier") },
    { who: "Builders and GCs", does: "Find subcontractors", href: L("/directory") },
    { who: "Job seekers", does: "Explore jobs", href: L("/jobs") },
  ];

  const scenes: CineScene[] = [
    {
      key: "need",
      line: "Every property has a need.",
      sub: "A roof at the end of its life. A boiler that will not see another winter. A lobby due for a refresh.",
      media: { kind: "video", src: "/video/home-v2/need.mp4", poster: "/images/home-v2/need.webp", alt: "Hands holding a tablet on a rooftop, looking across at a brick mid-rise building at golden hour" },
      overlay: (
        <ul className="cine-tags" aria-hidden>
          <li>Roofing</li>
          <li>HVAC</li>
          <li>Electrical</li>
          <li>Landscaping</li>
        </ul>
      ),
    },
    {
      key: "opportunity",
      line: "Every need is an opportunity.",
      sub: "Scope, building, closing date. Posted free, in front of the trades who do that work.",
      media: { kind: "photo", src: "/images/home-v2/lobby.webp", alt: "The building lobby: brick wall, stone desk and tall windows in evening light" },
      overlay: pmJob ? (
        <div className="cine-card">
          <span className="hv2-kicker">Posted on PMRFP</span>
          {tenderCard(pmJob)}
        </div>
      ) : (
        <a href={postHref} className="cine-card cine-card-note">
          <strong>Post a project free.</strong>
          <span>It takes a few minutes.</span>
        </a>
      ),
    },
    {
      key: "connect",
      line: "The right people. The right projects.",
      sub: "Roofers see roofing. Electricians see electrical. Matched by trade and by area.",
      media: { kind: "photo", src: "/images/home-v2/crew.webp", alt: "A crew of five trades in hard hats walking across the building roof, city skyline behind" },
      overlay: trades.length > 0 ? (
        <div className="cine-fan">
          {trades.slice(0, 4).map((t) => (
            <a key={t.key} href={t.slug ? `${L("/rfps")}?category=${t.slug}` : L("/rfps")} className="cine-fan-card">
              <b>{t.label}</b>
              <span>{num(t.count)} open now</span>
            </a>
          ))}
        </div>
      ) : undefined,
    },
    {
      key: "execute",
      line: "From opportunity to execution.",
      sub: "Bids come in. You compare, you choose, the work gets done.",
      media: { kind: "video", src: "/video/home-v2/tech.mp4", poster: "/images/home-v2/tech.webp", alt: "HVAC technician servicing an open rooftop unit at golden hour" },
    },
    {
      key: "reputation",
      line: "Build your reputation.",
      sub: "Every award becomes a page: who won, what it was worth, who bought it.",
      media: { kind: "photo", src: "/images/home-v2/dusk.webp", alt: "The same building at dusk, every window lit" },
      overlay: winner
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

  return (
    <ServerMarketProvider value={{ market: country, usdPerCad: fx.usdPerCad }}>
      <PlatformShell lang={lang} bare>
        <div className="hv2">
          {demo && (
            <p className="hv2-sample" role="note">
              Local preview on sample data. These tenders, awards and companies are not real.
            </p>
          )}

          <section className="hv2-hero" aria-labelledby="hv2-h1">
            <Image src="/images/home-v2/property.webp" alt="A brick and charcoal mid-rise building on a city street at golden hour" fill priority sizes="100vw" className="hv2-hero-bg" />
            <div className="hv2-hero-video" aria-hidden><CineVideo src="/video/home-v2/property.mp4" /></div>
            <div className="hv2-hero-shade" aria-hidden />
            <div className="hv2-hero-copy">
              <h1 id="hv2-h1">
                An entire industry. <span>Connected.</span>
              </h1>
              <p className="hv2-sub">
                Open tenders, jobs posted by property managers and the companies that win them, across property and construction in {countryName}. Free to join.
              </p>
              <div className="hv2-hero-ctas">
                <a href="#board" className="pf-btn mint hv2-cta">Find opportunities</a>
                <a href={postHref} className="hv2-cta2">Post a project</a>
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
          </section>

          <section className="hv2-roles" aria-labelledby="hv2-roles-h">
            <h2 id="hv2-roles-h">What brings you to PMRFP?</h2>
            <ul>
              {roles.map((r) => (
                <li key={r.who}>
                  <a href={r.href}>
                    <span>{r.who}</span>
                    <b>{r.does}</b>
                  </a>
                </li>
              ))}
            </ul>
          </section>

          <CineStory scenes={scenes} word="CONNECTED" wordPhoto="/images/home-v2/city.webp" wordLine="An entire industry, on one board." skipHref="#board" />

          <HomeBoard
            items={items}
            total={open.length}
            countryName={countryName}
            regions={regionOptions}
            trades={trades}
            signedIn={!!session}
            hrefs={{ tender: L("/rfps/"), board: L("/rfps"), signUp: L(SIGN_UP), alert: L("/weekly-email") }}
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
