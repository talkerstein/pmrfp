import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SH2, SimplePage } from "@/components/v3/simple";
import { TorontoAttribution } from "@/components/public/toronto-attribution";
import { JsonLd, breadcrumbSchema } from "@/lib/seo/jsonld";
import { getTorontoSupplier, isTorontoSupplierIndexable } from "@/lib/data/toronto-awards";
import { torontoSupplierTrades } from "@/lib/tenders/toronto-trades";
import { BidAlertBox } from "@/components/growth/bid-alert-box";
import { compactDollars } from "@/lib/data/fomo";
import { signUpHrefForPlan } from "@/lib/billing/plan-intent";
import { PRICING } from "@/lib/site";
import { getLang, setLangFrom } from "@/i18n/server";
import { localizePath } from "@/i18n/config";

// Live data: a `revalidate` page on the VPS keeps its empty build-time copy.
export const dynamic = "force-dynamic";

const money = (n: number) => `$${Math.round(n).toLocaleString("en-CA")}`;
const day = (d: string | null) =>
  d ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-CA", { year: "numeric", month: "short", day: "numeric" }) : "—";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const s = await getTorontoSupplier(slug);
  if (!s) return { title: "Supplier not found" };
  const value = s.total ? ` (${compactDollars(s.total)})` : "";
  const years = s.first && s.latest ? ` ${s.first.slice(0, 4)}–${s.latest.slice(0, 4)}` : "";
  return {
    title: `${s.name}: City of Toronto contracts${value}`,
    description: `${s.name} won ${s.count} City of Toronto contract${s.count === 1 ? "" : "s"}${years}${
      s.total ? ` worth ${money(s.total)}` : ""
    }${s.topDivision ? `, mostly for ${s.topDivision}` : ""}. Award amounts, divisions and descriptions from TOBids open data.`,
    alternates: { canonical: `/toronto-contracts/${s.slug}` },
    // Same predicate the sitemap filters on (torontoContractSlugsForSitemap).
    ...(isTorontoSupplierIndexable(s) ? {} : { robots: { index: false, follow: true } }),
  };
}

