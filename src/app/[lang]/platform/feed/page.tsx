import type { Metadata } from "next";
import { LiveFeed } from "@/components/platform/live/live-feed";
import { SavePill } from "@/components/platform/save-pill";
import { HomeSponsor } from "@/components/sponsors/home-sponsor";
import { listRfps } from "@/lib/data/rfps";
import { awardsOnRecord, isOpenListing } from "@/lib/data/site-counters";
import type { RfpListItem } from "@/lib/data/types";
import { loadCityPermits, loadPermitCityStats, type CityPermits, type PermitCityStat } from "@/lib/open-data/permit-pages";
import { platformContext } from "@/lib/platform/feed";
import {
  PERMITS_PER_CITY,
  PERMITS_PER_CITY_ALONE,
  awardPosts,
  buildFeed,
  closingTenders,
  feedShow,
  newestTenders,
  permitPosts,
  tradeRings,
  type FeedItem,
} from "@/lib/platform/live-feed";
import { visitorStats } from "@/lib/platform/visitor-stats";
import { publicTenderSource } from "@/lib/tenders/sources";
import { getT, setLangFrom } from "@/i18n/server";
import { getDictionary } from "@/i18n/dictionaries";
import { hasLocale } from "@/i18n/config";

/**
 * The live feed: real open tenders, contract wins and building permits in the
 * visitor's country (Canada and the U.S. are never mixed), mixed newest first.
 * It replaced the sample-data feed demo on Dec 8, 2026 (Rishon: "remove the
 * fugazi stuff"). The demo's other screens stay under /platform/feed/<screen>.
 */
export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  return { title: getDictionary(hasLocale(lang) ? lang : "en").platformLive.metaTitle };
}

type CityRead = { page: PermitCityStat; permits: CityPermits | null };

/** The licence credit for every source a shown post came from. */
function creditsFor(items: FeedItem[], rail: RfpListItem[], cities: CityRead[]): string[] {
  const out = new Set<string>();
  const tender = (r: RfpListItem) => {
    if (r.sourceType === "public_source") out.add(publicTenderSource(r.slug).attribution);
  };
  for (const it of items) {
    if (it.kind === "tender") tender(it.r);
    else if (it.kind === "award") out.add(publicTenderSource(it.a.slug).attribution);
    else for (const c of cities.find((x) => x.page.slug === it.p.citySlug)?.permits?.credits ?? []) out.add(c);
  }
  rail.forEach(tender);
  return [...out].filter(Boolean);
}

export default async function PlatformFeedPage({ params, searchParams }: { params: Promise<object>; searchParams: Promise<{ show?: string | string[] }> }) {
  const lang = await setLangFrom(params);
  const [{ show: rawShow }, ctx] = await Promise.all([searchParams, platformContext()]);
  const show = feedShow(rawShow);
  const { country } = ctx;

  const [rows, cityStats] = await Promise.all([
    listRfps({ country }).catch(() => [] as RfpListItem[]),
    loadPermitCityStats().then((cs) => cs.filter((c) => c.country === country && c.count > 0)).catch(() => [] as PermitCityStat[]),
  ]);
  const cities: CityRead[] = await Promise.all(cityStats.map(async (page) => ({ page, permits: await loadCityPermits(page).catch(() => null) })));

  const open = rows.filter(isOpenListing);
  const closing = closingTenders(open, lang);
  const items = buildFeed(show, {
    tenders: newestTenders(open, lang),
    closing,
    awards: awardPosts(rows, lang),
    permits: permitPosts(
      cities.flatMap(({ page, permits }) => (permits ? [{ page, latest: permits.latest }] : [])),
      show === "permits" ? PERMITS_PER_CITY_ALONE : PERMITS_PER_CITY,
    ),
  });
  // The same numbers as the signed-out home strip: activity, not size, and a zero is left out.
  const stats = visitorStats({ open, awardsValue: awardsOnRecord(rows, country).value, permits: cityStats.reduce((a, c) => a + c.count, 0) });

  const saveT = getT("boardClient").save;
  const errorLabel = getT("platformCore").tender.saveError;
  const save = ctx.canSave
    ? (r: RfpListItem) => <SavePill slug={r.slug} initialSaved={ctx.saved.has(r.slug)} label={saveT.save} savedLabel={saveT.saved} errorLabel={errorLabel} />
    : undefined;

  return (
    <LiveFeed
      countryName={getT("platformCore").home.country[country]}
      show={show}
      items={items}
      rings={tradeRings(open, ctx.categories)}
      closing={closing}
      stats={stats}
      sponsor={<HomeSponsor market={country} />}
      save={save}
      credits={creditsFor(items, closing.slice(0, 3), cities)}
      signedIn={Boolean(ctx.session)}
    />
  );
}
