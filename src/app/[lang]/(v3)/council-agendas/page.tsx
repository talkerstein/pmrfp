import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SH2, SimplePage } from "@/components/v3/simple";
import { JsonLd, breadcrumbSchema } from "@/lib/seo/jsonld";
import { PROVINCES } from "@/lib/data/province-hub";
import { AGENDA_PAGE_DAYS, AGENDA_ROWS_PER_PROVINCE, EMPTY_AGENDA_PAGE, isAgendaPageIndexable, loadAgendaPage } from "@/lib/agendas/store";
import { ESCRIBE_PORTALS } from "@/lib/agendas/escribe";
import { getLang, setLangFrom } from "@/i18n/server";
import { localizePath } from "@/i18n/config";

/**
 * Building and facility work on Canadian council agendas: roofs, boilers,
 * capital plans, tenders and new facilities, as each city titled the item,
 * with a link to the item in the city's own agenda. Canada only, province
 * first. Data: src/lib/agendas (written once Dev applies
 * deploy/vps/council-agendas.sql). With no rows the page is a 404, so nothing
 * thin or made-up is ever public.
 */

// Live data: a `revalidate` page on the VPS keeps its empty build-time copy.
export const dynamic = "force-dynamic";

const PATH = "/council-agendas";
const n = (x: number) => x.toLocaleString("en-CA");
const day = (d: string | null) =>
  d ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-CA", { year: "numeric", month: "short", day: "numeric" }) : "—";
const anchor = (province: string) => province.toLowerCase().replace(/\s+/g, "-");

const load = () => loadAgendaPage().catch(() => EMPTY_AGENDA_PAGE);

export async function generateMetadata(): Promise<Metadata> {
  const s = await load();
  return {
    title: "Building work on Canadian council agendas: roofs, capital plans, tenders",
    description: s.count
      ? `${n(s.count)} council agenda items about building and facility work in ${n(s.cities)} Canadian cities, ${n(s.upcoming)} of them at meetings still to come. Each links to the city's own agenda. Updated daily.`
      : "Council agenda items about building and facility work in Canadian cities, each linked to the city's own agenda. Updated daily.",
    alternates: { canonical: PATH },
    ...(isAgendaPageIndexable(s.count) ? {} : { robots: { index: false, follow: true } }),
  };
}

export default async function CouncilAgendasPage({ params }: { params: Promise<{ lang: string }> }) {
  await setLangFrom(params);
  const lang = getLang();
  const L = (path: string) => localizePath(path, lang);
  const s = await load();
  if (!s.count) notFound();
  const today = new Date().toISOString().slice(0, 10);
  const hubOf = (province: string) => Object.values(PROVINCES).find((p) => p.name === province);
  let no = 0;

  return (
    <>
      <JsonLd
        data={breadcrumbSchema([
          { name: "Home", path: "/" },
          { name: "Council agendas", path: PATH },
        ])}
      />
      <SimplePage
        lang={lang}
        current={null}
        group="company"
        crumbs={[]}
        tabs={false}
        aside={false}
        title="Building work on council agendas"
        lead={`Before a city tenders a new roof, a boiler or a fire station, the work goes to council. ${n(s.count)} agenda items about building and facility work from the last ${AGENDA_PAGE_DAYS} days and the weeks ahead, in ${n(s.cities)} Canadian cities, each linked to the city's own agenda.`}
      >
        <div className="s-facts">
          <div><div className="k">Items still to be heard</div><div className="v" data-stat="upcoming">{n(s.upcoming)}</div></div>
          <div><div className="k">Items ({AGENDA_PAGE_DAYS} days)</div><div className="v" data-stat="items">{n(s.count)}</div></div>
          <div><div className="k">Cities</div><div className="v">{n(s.cities)}</div></div>
          <div><div className="k">Latest meeting</div><div className="v">{day(s.newest)}</div></div>
        </div>

        {s.topics.length > 1 && (
          <p className="small muted" data-list="topics">
            By kind of work: {s.topics.map((t) => `${t.topic} ${n(t.count)}`).join(", ")}.
          </p>
        )}

        {s.provinces.map((p) => {
          const hub = hubOf(p.province);
          return (
            <div key={p.province}>
              <SH2 no={++no} id={anchor(p.province)}>{p.province}</SH2>
              <div className="s-dtw">
                <table className="s-dt" data-list="agenda-items">
                  <thead>
                    <tr>
                      <th scope="col">Meeting</th>
                      <th scope="col">Agenda item</th>
                    </tr>
                  </thead>
                  <tbody>
                    {/* Two columns so the item itself fits a 375 px phone without sideways scrolling (checked Dec 9 with real rows). */}
                    {p.rows.map((r) => (
                      <tr key={r.item_url}>
                        <td style={{ whiteSpace: "nowrap" }}>
                          <a href={r.item_url} target="_blank" rel="noopener">
                            {day(r.meeting_date)}
                          </a>
                          {r.meeting_date >= today && <div className="small muted">upcoming</div>}
                        </td>
                        <td style={{ minWidth: 170 }}>
                          {r.subject}
                          <div className="small muted">
                            {r.city} · {r.meeting_name} · {r.topic}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {p.count > AGENDA_ROWS_PER_PROVINCE && (
                <p className="small muted">The {AGENDA_ROWS_PER_PROVINCE} newest of {n(p.count)} items in {p.province}.</p>
              )}
              <p className="small">
                <a href={L(hub ? `/${hub.slug}` : "/rfps?country=ca")}>Open tenders in {hub ? p.province : "Canada"} →</a>
              </p>
            </div>
          );
        })}

        <SH2 no={++no} id="how">How to use this</SH2>
        <p>
          A council item is early: a capital plan or a facility strategy comes months before the tender, an approval to tender comes weeks before.
          Each date links to the item in the city&apos;s agenda, where the staff report usually sets out the scope, the budget and the timing. Watch
          for the tender itself on the city&apos;s bid site.
        </p>

        <div className="g-cta">
          <h3 className="hd">Get the tender when it opens</h3>
          <p>Public tenders and property-manager RFPs in your trade and area, in one feed.</p>
          <div className="acts">
            <a href={L("/rfps?country=ca")} className="btn mint lg">
              Open Canadian RFPs
            </a>
            <a href={L("/sign-up?role=trade")} className="lnk">
              Join free →
            </a>
          </div>
        </div>

        <p className="small muted" data-credit="agenda-source">
          Source: each city&apos;s public council meeting portal ({ESCRIBE_PORTALS.map((p) => p.city).join(", ")}). Only items about building or
          facility work are listed, by their title on the agenda; the agenda itself is the official record. Updated daily.
        </p>

        <div className="s-links">
          <a href={L("/major-projects")}>Major projects →</a>
          <a href={L("/building-permits")}>Building permits by city →</a>
          <a href={L("/contract-winners")}>Public contract winners →</a>
        </div>
      </SimplePage>
    </>
  );
}
