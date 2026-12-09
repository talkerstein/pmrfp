import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SH2, SimplePage } from "@/components/v3/simple";
import { BidAlertBox } from "@/components/growth/bid-alert-box";
import { DataSourcesCredit } from "@/components/public/open-data-blocks";
import { JsonLd, breadcrumbSchema } from "@/lib/seo/jsonld";
import { compactDollars } from "@/lib/data/fomo";
import { PROVINCES } from "@/lib/data/province-hub";
import { PERMIT_MIN_VALUE_CAD, PERMIT_WINDOW_MONTHS } from "@/lib/open-data/permits";
import {
  RECENT_DAYS,
  isPermitCityIndexable,
  loadCityPermits,
  permitCityBySlug,
  permitCityPath,
  permitsIndexPath,
  summarizePermits,
} from "@/lib/open-data/permit-pages";
import { usStateRegionSlug } from "@/lib/geo";
import { getLang, setLangFrom } from "@/i18n/server";
import { localizePath } from "@/i18n/config";

// Live data: a `revalidate` page on the VPS keeps its empty build-time copy.
export const dynamic = "force-dynamic";

/** Newest permits listed in full; the contractor table covers all of them. */
const LATEST = 60;
const TOP_CONTRACTORS = 25;

const money = (n: number) => `$${Math.round(n).toLocaleString("en-CA")}`;
const day = (d: string | null) =>
  d ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-CA", { year: "numeric", month: "short", day: "numeric" }) : "—";
const n = (x: number) => x.toLocaleString("en-CA");
const minValue = compactDollars(PERMIT_MIN_VALUE_CAD);

export async function generateMetadata({ params }: { params: Promise<{ city: string }> }): Promise<Metadata> {
  const { city: slug } = await params;
  const c = permitCityBySlug(slug);
  if (!c) return { title: "City not found" };
  const s = (await loadCityPermits(c).catch(() => null))?.summary ?? summarizePermits([]);
  const top = s.contractors.slice(0, 3).map((x) => x.name);
  return {
    title: `${c.city} building permits: who's building (${minValue}+ projects)`,
    description: s.count
      ? `${n(s.count)} building permits of ${minValue} or more issued in ${c.city}, ${c.province} in the last ${PERMIT_WINDOW_MONTHS} months, worth ${compactDollars(s.total)}. The contractors behind them${top.length ? `, including ${top.join(", ")}` : ""}, from the City's open data. Updated weekly.`
      : `Building permits of ${minValue} or more in ${c.city}, ${c.province}: the contractor companies, values and work types, from the City's open data. Updated weekly.`,
    alternates: { canonical: permitCityPath(c) },
    ...(isPermitCityIndexable(s.count) ? {} : { robots: { index: false, follow: true } }),
  };
}

