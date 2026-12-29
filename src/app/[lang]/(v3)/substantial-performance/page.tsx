import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SH2, SimplePage } from "@/components/v3/simple";
import { BidAlertBox } from "@/components/growth/bid-alert-box";
import { JsonLd, breadcrumbSchema } from "@/lib/seo/jsonld";
import { PROVINCES } from "@/lib/data/province-hub";
import { CSP_LATEST_ROWS, CSP_PAGE_DAYS, CSP_RECENT_DAYS, EMPTY_CSP_PAGE, isCspPageIndexable, loadCspPage } from "@/lib/csp/store";
import { OCN_HOST, OCN_NAME } from "@/lib/csp/ocn";
import { getLang, setLangFrom } from "@/i18n/server";
import { localizePath } from "@/i18n/config";

/**
 * Ontario completion notices (Certificates of Substantial Performance, Form 9):
 * the buildings just handed over in Ontario, their owners and general
 * contractors. Data: src/lib/csp (off until the publisher agrees and Dev
 * applies deploy/vps/csp-notices.sql). With no rows the page is a 404, so
 * nothing thin or made-up is ever public.
 */

// Live data: a `revalidate` page on the VPS keeps its empty build-time copy.
export const dynamic = "force-dynamic";

const PATH = "/substantial-performance";
const TOP_CITIES = 15;
const n = (x: number) => x.toLocaleString("en-CA");
const day = (d: string | null) =>
  d ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-CA", { year: "numeric", month: "short", day: "numeric" }) : "—";

const load = () => loadCspPage().catch(() => EMPTY_CSP_PAGE);

export async function generateMetadata(): Promise<Metadata> {
  const s = await load();
  return {
    title: "Ontario certificates of substantial performance: buildings just completed",
    description: s.count
      ? `${n(s.count)} certificates of substantial performance published in Ontario in the last ${CSP_PAGE_DAYS} days, ${n(s.recent)} of them this week: the building, its owner and the general contractor. Updated daily.`
      : "Certificates of substantial performance published in Ontario: the building, its owner and the general contractor. Updated daily.",
    alternates: { canonical: PATH },
    ...(isCspPageIndexable(s.count) ? {} : { robots: { index: false, follow: true } }),
  };
}

export default async function SubstantialPerformancePage({ params }: { params: Promise<{ lang: string }> }) {
  await setLangFrom(params);
  const lang = getLang();
  const L = (path: string) => localizePath(path, lang);
  const s = await load();
  if (!s.count) notFound();
  const hub = Object.values(PROVINCES).find((p) => p.name === "Ontario");
  let no = 0;

  return (
    <>
      <JsonLd
        data={breadcrumbSchema([
          { name: "Home", path: "/" },
          { name: "Ontario completion notices", path: PATH },
        ])}
      />
      <SimplePage
        lang={lang}
        current={null}
        group="company"
        crumbs={[{ label: "Ontario", href: hub ? `/${hub.slug}` : undefined }]}
        tabs={false}
        aside={false}
        title="Ontario buildings just completed"
        lead={`${n(s.count)} certificates of substantial performance published in Ontario in the last ${CSP_PAGE_DAYS} days. Each one means a general contractor has handed a building to its owner, and the owner now needs the people who will look after it.`}
      >
        <div className="s-facts">
          <div><div className="k">New ({CSP_RECENT_DAYS} days)</div><div className="v" data-stat="recent">{n(s.recent)}</div></div>
          <div><div className="k">Notices ({CSP_PAGE_DAYS} days)</div><div className="v" data-stat="notices">{n(s.count)}</div></div>
          <div><div className="k">Cities</div><div className="v">{n(s.cities.length)}</div></div>
          <div><div className="k">Newest</div><div className="v">{day(s.newest)}</div></div>
        </div>

        <SH2 no={++no} id="latest">{s.count > CSP_LATEST_ROWS ? `The ${CSP_LATEST_ROWS} newest notices` : "Every notice on record"}</SH2>
        <div className="s-dtw">
          <table className="s-dt" data-list="csp-notices">
            <thead>
              <tr>
                <th scope="col">Published</th>
                <th scope="col">Building</th>
                <th scope="col">Owner</th>
                <th scope="col">General contractor</th>
              </tr>
            </thead>
            <tbody>
              {s.latest.map((r) => (
                <tr key={r.notice_url}>
                  <td style={{ whiteSpace: "nowrap" }}>
                    <a href={r.notice_url} target="_blank" rel="noopener">
                      {day(r.published_on)}
                    </a>
                  </td>
                  {/* A floor under the text columns: on a phone the table scrolls sideways instead of wrapping each cell to one word a line. */}
                  <td style={{ minWidth: 170 }}>{r.premises ?? r.city ?? ""}</td>
                  <td style={{ minWidth: 170 }}>{r.owner}</td>
                  <td style={{ minWidth: 150 }}>{r.contractor ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="small muted">
          Each date links to the notice as published. Only notices whose owner is a company, a condominium corporation or a public body are listed,
          and a contractor is named only when it is a company. A blank contractor means the notice named a person.
        </p>

        {s.cities.length > 1 && (
          <>
            <SH2 no={++no} id="cities">Where buildings were completed</SH2>
            <div className="s-dtw">
              <table className="s-dt" data-list="cities">
                <thead>
                  <tr>
                    <th scope="col">City</th>
                    <th scope="col" className="r">Notices</th>
                    <th scope="col">Newest</th>
                  </tr>
                </thead>
                <tbody>
                  {s.cities.slice(0, TOP_CITIES).map((c) => (
                    <tr key={c.city}>
                      <td>{c.city}</td>
                      <td className="r">{n(c.count)}</td>
                      <td style={{ whiteSpace: "nowrap" }}>{day(c.newest)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        <SH2 no={++no} id="liens">If you worked on one of these jobs</SH2>
        <p>
          Under Ontario&apos;s Construction Act, lien rights run out 60 days after the earliest of a few dates, and publication of the certificate is
          one of them. So the publication date above is the latest your 60 days can start, not your deadline. Check your own dates with a
          construction lawyer.
        </p>

        <SH2 no={++no} id="open">Bid on the upkeep</SH2>
        <div className="g-cta">
          <h3 className="hd">Open tenders and property-manager RFPs in Ontario</h3>
          <p>Cleaning, snow, landscaping, security and maintenance work, filtered to your trade, in one feed.</p>
          <div className="acts">
            <a href={L(hub ? `/${hub.slug}` : "/rfps")} className="btn mint lg">
              Open Ontario RFPs
            </a>
            <a href={L("/sign-up?role=trade")} className="lnk">
              Join free →
            </a>
          </div>
        </div>

        <BidAlertBox source="trade" province="Ontario" />

        <p className="small muted" data-credit="csp-source">
          Source: certificates published in{" "}
          <a href={`${OCN_HOST}/forms`} target="_blank" rel="noopener">
            {OCN_NAME}
          </a>
          , a construction trade newspaper under the Construction Act. Each row links to the notice as published. Updated daily. Need to publish a
          certificate?{" "}
          <a href={`${OCN_HOST}/certificates/publish-a-certificate/`} target="_blank" rel="noopener">
            {OCN_NAME} publishes them
          </a>
          .
        </p>

        <div className="s-links">
          <a href={L("/building-permits")}>Building permits by city →</a>
          <a href={L("/contract-winners")}>Public contract winners →</a>
        </div>
      </SimplePage>
    </>
  );
}
