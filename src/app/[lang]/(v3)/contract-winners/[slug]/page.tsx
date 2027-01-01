import type { Metadata } from "next";
import { RecordFooter } from "@/components/public/record-footer";
import { localizeCredits } from "@/lib/data-credits";
import { cache } from "react";
import { notFound } from "next/navigation";
import { JsonLd, breadcrumbSchema } from "@/lib/seo/jsonld";
import { listRfps } from "@/lib/data/rfps";
import { isWinnerIndexable, winnerProfiles, type Winner } from "@/lib/data/winners";
import { compactDollars } from "@/lib/data/fomo";
import { money } from "@/lib/data/monthly-winners-load";
import { listPackagesForAwardSlugs } from "@/lib/gc/data";
import { officialNotices } from "@/lib/gc/official";
import { gcPostPath } from "@/lib/gc/packages";
import { pmJobAlertsEnabled } from "@/lib/pm-jobs/alerts";
import { publicTenderCountry, publicTenderSource } from "@/lib/tenders/sources";
import { countryOf, type CountryCode } from "@/lib/visitor-geo";
import type { RfpListItem } from "@/lib/data/types";
import { signUpHrefForPlan } from "@/lib/billing/plan-intent";
import { PRICING, SITE } from "@/lib/site";
import { getLang, getT, setLangFrom } from "@/i18n/server";
import { getDictionary } from "@/i18n/dictionaries";
import { hasLocale, localizePath, type Locale } from "@/i18n/config";
import { alternatesFor } from "@/i18n/metadata";
import { fmt, formatDate, formatNumber, plural } from "@/i18n/format";
import { regionName, tradeName } from "@/i18n/terms";
import { SH2, SimplePage } from "@/components/v3/simple";
import { LevelBadge } from "@/components/karma/level-badge";
import { packageLevels } from "@/lib/karma/data";
import { benchmarkView } from "@/lib/data/price-benchmarks";
import { benchmarkForWinner, benchmarkPath } from "@/lib/data/price-benchmarks-load";
import { PriceBenchmarkCard } from "@/components/benchmarks/price-benchmark-card";
import { getWinnerClaim } from "@/lib/claims/data";
import { getOrgLinkOrg } from "@/lib/links/data";
import { websiteLink } from "@/lib/links/policy";
import { WebsiteAnchor } from "@/components/links/website-anchor";
import { DigestSignupBlock } from "@/components/growth/digest-signup-block";
import { BidAlertBox } from "@/components/growth/bid-alert-box";
import { getRegions } from "@/lib/data/taxonomy";
import { mostCommonArea } from "@/lib/data/related-listings";
import { bidAlertPlace } from "@/lib/digest/config";

// Live D1 board queries require request-time rendering.
export const dynamic = "force-dynamic";

const day = (d: string | null, lang: Locale) => (d ? formatDate(`${d.slice(0, 10)}T12:00:00Z`, lang) : "—");

/**
 * Buyer, source label and licence line for one award in the visitor's language.
 * English (and any source without a translation) uses lib/tenders/sources as-is.
 */
function awardSourceCopy(a: Winner["awards"][number], lang: Locale) {
  const override = getDictionary(lang).board.detail.sources[publicTenderSource(a.slug).key];
  const en = getDictionary("en").sharedClient.labels.issuer;
  const local = getDictionary(lang).sharedClient.labels.issuer;
  const key = (Object.keys(en) as (keyof typeof en)[]).find((k) => en[k] === a.source);
  return {
    issuer: override?.issuer ?? a.issuer,
    attribution: override?.attribution ?? a.attribution,
    source: key ? local[key] : a.source,
  };
}

/** "Roofing, HVAC" -> "roofing, hvac" in English; French and Spanish keep acronyms ("toiture, CVC", "techado, HVAC"). */
function lowerTrades(names: string[], lang: Locale): string {
  const list = names.map((n) => tradeName(n, lang)).join(", ");
  if (lang === "en") return list.toLowerCase();
  return list
    .split(" ")
    .map((w) => (w.length > 1 && w === w.toUpperCase() ? w : w.toLocaleLowerCase(lang)))
    .join(" ");
}

/** The country this company wins in, from the sources of its award notices (the one with more of them). */
function winnerCountry(w: Winner): CountryCode {
  const from = w.awards.map((a) => publicTenderCountry(a.slug));
  return from.filter((c) => c === "US").length > from.filter((c) => c === "CA").length ? "US" : "CA";
}

