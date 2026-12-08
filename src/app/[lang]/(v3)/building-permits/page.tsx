import type { Metadata } from "next";
import { SH2, SimplePage } from "@/components/v3/simple";
import { JsonLd, breadcrumbSchema, itemListSchema } from "@/lib/seo/jsonld";
import { compactDollars } from "@/lib/data/fomo";
import { PERMIT_MIN_VALUE_CAD, PERMIT_WINDOW_MONTHS } from "@/lib/open-data/permits";
import { PERMITS_PATH, loadPermitCityStats, permitCityPath } from "@/lib/open-data/permit-pages";
import { getLang, setLangFrom } from "@/i18n/server";
import { localizePath } from "@/i18n/config";

// Live data: a `revalidate` page on the VPS keeps its empty build-time copy.
export const dynamic = "force-dynamic";

const minValue = compactDollars(PERMIT_MIN_VALUE_CAD);

export const metadata: Metadata = {
  title: `Building permits by city: who's building in Canada (${minValue}+ projects)`,
  description: `Building permits of ${minValue} or more and the contractor companies behind them, city by city across British Columbia, Alberta and Ontario. From each City's open data, updated weekly.`,
  alternates: { canonical: PERMITS_PATH },
};

const day = (d: string | null) =>
  d ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-CA", { year: "numeric", month: "short", day: "numeric" }) : "—";

export default async function BuildingPermitsPage({ params }: { params: Promise<object> }) {
  await setLangFrom(params);
  const lang = getLang();
  const L = (path: string) => localizePath(path, lang);
  const cities = await loadPermitCityStats().catch(() => []);
  const total = cities.reduce((a, c) => a + c.count, 0);
  const provinces = [...new Set(cities.map((c) => c.province))];
  let no = 0;

  return (
    <>
      <JsonLd data={breadcrumbSchema([{ name: "Home", path: "/" }, { name: "Building permits", path: PERMITS_PATH }])} />
      <JsonLd data={itemListSchema("Building permits by city", cities.map((c) => ({ name: `${c.city} building permits`, path: permitCityPath(c) })))} />
      <SimplePage
        lang={lang}
        current={null}
        group="company"
        crumbs={[]}
        tabs={false}
        aside={false}
        title="Who's building, city by city"
        lead={`Every building permit of ${minValue} or more from the last ${PERMIT_WINDOW_MONTHS} months${total ? ` (${total.toLocaleString("en-CA")} so far)` : ""}, with the contractor company behind it. Pick a city to see who is pulling permits, for how much, and for what kind of work.`}
      >
        {provinces.map((province) => (
          <div key={province}>
            <SH2 no={++no} id={province.toLowerCase().replace(/\s+/g, "-")}>{province}</SH2>
            <div className="s-dtw">
              <table className="s-dt" data-list="permit-cities">
                <thead>
                  <tr>
                    <th scope="col">City</th>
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
          Only permits whose contractor is a company are listed, with the value declared on the permit. No addresses or owners are shown. More
          cities are added as their open data allows.
        </p>
        <div className="g-cta">
          <h3 className="hd">The work before the permit is on the board</h3>
          <p>Open public tenders and property-manager RFPs, filtered to your trade.</p>
          <div className="acts">
            <a href={L("/rfps")} className="btn mint lg">See open RFPs</a>
            <a href={L("/sign-up?role=trade")} className="lnk">Join free →</a>
          </div>
        </div>
      </SimplePage>
    </>
  );
}
