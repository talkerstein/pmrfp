import type { Metadata } from "next";
import Link from "@/i18n/link";
import Image from "next/image";
import { notFound } from "next/navigation";
import { Container, Eyebrow } from "@/components/container";
import { DirectoryCard } from "@/components/public/directory-card";
import { RfpCard } from "@/components/public/rfp-card";
import { CTASection } from "@/components/public/section";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { JsonLd, breadcrumbSchema, faqSchema, itemListSchema } from "@/lib/seo/jsonld";
import {
  getQualifyingCombo,
  listAllRfpsCached,
  listCitiesForTrade,
  listTradesForRegion,
  type TradeCityCombo,
} from "@/lib/data/trade-city";
import { listVendors } from "@/lib/data/directory";
import { withPublicRfpPhotos } from "@/lib/data/rfps";
import { getRegions } from "@/lib/data/taxonomy";
import { parseAward } from "@/lib/data/fomo";
import { torontoToday } from "@/lib/data/monthly-winners-load";
import { MIN_USABLE_AMOUNT } from "@/lib/data/price-benchmarks";
import { awardFacts, creditsOf, hasPriceBenchmark, placeOf, sourcesRead, type AwardDates } from "@/lib/data/trade-place-facts";
import { isPublishableWinner, winnerKey, winnersFromRfps } from "@/lib/data/winners";
import { publicFeedDates } from "@/lib/feeds/freshness";
import { benchmarkPath } from "@/lib/insights/paths";
import { publicTenderSource } from "@/lib/tenders/sources";
import { signUpHrefForPlan } from "@/lib/billing/plan-intent";
import { costGuidesFor } from "@/lib/seo/cost-guides.fr";
import { listCaseStudies } from "@/lib/data/case-studies";
import { heroUrlsBySlug } from "@/lib/data/projects";
import { getTemplatesForTrade } from "@/lib/seo/rfp-templates";
import { localizeRfpTemplate } from "@/lib/seo/rfp-templates.fr";
import { MARKETS } from "@/lib/markets";
import { PRICING, SITE } from "@/lib/site";
import { SponsorSlot } from "@/components/sponsors/sponsor-slot";
import { AdSlot } from "@/components/ads/ad-slot";
import { tradeRegionContext } from "@/lib/ads/context";
import { BidAlertBox } from "@/components/growth/bid-alert-box";
import { OpenDataTradeBlocks } from "@/components/public/open-data-blocks";
import { RecordFooter } from "@/components/public/record-footer";
import { getLang, getT, setLangFrom } from "@/i18n/server";
import { getDictionary } from "@/i18n/dictionaries";
import { hasLocale, localizePath, type Locale } from "@/i18n/config";
import { alternatesFor, searchRobots } from "@/i18n/metadata";
import { fmt, formatDate, formatNumber, plural } from "@/i18n/format";
import { regionName, tradeName } from "@/i18n/terms";
import { portalLabel } from "@/lib/seo/portal-label";
import { frIn, frTradeOf } from "@/lib/seo/phrases.fr";
import { esIn, esTradeOf } from "@/lib/seo/phrases.es";

// Evaluate the content gate against the live company directory and taxonomy.
export const dynamic = "force-dynamic";

/** Lets a long button label take two lines on a phone instead of widening the page. */
const WRAPS = "h-auto min-h-9 max-w-full shrink py-1.5 text-center whitespace-normal";

const hasListings = (c: TradeCityCombo) => c.open.length + c.past.length > 0;

/** English "$1,200", Spanish (U.S.) "$1,200", French "1 200 $". */
function money(n: number, lang: Locale): string {
  if (lang === "fr") return `${formatNumber(Math.round(n), lang)} $`;
  if (lang === "es") return `$${formatNumber(Math.round(n), lang)}`;
  return `$${Math.round(n).toLocaleString("en-CA")}`;
}

/** Counts: English keeps its bare digits, other languages get their separators. */
function num(n: number, lang: Locale): string {
  return lang === "en" ? String(n) : formatNumber(n, lang);
}

/** The {in} place phrase: Spanish "en Toronto", French "à Toronto" (English strings don't use it). */
const placeIn = (name: string, lang: Locale) => (lang === "es" ? esIn(name) : frIn(name));

