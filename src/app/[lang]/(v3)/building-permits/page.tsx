import type { Metadata } from "next";
import { SH2, SimplePage } from "@/components/v3/simple";
import { JsonLd, breadcrumbSchema, itemListSchema } from "@/lib/seo/jsonld";
import { compactDollars } from "@/lib/data/fomo";
import { PERMIT_MIN_VALUE_CAD, PERMIT_WINDOW_MONTHS } from "@/lib/open-data/permits";
import {
  RECENT_DAYS,
  loadPermitCityStats,
  permitCitiesIn,
  permitCityPath,
  permitsIndexPath,
  type PermitCountry,
} from "@/lib/open-data/permit-pages";
import { getVisitorCountry } from "@/lib/visitor-geo.server";
import { parseCountryParam, provinceFirst } from "@/lib/visitor-geo";
import { getLang, setLangFrom } from "@/i18n/server";
import { localizePath } from "@/i18n/config";

// Live data: a `revalidate` page on the VPS keeps its empty build-time copy.
export const dynamic = "force-dynamic";

type SP = Promise<Record<string, string | undefined>>;

const minValue = compactDollars(PERMIT_MIN_VALUE_CAD);
const NAME: Record<PermitCountry, string> = { CA: "Canada", US: "the United States" };

/** Canada is the bare path; the US is its own ?country=us view (canonical to itself, so Google can list it). */
export async function generateMetadata({ searchParams }: { searchParams: SP }): Promise<Metadata> {
  const country = parseCountryParam((await searchParams).country) ?? "CA";
  const places = [...new Set(permitCitiesIn(country).map((c) => c.province))];
  return {
    title: `Building permits by city: who's building in ${country === "US" ? "the US" : "Canada"} (${minValue}+ projects)`,
    description: `Building permits of ${minValue} or more and the contractor companies behind them, city by city across ${places.join(", ")}. New permits of the last ${RECENT_DAYS} days counted. From each City's open data, updated weekly.`,
    alternates: { canonical: permitsIndexPath(country) },
  };
}

const day = (d: string | null) =>
  d ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-CA", { year: "numeric", month: "short", day: "numeric" }) : "—";

export default async function BuildingPermitsPage({ params, searchParams }: { params: Promise<object>; searchParams: SP }) {
  await setLangFrom(params);
  const lang = getLang();
  const L = (path: string) => localizePath(path, lang);
  const sp = await searchParams;
  // Country-first: the visitor's country (or ?country=), their own province/state first. Never both countries mixed.
  const visitor = await getVisitorCountry({ param: sp.country });
  const country: PermitCountry = visitor.country === "US" ? "US" : "CA";
  const other: PermitCountry = country === "US" ? "CA" : "US";
  const all = await loadPermitCityStats().catch(() => []);
  const cities = provinceFirst(all.filter((c) => c.country === country), visitor.province, (c) => c.province);
  const total = cities.reduce((a, c) => a + c.count, 0);
  const recent = cities.reduce((a, c) => a + c.recent, 0);
  const provinces = [...new Set(cities.map((c) => c.province))];
  const openHref = country === "US" ? "/rfps?country=us" : "/rfps?country=ca";
  let no = 0;

  return (
    <>
      <JsonLd data={breadcrumbSchema([{ name: "Home", path: "/" }, { name: "Building permits", path: permitsIndexPath(country) }])} />
      <JsonLd data={itemListSchema(`Building permits by city, ${NAME[country]}`, cities.map((c) => ({ name: `${c.city} building permits`, path: permitCityPath(c) })))} />
      <SimplePage
        lang={lang}
        current={null}
        group="company"
        crumbs={[]}
        tabs={false}
        aside={false}
        title={country === "US" ? "Who's building in the US, city by city" : "Who's building, city by city"}
        lead={`Every building permit of ${minValue} or more from the last ${PERMIT_WINDOW_MONTHS} months${total ? ` (${total.toLocaleString("en-CA")} so far${recent ? `, ${recent.toLocaleString("en-CA")} new in the last ${RECENT_DAYS} days` : ""})` : ""}, with the contractor company behind it. Pick a city to see who is pulling permits, for how much, and for what kind of work.`}
      >
        {provinces.map((province) => (
          <div key={province}>
            <SH2 no={++no} id={province.toLowerCase().replace(/\s+/g, "-")}>{province}</SH2>
            <div className="s-dtw">
              <table className="s-dt" data-list="permit-cities">
                <thead>
                  <tr>
                    <th scope="col">City</th>
                    <th scope="col" className="r">New ({RECENT_DAYS} days)</th>
                    <th scope="col" className="r">Permits</th>
                    <th scope="col" className="r">Declared value</th>
                    <th scope="col">Newest</th>
                  </tr>
                </thead>
                <tbody>
                  {cities
                    .filter((c) => c.province === province)
                    .map((c) => (
                      <tr key={c.slug}>
                        <td><a href={L(permitCityPath(c))}>{c.city} building permits</a></td>
                        <td className="r">{c.recent ? c.recent.toLocaleString("en-CA") : "—"}</td>
                        <td className="r">{c.count ? c.count.toLocaleString("en-CA") : "—"}</td>
                        <td className="r">{c.total ? compactDollars(c.total) : "—"}</td>
                        <td style={{ whiteSpace: "nowrap" }}>{day(c.newest)}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        ))}
        <p className="small muted">
          Only permits whose contractor is a company are listed, with the value declared on the permit
          {country === "US" ? " (in US dollars)" : ""}. No addresses or owners are shown. More cities are added as their open data allows.
        </p>
        <div className="g-cta">
          <h3 className="hd">The work before the permit is on the board</h3>
          <p>Open public bids and tenders{country === "CA" ? " and property-manager RFPs" : ""}, filtered to your trade. New ones every day.</p>
          <div className="acts">
            <a href={L(openHref)} className="btn mint lg">{country === "US" ? "See open bids" : "See open RFPs"}</a>
            <a href={L("/sign-up?role=trade")} className="lnk">Join free →</a>
          </div>
        </div>
        <div className="s-links">
          <a href={L(permitsIndexPath(other))}>Building permits in {NAME[other]} →</a>
        </div>
      </SimplePage>
    </>
  );
}