/** A notice's source names its country even when the notice names no province or state. */
function listingCountry(r: RfpListItem): CountryCode {
  return (r.sourceType === "public_source" ? publicTenderCountry(r.slug) : null) ?? countryOf(r);
}

/**
 * Every company with at least one published award has a profile (one-award ones
 * noindexed, isWinnerIndexable). A failed board read throws rather than
 * returning a misleading 404 that would tell crawlers to drop the profile.
 */
const load = cache(async (slug: string) => {
  const rfps = await listRfps();
  const winner = winnerProfiles(rfps).find((w) => w.slug === slug) ?? null;
  return { rfps, winner };
});

export async function generateMetadata({ params }: { params: Promise<{ slug: string; lang: string }> }): Promise<Metadata> {
  const { slug, lang } = await params;
  const l = hasLocale(lang) ? lang : "en";
  const dict = getDictionary(l);
  const t = dict.partners.winner.meta;
  const { winner: w } = await load(slug);
  if (!w) return { title: t.notFound, robots: { index: false } };
  const n = w.awards.length;
  const one = !isWinnerIndexable(w);
  const issuers = [...new Set(w.awards.map((a) => awardSourceCopy(a, l).issuer))];
  const value = w.totalValue ? ` (${compactDollars(w.totalValue, l)})` : "";
  const vars = {
    name: w.name,
    n,
    value,
    worth: w.totalValue ? fmt(t.worth, { amount: money(w.totalValue, l) }) : "",
    issuers: issuers.slice(0, 2).join(t.and),
    trades: w.categories.length ? ` — ${lowerTrades(w.categories.slice(0, 3), l)}` : "",
  };
  const p = dict.gcHub.profile;
  return {
    title: fmt(one ? p.metaTitleOne : t.title, vars),
    description: fmt(one ? p.metaDescriptionOne : t.description, vars),
    alternates: alternatesFor(l, `/contract-winners/${w.slug}`),
    ...(one ? { robots: { index: false, follow: true } } : {}),
  };
}