/** Placeholders for the seo strings: each language picks the ones it needs. */
function comboVars(tradeEn: string, placeEn: string, lang: Locale) {
  return {
    site: SITE.name,
    trade: tradeName(tradeEn, lang),
    lower: tradeEn.toLowerCase(),
    of: lang === "es" ? esTradeOf(tradeEn) : frTradeOf(tradeEn),
    place: regionName(placeEn, lang),
    in: placeIn(placeEn, lang),
  };
}

/** "Award dates: January 2026 to November 2026."; "" when no award is dated. */
function awardDatesLine(dates: AwardDates | null, t: { one: string; range: string }, lang: Locale): string {
  if (!dates) return "";
  const month = (d: string) => formatDate(d, lang, { month: "long", year: "numeric" });
  const from = month(dates.from);
  const to = month(dates.to);
  return fmt(from === to ? t.one : t.range, { from, to });
}

const sentences = (...parts: (string | false)[]) => parts.filter(Boolean).join(" ");
const capitalized = (s: string) => s.replace(/^./, (c) => c.toUpperCase());

export async function generateMetadata({
  params,
}: {
  params: Promise<{ lang: string; category: string; city: string }>;
}): Promise<Metadata> {
  const { lang, category, city } = await params;
  const l = hasLocale(lang) ? lang : "en";
  const seo = getDictionary(l).seo;
  const m = seo.tradeCity.meta;
  const combo = await getQualifyingCombo(category, city);
  if (!combo) return { title: seo.notFound };
  const { category: cat, region, open, past } = combo;
  const vars = comboVars(cat.name, region.name, l);
  const path = `/trades/${cat.slug}/${region.slug}`;
  // A page that only repeats another place's list keeps its own canonical and carries noindex (lib/seo/place-pages).
  const search = { alternates: alternatesFor(l, path), ...searchRobots(l, path, combo.index.indexable) };

  if (!hasListings(combo)) {
    return {
      title: fmt(m.vendorTitle, vars),
      description: plural(combo.vendorCount, m.vendorDescription, { ...vars, n: num(combo.vendorCount, l) }),
      ...search,
    };
  }

  const { stats, valued } = awardFacts(past);
  // Searchers type "<trade> rfp <city>" / "<trade> tenders <city>" / "<trade>
  // contracts <city>" — say those words, and the live count.
  const parts = [
    open.length ? plural(open.length, m.partOpen, { ...vars, n: num(open.length, l) }) : fmt(m.partNoOpen, vars),
    past.length
      ? plural(past.length, valued ? m.partPast.priced : m.partPast.unpriced, {
          ...vars,
          n: num(past.length, l),
          valued: num(valued, l),
          median: stats ? fmt(m.median, { money: money(stats.median, l) }) : "",
        })
      : null,
  ].filter(Boolean);
  return {
    title: fmt(m.title, { ...vars, open: open.length ? plural(open.length, m.openSuffix, { n: num(open.length, l) }) : "" }),
    description: capitalized(fmt(m.description, { ...vars, parts: parts.join(m.join) })),
    ...search,
  };
}