export default async function TorontoSupplierPage({ params }: { params: Promise<{ slug: string }> }) {
  await setLangFrom(params);
  const lang = getLang();
  const L = (path: string) => localizePath(path, lang);
  const { slug } = await params;
  const s = await getTorontoSupplier(slug);
  if (!s) notFound();
  // Over all awards, not the 25 listed. Awards with no amount, or several, are left out of the average, and it says so.
  const average = s.valuedCount > 1 ? s.valuedTotal / s.valuedCount : null;
  const years = s.first && s.latest && s.first.slice(0, 4) !== s.latest.slice(0, 4) ? `, ${s.first.slice(0, 4)} to ${s.latest.slice(0, 4)}` : "";
  const lead = `${s.count} award${s.count === 1 ? "" : "s"} from the City of Toronto${years}${
    s.divisionCount ? `, across ${s.divisionCount} division${s.divisionCount === 1 ? "" : "s"}` : ""
  }.`;
  let no = 0;

  return (
    <>
      <JsonLd
        data={breadcrumbSchema([
          { name: "Home", path: "/" },
          { name: "Ontario", path: "/ontario" },
          { name: "Toronto contract awards", path: "/toronto-contracts" },
          { name: s.name, path: `/toronto-contracts/${s.slug}` },
        ])}
      />
      <SimplePage
        lang={lang}
        current={null}
        group="company"
        crumbs={[
          { label: "Contract winners", href: "/contract-winners" },
          { label: "City of Toronto", href: "/toronto-contracts" },
        ]}
        tabs={false}
        aside={false}
        title={s.name}
        lead={lead}
      >
        <div className="s-facts">
          <div><div className="k">Awards</div><div className="v" data-stat="awards">{s.count.toLocaleString("en-CA")}</div></div>
          <div><div className="k">Total awarded</div><div className="v">{s.total ? compactDollars(s.total) : "Not disclosed"}</div></div>
          <div><div className="k">Most recent</div><div className="v">{day(s.latest)}</div></div>
        </div>
        {s.largest && (
          <p className="small muted">
            {[
              `Largest published amount: ${compactDollars(s.largest)}`,
              average ? `Average of ${s.valuedCount.toLocaleString("en-CA")} awards with one published amount: ${compactDollars(average)}` : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        )}

        <SH2 no={++no} id="awards">
          {s.awards.length < s.count ? `The ${s.awards.length} most recent of ${s.count} awards` : `Published awards to ${s.name}`}
        </SH2>
        <div className="s-dtw">
          <table className="s-dt" data-list="awards">
            <thead>
              <tr>
                <th scope="col">Award</th>
                <th scope="col">Division</th>
                <th scope="col">Date</th>
                <th scope="col" className="r">Value</th>
              </tr>
            </thead>
            <tbody>
              {s.awards.map((a, i) => (
                <tr key={`${a.doc}-${i}`}>
                  <td>
                    {a.description || "No description published."}
                    <span className="sub">
                      {[
                        a.type ? `${a.type}${a.doc ? ` ${a.doc}` : ""}` : a.doc || null,
                        a.category || null,
                        a.wards > 0 ? (a.wards >= 25 ? "City-wide" : `${a.wards} ward${a.wards === 1 ? "" : "s"}`) : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </td>
                  <td>{a.division || "City of Toronto"}</td>
                  <td style={{ whiteSpace: "nowrap" }}>{day(a.date)}</td>
                  {a.lines.length > 1 ? (
                    // The City lists several amounts for this supplier on one award (lots or sites). Each is shown as
                    // stated; they are not added into a figure the record doesn't give.
                    <td className="r" data-lines={a.lines.length}>
                      {a.lines.map((v, j) => (
                        <span key={j} style={{ display: "block" }}>{money(v)}</span>
                      ))}
                      <span className="sub">{a.lines.length} line items</span>
                    </td>
                  ) : (
                    <td className="r">{a.amount ? money(a.amount) : "Not disclosed"}</td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="small">
          <a
            className="ext"
            href="https://www.toronto.ca/business-economy/doing-business-with-the-city/searching-bidding-on-city-contracts/toronto-bids-portal/"
            target="_blank"
            rel="noopener noreferrer"
          >
            Verify on Toronto Open Data ↗
          </a>
        </p>

        {s.divisions.length > 0 && (
          <>
            <SH2 no={++no} id="divisions">Divisions served</SH2>
            {s.divisionCount > s.divisions.length && (
              <p className="small muted">The {s.divisions.length} with the most awards, out of {s.divisionCount}.</p>
            )}
            <div className="s-dtw">
              <table className="s-dt" data-list="divisions">
                <thead>
                  <tr>
                    <th scope="col">Division</th>
                    <th scope="col" className="r">Awards</th>
                    <th scope="col" className="r">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {s.divisions.map((d) => (
                    <tr key={d.name}>
                      <td>{d.name}</td>
                      <td className="r">{d.count.toLocaleString("en-CA")}</td>
                      <td className="r">{d.total ? compactDollars(d.total) : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        <SH2 no={++no} id="open">Bid on the next one</SH2>
        <div className="g-cta">
          <h3 className="hd">Open Ontario tenders and property-manager RFPs</h3>
          <p>Filtered to your trade, in one feed.</p>
          <div className="acts">
            <a href={L("/ontario")} className="btn mint lg">Open Ontario RFPs</a>
            <a href={L(signUpHrefForPlan("pro", "monthly"))} className="lnk">Get alerts with Pro (${PRICING.proMonthly}/mo) →</a>
          </div>
        </div>

        {/* Free, one field: strangers land here from Google looking up a company. */}
        <BidAlertBox source="supplier" province="Ontario" trades={torontoSupplierTrades(s.name, s.awards)} />

        <div className="s-block" data-panel="claim">
          <h2>Is this your company?</h2>
          <p>Add a free profile so property managers can find you alongside your public contract record.</p>
          <p className="s-links" style={{ marginTop: 14, paddingTop: 0, border: 0 }}>
            <a href={L("/sign-up?role=trade")}>Claim a free profile →</a>
          </p>
        </div>

        <div className="v3-tw" style={{ marginTop: 32 }}>
          <TorontoAttribution />
        </div>

        <div className="s-links">
          <a href={L("/toronto-contracts")}>All City of Toronto suppliers →</a>
          <a href={L("/contract-winners")}>Contract winners across Canada →</a>
        </div>
      </SimplePage>
    </>
  );
}