export default async function WinnerPage({ params }: { params: Promise<{ slug: string }> }) {
  await setLangFrom(params);
  const lang = getLang();
  const t = getT("partners").winner;
  const p = getT("gcHub").profile;
  const crumbs = getT("partners").crumbs;
  const home = getT("v3Pages").simple.home;
  const L = (path: string) => localizePath(path, lang);
  const { slug } = await params;
  const { rfps, winner: w } = await load(slug);
  if (!w) notFound();

  const sources = w.awards.map((a) => awardSourceCopy(a, lang));
  const issuers = [...new Set(sources.map((s) => s.issuer))];
  const attributions = localizeCredits(sources.map((s) => s.attribution), lang);
  const [notices, packages, claim] = await Promise.all([
    officialNotices(w.awards.map((a) => a.slug)),
    listPackagesForAwardSlugs(w.awards.map((a) => a.slug)),
    getWinnerClaim(w.slug),
  ]);
  const g = getT("growth").winner;
  // The claimed company's website: followed only when earned (lib/links/policy), else nofollow through /out/<slug>.
  const claimLink = claim ? await getOrgLinkOrg(claim.orgSlug) : null;
  const site = claim ? websiteLink({ ...(claimLink ?? {}), website: claim.website, slug: claim.orgSlug }) : null;
  // Reputation level of the company behind each package (level 2+, poster stays anonymous).
  const pkgLevels = await packageLevels(packages.map((pk) => pk.slug));
  // Open work in the same trades and the company's own country: the "you could be bidding on this" hook.
  const country = winnerCountry(w);
  const open = rfps
    .filter((r) => r.status === "open" && r.categories.some((c) => w.categories.includes(c)) && listingCountry(r) === country)
    .sort((a, b) => (a.deadline ?? "").localeCompare(b.deadline ?? ""));
  const proHref = signUpHrefForPlan("pro", "monthly");
  // "What similar contracts sold for" in the trade and province this company wins most.
  const bench = await benchmarkForWinner(w.slug).catch(() => null);
  // "Email me bids like this": the trade and province/state this company wins most.
  const regionRows = await getRegions().catch(() => []);
  const winsIn = bench?.benchmark.province ?? mostCommonArea(w.awards, new Map(regionRows.map((r) => [r.name, r.province ?? null])));
  const lead = [t.eyebrow, w.categories.slice(0, 4).map((c) => tradeName(c, lang)).join(" · ")].filter(Boolean).join(" — ");
  let no = 0;

  return (
    <>
      <JsonLd
        data={breadcrumbSchema([
          { name: home, path: L("/") },
          { name: crumbs.winners, path: L("/contract-winners") },
          { name: w.name, path: L(`/contract-winners/${w.slug}`) },
        ])}
      />
      <SimplePage
        lang={lang}
        current={null}
        group="company"
        crumbs={[{ label: crumbs.winners, href: "/contract-winners" }]}
        tabs={false}
        aside={false}
        title={w.name}
        lead={lead}
      >
        <div className="s-facts">
          <div><div className="k">{t.stats.won}</div><div className="v" data-stat="won">{formatNumber(w.awards.length, lang)}</div></div>
          <div><div className="k">{t.stats.total}</div><div className="v">{w.totalValue ? compactDollars(w.totalValue, lang) : t.stats.notDisclosed}</div></div>
          <div><div className="k">{t.stats.recent}</div><div className="v">{day(w.latest, lang)}</div></div>
        </div>

        {claim && (
          // The company's own profile (claimed page). Award facts below stay as published.
          <div className="s-block" data-panel="claimed">
            <h2>{g.profileTitle}</h2>
            <div style={{ display: "flex", gap: 16, alignItems: "flex-start", marginTop: 12 }}>
              {claim.logoUrl && /^https:\/\//.test(claim.logoUrl) && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={claim.logoUrl} alt={claim.name} width={64} height={64} style={{ borderRadius: 12, border: "1px solid #E3E4EE", objectFit: "contain", background: "#fff" }} />
              )}
              <div>
                <p style={{ margin: 0 }}>
                  <b>{claim.name}</b>
                  {claim.verified && <> · {g.verified}</>}
                  {claim.city && <> · {[claim.city, claim.province ? regionName(claim.province, lang) : null].filter(Boolean).join(", ")}</>}
                </p>
                {claim.description && <p>{claim.description}</p>}
                <p className="small">
                  {site && <><WebsiteAnchor link={site} className="ext">{g.website}</WebsiteAnchor> · </>}
                  {claim.phone && <><a href={`tel:${claim.phone.replace(/[^\d+]/g, "")}`}>{claim.phone}</a> · </>}
                  {claim.email && <><a href={`mailto:${claim.email}`}>{claim.email}</a> · </>}
                  <a href={L(`/directory/${claim.orgSlug}`)}>{g.directory} →</a>
                </p>
              </div>
            </div>
            <p className="small muted">{fmt(g.claimedNote, { date: day(claim.claimedAt, lang) })}</p>
          </div>
        )}

        <SH2 no={++no} id="contracts">{fmt(t.listTitle, { name: w.name })}</SH2>
        <div className="s-dtw">
          <table className="s-dt" data-list="awards">
            <thead>
              <tr>
                <th scope="col">{p.colContract}</th>
                <th scope="col" className="r">{p.colValue}</th>
                <th scope="col">{p.colDate}</th>
                <th scope="col">{p.colNotice}</th>
              </tr>
            </thead>
            <tbody>
              {w.awards.map((a, i) => {
                const notice = notices.get(a.slug);
                return (
                  <tr key={a.slug}>
                    <td>
                      <a href={L(`/rfps/${a.slug}`)}>{a.title}</a>
                      <span className="sub">
                        {[sources[i].source, a.regionName && !a.source.includes(a.regionName) ? regionName(a.regionName, lang) : null, a.categories[0] ? tradeName(a.categories[0], lang) : null]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </td>
                    <td className="r">{a.amount ? money(a.amount, lang) : t.valueNotDisclosed}</td>
                    <td>{day(a.date, lang)}</td>
                    <td>{notice ? <a className="ext" href={notice.url} target="_blank" rel="noopener noreferrer">{notice.exact ? p.notice : p.portal}</a> : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {packages.length > 0 && (
          <>
            <SH2 no={++no} id="packages">{p.packages}</SH2>
            <p className="small muted">{p.packagesIntro}</p>
            <ul className="s-table" data-list="packages">
              {packages.map((pk) => (
                <li key={pk.slug}>
                  <span className="code" aria-hidden>{pk.deadline ? Number(pk.deadline.slice(8, 10)) : "—"}</span>
                  <span>
                    <a className="nm" href={L(`/rfps/${pk.slug}`)}>{pk.title}</a>
                    {pkgLevels.has(pk.slug) && <span style={{ display: "block", margin: "4px 0" }}><LevelBadge level={pkgLevels.get(pk.slug)} /></span>}
                    {pk.deadline && <span className="lic">{fmt(getT("gcHub").packages.quotesDue, { date: day(pk.deadline, lang) })}</span>}
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}

        <div className="g-gc" data-panel="gc">
          <h2 className="hd">{p.gcTitle}</h2>
          <p>{pmJobAlertsEnabled() ? p.gcBody : p.gcBodyBoard}</p>
          <div className="g-acts">
            <a href={L(gcPostPath(w.awards[0]?.slug))} className="btn navy lg">{p.gcCta}</a>
          </div>
          {w.awards.length > 1 && (
            <>
              <p className="small">{p.gcPick}</p>
              <ul>
                {w.awards.slice(0, 5).map((a) => (
                  <li key={a.slug}><a href={L(gcPostPath(a.slug))}>{a.title}</a></li>
                ))}
              </ul>
            </>
          )}
          <p className="small"><a href={L("/sign-up?role=trade")}>{p.listCta} →</a></p>
        </div>

        {bench && (
          <div className="v3-tw" style={{ marginTop: 32 }}>
            {/* Cached page, viewer unknown: the free view, gated on the benchmark page itself. */}
            <PriceBenchmarkCard view={benchmarkView(bench.benchmark, false)} href={benchmarkPath(bench.tradeSlug, bench.benchmark.province)} upgradeHref={null} />
          </div>
        )}

        <SH2 no={++no} id="open">{p.open}</SH2>
        <div className="g-cta">
          <h3 className="hd">{open.length > 0 ? plural(open.length, t.open.title, { n: formatNumber(open.length, lang) }) : t.open.none}</h3>
          <p>{t.open.body}</p>
          <div className="acts">
            <a href={L(proHref)} className="btn mint lg">{fmt(t.open.cta, { price: PRICING.proMonthly })}</a>
            <a href={L("/gc-hub")} className="lnk">{p.hub} →</a>
          </div>
        </div>
        {open.length > 0 && (
          <ul className="s-table">
            {open.slice(0, 5).map((r) => (
              <li key={r.slug}>
                <span className="code" aria-hidden>{r.deadline ? Number(r.deadline.slice(8, 10)) : "—"}</span>
                <span>
                  <a className="nm" href={L(`/rfps/${r.slug}`)}>{r.title}</a>
                  {r.deadline && <span className="lic">{fmt(t.open.closes, { date: day(r.deadline, lang) })}</span>}
                </span>
              </li>
            ))}
          </ul>
        )}

        {claim ? (
          <p className="small"><a href={L(`/badges/winner/${w.slug}`)}>{g.badgeCta} →</a></p>
        ) : (
          <div className="s-block" data-panel="claim">
            <h2>{g.claimTitle}</h2>
            <p>{g.claimBody}</p>
            <p className="s-links" style={{ marginTop: 14, paddingTop: 0, border: 0 }}>
              <a href={L(`/contract-winners/${w.slug}/claim`)}>{g.claimCta} →</a>
              <a href={L(`/badges/winner/${w.slug}`)}>{g.badgeCta} →</a>
            </p>
          </div>
        )}

        {bidAlertPlace(winsIn) ? (
          <BidAlertBox source="winner" province={winsIn} trades={w.categories.slice(0, 1)} />
        ) : (
          <DigestSignupBlock source="contract-winner" />
        )}

        <p className="small muted">{fmt(t.footnote, { issuers: issuers.join(", "), attributions: attributions.join(" "), site: SITE.name })}</p>
        <RecordFooter credits={[]} lang={lang} kind="contract_winner" path={`/contract-winners/${(await params).slug}`} refId={(await params).slug} className="mt-2" />

        <div className="s-links">
          <a href={L("/contract-winners")}>{getT("gcHub").subs.winners} →</a>
          <a href={L("/gc-hub")}>{getT("gcHub").links.hub} →</a>
        </div>
      </SimplePage>
    </>
  );
}