export default async function TradeCityPage({
  params,
}: {
  params: Promise<{ category: string; city: string }>;
}) {
  await setLangFrom(params);
  const seo = getT("seo");
  const t = seo.tradeCity;
  const lang = getLang();
  const { category, city } = await params;
  const combo = await getQualifyingCombo(category, city);
  if (!combo) notFound();

  const { category: cat, region, open, past } = combo;
  const vars = comboVars(cat.name, region.name, lang);
  const n = (x: number) => num(x, lang);

  const [vendors, caseStudies, allRfps, sameTrade, sameRegion, regions, feedDates] = await Promise.all([
    listVendors({ category: cat.slug, region: region.slug }),
    listCaseStudies({ categorySlug: cat.slug, regionSlug: region.slug, limit: 3 }),
    listAllRfpsCached(),
    listCitiesForTrade(cat.slug),
    listTradesForRegion(region.slug),
    getRegions(),
    publicFeedDates(),
  ]);
  const [heroes, openCards] = await Promise.all([
    heroUrlsBySlug(caseStudies.map((cs) => cs.slug)),
    // Photos only for the cards shown, one small query.
    withPublicRfpPhotos(open.slice(0, 12)).catch(() => open.slice(0, 12)),
  ]);
  // A vendor-only page whose approvals were just revoked: don't render a hollow page.
  if (!hasListings(combo) && vendors.length === 0) notFound();

  const { stats, valued, dates, statsDates } = awardFacts(past);
  const winnerPages = new Map(winnersFromRfps(allRfps).map((w) => [winnerKey(w.name), w.slug]));
  const pastRows = past.slice(0, 15).map((r) => {
    const a = parseAward(r.summary);
    const name = a.winner && isPublishableWinner(a.winner) ? a.winner : null;
    return { r, amount: a.amount, winner: name, winnerSlug: name ? winnerPages.get(winnerKey(name)) : undefined };
  });
  // Who wins this work here, by number of contracts.
  const tally = new Map<string, { name: string; count: number }>();
  for (const r of past) {
    const w = parseAward(r.summary).winner;
    if (!w || !isPublishableWinner(w)) continue; // never name individuals
    const entry = tally.get(winnerKey(w)) ?? { name: w, count: 0 };
    entry.count++;
    tally.set(winnerKey(w), entry);
  }
  const topWinners = [...tally]
    .filter(([, w]) => w.count >= 2)
    .sort((a, b) => b[1].count - a[1].count)
    .slice(0, 5)
    .map(([k, w]) => ({ ...w, slug: winnerPages.get(k) }));
  const sources = [...new Set([...open, ...past].filter((r) => r.sourceType === "public_source").map((r) => publicTenderSource(r.slug).portal))];
  const hasPmRfps = open.some((r) => r.sourceType !== "public_source");

  // What PMRFP reads for this place, named by province or state (a city's sources are its province's).
  const place = placeOf(region);
  const areaEn = place.province ?? (place.country === "US" ? "United States" : "Canada");
  const area = {
    area: areaEn === "United States" && lang === "en" ? "the United States" : regionName(areaEn, lang),
    areaIn: placeIn(areaEn, lang),
  };
  const coverage = hasListings(combo) ? sourcesRead(place, feedDates) : [];
  const benchmarkHref =
    place.province && hasPriceBenchmark(allRfps, cat.name, place.province, regions, torontoToday())
      ? benchmarkPath(cat.slug, place.province)
      : null;
  const boardHref = `/rfps?category=${cat.slug}&region=${region.slug}`;

  const guide = costGuidesFor(lang).find((g) => g.tradeSlug === cat.slug);
  const templates = getTemplatesForTrade(cat.slug).map((tpl) => localizeRfpTemplate(tpl, lang));
  const proHref = signUpHrefForPlan("pro", "annual");
  // Companies pay the same numbers in their own country's dollars.
  const price = { annual: PRICING.proAnnual, monthly: PRICING.proMonthly, currency: MARKETS[place.country].currency };
  const otherPlaces = sameTrade.filter((c) => c.region.slug !== region.slug).slice(0, 10);
  const otherTrades = sameRegion.filter((c) => c.category.slug !== cat.slug).slice(0, 10);

  const f = t.faqs;
  const sourceList = sources.map((s) => portalLabel(s, lang)).join(", ");
  const faqs = hasListings(combo)
    ? [
        {
          q: fmt(f.whereQ, vars),
          a: `${sources.length ? fmt(f.wherePublic, { sources: sourceList }) : f.wherePm}${
            sources.length && hasPmRfps ? fmt(f.wherePlusPm, vars) : ""
          }${fmt(f.whereTail, vars)}`,
        },
        ...(stats
          ? [
              {
                q: fmt(f.payQ, vars),
                a: sentences(
                  fmt(f.payA, {
                    ...vars,
                    count: n(stats.n),
                    floor: money(MIN_USABLE_AMOUNT, lang),
                    median: money(stats.median, lang),
                    min: money(stats.min, lang),
                    max: money(stats.max, lang),
                  }),
                  awardDatesLine(statsDates, t.awardDates, lang),
                  t.multiYear,
                  f.payTable,
                ),
              },
            ]
          : []),
        {
          q: fmt(f.firstQ, vars),
          a: fmt(f.firstA, { ...vars, ...price }),
        },
        {
          q: fmt(f.hiringQ, vars),
          a: fmt(vendors.length > 0 ? f.hiringA : f.hiringNoCompany, vars),
        },
      ]
    : [
        { q: fmt(f.quotesQ, vars), a: fmt(f.quotesA, vars) },
        { q: fmt(f.vettedQ, vars), a: fmt(f.vettedA, vars) },
        { q: fmt(f.listedQ, vars), a: fmt(f.listedA, vars) },
      ];

  return (
    <>
      <JsonLd
        data={breadcrumbSchema([
          { name: seo.crumbs.home, path: localizePath("/", lang) },
          { name: seo.crumbs.trades, path: localizePath("/trades", lang) },
          { name: vars.trade, path: localizePath(`/trades/${cat.slug}`, lang) },
          { name: vars.place, path: localizePath(`/trades/${cat.slug}/${region.slug}`, lang) },
        ])}
      />
      {open.length > 0 ? (
        <JsonLd
          data={itemListSchema(
            fmt(t.openTitle, vars),
            // Exactly the cards shown below, no more.
            openCards.map((r) => ({ name: r.title, path: localizePath(`/rfps/${r.slug}`, lang) })),
          )}
        />
      ) : vendors.length > 0 ? (
        <JsonLd
          data={itemListSchema(
            fmt(t.companiesList, vars),
            vendors.map((v) => ({ name: v.name, path: localizePath(`/directory/${v.slug}`, lang) })),
          )}
        />
      ) : null}
      <JsonLd data={faqSchema(faqs)} />

      <section className="border-b border-border bg-secondary/30">
        <Container className="py-12">
          <nav className="mb-3 text-xs text-muted-foreground">
            <Link href="/trades" className="hover:text-foreground">{seo.crumbs.trades}</Link>
            {" / "}
            <Link href={`/trades/${cat.slug}`} className="hover:text-foreground">{vars.trade}</Link>
            {" / "}
            {vars.place}
          </nav>
          <Eyebrow>
            {fmt(t.eyebrow, vars)}
          </Eyebrow>
          {hasListings(combo) ? (
            <>
              <h1 className="mt-3 max-w-3xl text-3xl font-semibold tracking-tight sm:text-4xl">
                {fmt(t.title, vars)}
              </h1>
              <p className="mt-4 max-w-2xl text-muted-foreground">
                {sentences(
                  `${open.length > 0 ? plural(open.length, t.leadOpen, { ...vars, n: n(open.length) }) : fmt(t.leadNoOpen, vars)}.`,
                  past.length > 0 &&
                    plural(past.length, valued ? t.leadPast.priced : t.leadPast.unpriced, { ...vars, n: n(past.length), valued: n(valued) }),
                )}
              </p>
              <dl className="mt-6 flex flex-wrap gap-x-10 gap-y-3">
                <div>
                  <dt className="text-xs uppercase tracking-wide text-muted-foreground">{t.stats.open}</dt>
                  <dd className="text-2xl font-semibold">{n(open.length)}</dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-wide text-muted-foreground">{t.stats.past}</dt>
                  <dd className="text-2xl font-semibold">{n(past.length)}</dd>
                </div>
                {stats && (
                  <div>
                    <dt className="text-xs uppercase tracking-wide text-muted-foreground">{t.stats.median}</dt>
                    <dd className="text-2xl font-semibold">{money(stats.median, lang)}</dd>
                  </div>
                )}
                {vendors.length > 0 && (
                  <div>
                    <dt className="text-xs uppercase tracking-wide text-muted-foreground">{t.stats.companies}</dt>
                    <dd className="text-2xl font-semibold">{n(vendors.length)}</dd>
                  </div>
                )}
              </dl>
              {stats && (
                <p className="mt-3 max-w-2xl text-xs text-muted-foreground">
                  {sentences(
                    fmt(t.medianNote, { count: n(stats.n), floor: money(MIN_USABLE_AMOUNT, lang) }),
                    awardDatesLine(statsDates, t.awardDates, lang),
                    t.multiYear,
                  )}
                </p>
              )}
              <div className="mt-6 flex flex-wrap gap-3">
                <Link href={proHref} className={cn(buttonVariants(), WRAPS)}>
                  {fmt(t.byEmail, vars)}
                </Link>
                <Link href="/rfp-writer" className={cn(buttonVariants({ variant: "outline" }), WRAPS)}>
                  {t.hiring}
                </Link>
              </div>
              <p className="mt-2 text-xs text-muted-foreground">
                {fmt(t.byEmailPrice, price)}
              </p>
            </>
          ) : (
            <>
              <h1 className="mt-3 max-w-3xl text-3xl font-semibold tracking-tight sm:text-4xl">
                {fmt(t.vendorTitle, vars)}
              </h1>
              <p className="mt-4 max-w-2xl text-muted-foreground">
                {plural(combo.vendorCount, t.vendorLead, { ...vars, n: n(combo.vendorCount) })}
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <Link href="/sign-up" className={buttonVariants()}>
                  {fmt(t.postFree, vars)}
                </Link>
                <Link
                  href={`/directory?category=${cat.slug}&region=${region.slug}`}
                  className={buttonVariants({ variant: "outline" })}
                >
                  {seo.browseDirectory}
                </Link>
              </div>
            </>
          )}
        </Container>
      </section>

      {open.length > 0 && (
        <Container className="py-12">
          <div className="flex items-end justify-between gap-4">
            <h2 className="text-2xl font-semibold tracking-tight">
              {fmt(t.openTitle, vars)}
            </h2>
            <Link href={boardHref} className="text-sm text-teal-700 hover:underline">
              {fmt(t.allRfps, vars)}
            </Link>
          </div>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {openCards.map((r) => (
              <RfpCard key={r.slug} rfp={r} locked />
            ))}
          </div>
          {open.length > 12 && (
            <p className="mt-4 text-sm text-muted-foreground">
              {fmt(t.more.before, { n: n(open.length - 12) })}<Link href={boardHref} className="text-teal-700 underline">{t.more.link}</Link>{t.more.after}
            </p>
          )}
        </Container>
      )}

      {pastRows.length > 0 && (
        <section className="bg-secondary/30">
          <Container className="py-12">
            <h2 className="text-2xl font-semibold tracking-tight">
              {fmt(t.pastTitle, vars)}
            </h2>
            <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
              {sentences(
                t.pastLead,
                awardDatesLine(dates, t.awardDates, lang),
                past.length > pastRows.length && fmt(t.pastShown, { shown: n(pastRows.length) }),
              )}
            </p>
            <div className="mt-4 overflow-x-auto rounded-lg border border-border bg-card">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-muted-foreground">
                    <th className="p-3 font-medium">{t.table.contract}</th>
                    <th className="p-3 font-medium">{t.table.wonBy}</th>
                    <th className="p-3 text-right font-medium">{t.table.value}</th>
                    <th className="hidden p-3 font-medium sm:table-cell">{t.table.awarded}</th>
                  </tr>
                </thead>
                <tbody>
                  {pastRows.map(({ r, amount, winner, winnerSlug }) => (
                    <tr key={r.slug} className="border-b border-border last:border-0 align-top">
                      <td className="p-3">
                        <Link href={`/rfps/${r.slug}`} className="hover:text-teal-ink hover:underline">
                          {r.title}
                        </Link>
                        {/* The date column doesn't fit on a phone, so the date sits under the title there. */}
                        {r.deadline && (
                          <span className="mt-1 block text-xs text-muted-foreground sm:hidden">
                            {t.table.awarded} {r.deadline}
                          </span>
                        )}
                      </td>
                      <td className="p-3">
                        {winner ? (
                          winnerSlug ? (
                            <Link href={`/contract-winners/${winnerSlug}`} className="text-teal-700 hover:underline">
                              {winner}
                            </Link>
                          ) : (
                            winner
                          )
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap p-3 text-right">{amount ? money(amount, lang) : "—"}</td>
                      <td className="hidden whitespace-nowrap p-3 text-muted-foreground sm:table-cell">{r.deadline ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {topWinners.length > 0 && (
              <p className="mt-4 text-sm text-muted-foreground">
                {t.topWinners}{" "}
                {topWinners.map((w, i) => (
                  <span key={w.name}>
                    {i > 0 && " · "}
                    {w.slug ? (
                      <Link href={`/contract-winners/${w.slug}`} className="text-teal-700 hover:underline">{w.name}</Link>
                    ) : (
                      w.name
                    )}{" "}
                    ({n(w.count)})
                  </span>
                ))}
              </p>
            )}
          </Container>
        </section>
      )}

      {hasListings(combo) && (
        <Container className="pt-8 pb-4 text-xs text-muted-foreground">
          <h2 className="text-sm font-semibold text-foreground">{fmt(t.sources.title, area)}</h2>
          <ul className="mt-2 space-y-1">
            {coverage.map(({ portal, reads }) => (
              <li key={portal}>
                <span className="font-medium text-foreground">{capitalized(portalLabel(portal, lang))}</span>
                {lang === "fr" ? " : " : ": "}
                {reads
                  .map(({ what, on }) => (on ? fmt(t.sources.readOn, { what: t.sources.what[what], date: formatDate(on, lang) }) : t.sources.what[what]))
                  .join("; ")}
              </li>
            ))}
          </ul>
          <p className="mt-2 max-w-2xl">{fmt(t.sources.limits, vars)}</p>
          {benchmarkHref && (
            <p className="mt-2">
              <Link href={benchmarkHref} className="text-teal-700 hover:underline">{fmt(t.sources.benchmark, { ...vars, ...area })}</Link>
            </p>
          )}
          <RecordFooter credits={creditsOf([...open, ...past])} lang={lang} kind="other" path={`/trades/${cat.slug}/${region.slug}`} className="mt-3 space-y-1" />
        </Container>
      )}

      {vendors.length > 0 && (
        <Container className="py-12">
          <h2 className="text-2xl font-semibold tracking-tight">
            {fmt(t.companiesTitle, vars)}
          </h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {vendors.map((v) => (
              <DirectoryCard key={v.slug} vendor={v} />
            ))}
          </div>
        </Container>
      )}

      {caseStudies.length > 0 && (
        <Container className="py-12">
          <h2 className="text-2xl font-semibold tracking-tight">
            {fmt(t.projectsTitle, vars)}
          </h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {caseStudies.map((cs) => (
              <Link
                key={cs.slug}
                href={`/case-studies/${cs.slug}`}
                className="group flex flex-col overflow-hidden rounded-lg border border-border bg-card transition-all hover:border-teal-400 hover:shadow-sm"
              >
                {heroes.get(cs.slug) && (
                  <div className="relative aspect-[16/10] bg-secondary">
                    <Image
                      src={heroes.get(cs.slug)!}
                      alt={cs.title}
                      fill
                      sizes="(min-width: 1024px) 360px, (min-width: 640px) 50vw, 100vw"
                      className="object-cover"
                    />
                  </div>
                )}
                <div className="flex flex-1 flex-col p-5">
                  <h3 className="text-base font-semibold leading-snug group-hover:text-teal-ink">
                    {cs.title}
                  </h3>
                  <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-muted-foreground">
                    {cs.challenge}
                  </p>
                  <span className="mt-auto pt-4 text-sm font-medium text-teal-ink">{fmt(t.projectBy, { org: cs.orgName })}</span>
                </div>
              </Link>
            ))}
          </div>
        </Container>
      )}

      {(guide || templates.length > 0) && (
        <Container className="py-12">
          <h2 className="text-2xl font-semibold tracking-tight">
            {fmt(t.planningTitle, vars)}
          </h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {guide && (
              <Link
                href={`/cost-guides/${guide.slug}`}
                className="group rounded-lg border border-border bg-card p-5 transition-all hover:border-teal-400 hover:shadow-sm"
              >
                <h3 className="text-base font-semibold group-hover:text-teal-ink">
                  {t.costTitle}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                  {fmt(t.costBody, vars)}
                </p>
              </Link>
            )}
            {templates.slice(0, 1).map((tpl) => (
              <Link
                key={tpl.slug}
                href={`/rfp-templates/${tpl.slug}`}
                className="group rounded-lg border border-border bg-card p-5 transition-all hover:border-teal-400 hover:shadow-sm"
              >
                <h3 className="text-base font-semibold group-hover:text-teal-ink">
                  {t.templateTitle}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                  {fmt(t.templateBody, { name: tpl.shortName })}
                </p>
              </Link>
            ))}
          </div>
        </Container>
      )}

      {(otherPlaces.length > 0 || otherTrades.length > 0) && (
        <Container className="pb-12">
          {otherPlaces.length > 0 && (
            <>
              <h2 className="text-lg font-semibold tracking-tight">{fmt(t.otherPlaces, vars)}</h2>
              <div className="mt-3 flex flex-wrap gap-2">
                {otherPlaces.map((c) => (
                  <Link key={c.region.slug} href={`/trades/${cat.slug}/${c.region.slug}`} className="rounded-md border border-border bg-card px-3 py-1.5 text-sm hover:border-teal-400">
                    {fmt(seo.trade.inPlace, { ...vars, place: regionName(c.region.name, lang), in: placeIn(c.region.name, lang) })}
                  </Link>
                ))}
              </div>
            </>
          )}
          {otherTrades.length > 0 && (
            <>
              <h2 className="mt-8 text-lg font-semibold tracking-tight">{fmt(t.otherTrades, vars)}</h2>
              <div className="mt-3 flex flex-wrap gap-2">
                {otherTrades.map((c) => (
                  <Link key={c.category.slug} href={`/trades/${c.category.slug}/${region.slug}`} className="rounded-md border border-border bg-card px-3 py-1.5 text-sm hover:border-teal-400">
                    {fmt(seo.trade.inPlace, { ...vars, trade: tradeName(c.category.name, lang) })}
                  </Link>
                ))}
              </div>
            </>
          )}
        </Container>
      )}

      {/* Free, one field: the trade and the city's province/state come from the page. Nothing for US-wide pages. */}
      {hasListings(combo) && (
        <Container>
          <BidAlertBox source="trade" province={region.province ?? region.name} trades={[cat.slug]} />
        </Container>
      )}

      {/* Open data (cities with data only): recent big permits; Calgary's most active contractors in this trade. Renders nothing otherwise. */}
      <OpenDataTradeBlocks city={region.name} tradeSlug={cat.slug} tradeLabel={cat.name} />

      <Container className="pb-12">
        {/* Supplier ads (lib/ads) when PMRFP_ADS_ENABLED; otherwise, or when nothing is sold here, the existing sponsor slot. */}
        <AdSlot
          className="max-w-md"
          placement="trade_region_sponsor"
          context={tradeRegionContext(
            {
              trade: cat.slug,
              country: region.slug.startsWith("us-") || region.slug === "united-states" ? "US" : "CA",
              province: region.province ?? region.name,
              city: region.province ? region.name : null,
              subject: `trade:${cat.slug}:${region.slug}`,
            },
            { lang },
          )}
          fallback={
            <SponsorSlot
              className="max-w-md"
              ctx={{
                placement: "trade_page",
                categories: [cat.slug],
                market: region.slug.startsWith("us-") || region.slug === "united-states" ? "US" : "CA",
                // The trade × province slot: the city's province/state (a province-level region is its own).
                province: region.province ?? region.name,
                seed: `${cat.slug}|${region.slug}`,
              }}
            />
          }
        />
      </Container>

      <section className="border-t border-border">
        <Container size="narrow" className="py-12">
          <h2 className="text-2xl font-semibold tracking-tight">{seo.faqTitle}</h2>
          <Accordion className="mt-4">
            {faqs.map((f, i) => (
              <AccordionItem key={i} value={`q${i}`}>
                <AccordionTrigger>{f.q}</AccordionTrigger>
                <AccordionContent>{f.a}</AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </Container>
      </section>

      {hasListings(combo) ? (
        <CTASection
          title={fmt(t.ctaPro.title, vars)}
          description={fmt(t.ctaPro.description, price)}
          primaryHref={proHref}
          primaryLabel={seo.startPro}
          secondaryHref={`/trades/${cat.slug}`}
          secondaryLabel={fmt(t.allTrade, vars)}
        />
      ) : (
        <CTASection
          title={fmt(t.ctaHire.title, vars)}
          description={fmt(t.ctaHire.description, vars)}
          primaryHref="/sign-up"
          primaryLabel={t.ctaHire.primary}
          secondaryHref={`/trades/${cat.slug}`}
          secondaryLabel={fmt(t.allTrade, vars)}
        />
      )}
    </>
  );
}