export default async function PermitCityPage({ params }: { params: Promise<{ city: string }> }) {
  await setLangFrom(params);
  const lang = getLang();
  const L = (path: string) => localizePath(path, lang);
  const { city: slug } = await params;
  const c = permitCityBySlug(slug);
  if (!c) notFound();
  const { summary: s, latest: rows, credits } = await loadCityPermits(c).catch(() => ({ summary: summarizePermits([]), latest: [], credits: [] as string[] }));
  const us = c.country === "US";
  const indexPath = permitsIndexPath(c.country);
  // US: that state's open bids on the board; Canada: the province hub when there is one.
  const hub = us ? null : Object.values(PROVINCES).find((p) => p.name === c.province);
  const stateRegion = us ? usStateRegionSlug(c.province) : null;
  const openHref = stateRegion ? `/rfps?region=${stateRegion}` : hub ? `/${hub.slug}` : "/rfps";
  const openLabel = us ? `Open ${c.province} bids` : hub ? `Open ${hub.name} RFPs` : "Open RFPs and tenders";
  const isNew = s.recent ? ` ${n(s.recent)} of them were issued in the last ${RECENT_DAYS} days.` : "";
  const lead = s.count
    ? `${n(s.count)} building permits of ${minValue} or more issued in ${c.city} since ${day(s.oldest)}, worth ${compactDollars(s.total)} in declared value, and the ${n(s.contractorCount)} contractor companies behind them.${isNew}`
    : `Building permits of ${minValue} or more issued in ${c.city}, and the contractor companies behind them. The City's newest permits load here each week.`;
  let no = 0;

  return (
    <>
      <JsonLd
        data={breadcrumbSchema([
          { name: "Home", path: "/" },
          { name: "Building permits", path: indexPath },
          { name: c.city, path: permitCityPath(c) },
        ])}
      />
      <SimplePage
        lang={lang}
        current={null}
        group="company"
        crumbs={[{ label: "Building permits", href: indexPath }]}
        tabs={false}
        aside={false}
        title={`Who's building in ${c.city}`}
        lead={lead}
      >
        {s.count > 0 && (
          <div className="s-facts">
            <div><div className="k">New ({RECENT_DAYS} days)</div><div className="v" data-stat="recent">{n(s.recent)}</div></div>
            <div><div className="k">Permits ({minValue}+)</div><div className="v" data-stat="permits">{n(s.count)}</div></div>
            <div><div className="k">Declared value</div><div className="v">{compactDollars(s.total)}</div></div>
            <div><div className="k">Contractors</div><div className="v">{n(s.contractorCount)}</div></div>
            <div><div className="k">Newest permit</div><div className="v">{day(s.newest)}</div></div>
          </div>
        )}
        {s.largest && (
          <p className="small muted">
            Largest: {compactDollars(s.largest.value_cad)} by {s.largest.contractor}
            {s.largest.work_type ? ` (${s.largest.work_type})` : ""}, issued {day(s.largest.issued_on)}.
          </p>
        )}

        {s.contractors.length > 0 && (
          <>
            <SH2 no={++no} id="contractors">Most active contractors in {c.city}</SH2>
            <p className="small muted">Ranked by permits of {minValue} or more in the last {PERMIT_WINDOW_MONTHS} months.</p>
            <div className="s-dtw">
              <table className="s-dt" data-list="contractors">
                <thead>
                  <tr>
                    <th scope="col">Contractor</th>
                    <th scope="col" className="r">Permits</th>
                    <th scope="col" className="r">Declared value</th>
                    <th scope="col">Latest</th>
                  </tr>
                </thead>
                <tbody>
                  {s.contractors.slice(0, TOP_CONTRACTORS).map((x) => (
                    <tr key={x.name}>
                      <td>{x.name}</td>
                      <td className="r">{n(x.permits)}</td>
                      <td className="r">{compactDollars(x.total)}</td>
                      <td style={{ whiteSpace: "nowrap" }}>{day(x.latest)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {s.count > 0 && (
          <>
            <SH2 no={++no} id="latest">{s.count > LATEST ? `The ${LATEST} newest permits` : `Every permit on record`}</SH2>
            <div className="s-dtw">
              <table className="s-dt" data-list="permits">
                <thead>
                  <tr>
                    <th scope="col">Issued</th>
                    <th scope="col">Contractor</th>
                    <th scope="col">Work</th>
                    <th scope="col" className="r">Value</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.slice(0, LATEST).map((r, i) => (
                    <tr key={`${r.issued_on}-${r.contractor_key}-${i}`}>
                      <td style={{ whiteSpace: "nowrap" }}>{day(r.issued_on)}</td>
                      <td>{r.contractor}</td>
                      <td>{r.work_type ?? ""}</td>
                      <td className="r">{money(r.value_cad)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="small muted">
              Value is what was declared on the permit{us ? ", in US dollars" : ""}, not the contract price. Only permits whose contractor is a
              company are listed; no addresses or owners are shown.
            </p>
          </>
        )}

        <SH2 no={++no} id="open">Bid on the work before the permit</SH2>
        <div className="g-cta">
          <h3 className="hd">{us ? `Open public bids in ${c.province}` : `Open tenders and property-manager RFPs near ${c.city}`}</h3>
          <p>New work, filtered to your trade, in one feed.</p>
          <div className="acts">
            <a href={L(openHref)} className="btn mint lg">{openLabel}</a>
            <a href={L("/sign-up?role=trade")} className="lnk">Join free →</a>
          </div>
        </div>

        {/* Free, one field: people land here from Google looking up a city's building activity. */}
        <BidAlertBox source="trade" province={c.province} />

        <div className="s-block" data-panel="claim">
          <h2>Is your company on this list?</h2>
          <p>Add a free profile so property managers in {c.city} can find you next to your permit record.</p>
          <p className="s-links" style={{ marginTop: 14, paddingTop: 0, border: 0 }}>
            <a href={L("/sign-up?role=trade")}>Claim a free profile →</a>
          </p>
        </div>

        <DataSourcesCredit credits={credits} />

        <div className="s-links">
          <a href={L(indexPath)}>Building permits in other cities →</a>
          <a href={L("/contract-winners")}>Public contract winners →</a>
        </div>
      </SimplePage>
    </>
  );
}
