import type { Metadata } from "next";
import { SH2, SimplePage } from "@/components/v3/simple";
import { TorontoAttribution } from "@/components/public/toronto-attribution";
import { JsonLd, breadcrumbSchema, faqSchema } from "@/lib/seo/jsonld";
import { getProvinceHub, torontoRepeatWinners, type ProvinceDef, type ProvinceHubData } from "@/lib/data/province-hub";
import { getTorontoIndexSafe, type TorontoIndex } from "@/lib/data/toronto-awards";
import { compactDollars } from "@/lib/data/fomo";
import { signUpHrefForPlan } from "@/lib/billing/plan-intent";
import { PRICING, SITE } from "@/lib/site";
import { getLang } from "@/i18n/server";
import { localizePath } from "@/i18n/config";

const day = (d: string | null) =>
  d ? new Date(`${d.slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-CA", { year: "numeric", month: "short", day: "numeric" }) : "—";
const n = (x: number) => x.toLocaleString("en-CA");

/** Open RFPs listed on the hub; the rest are one click away on the board. */
const OPEN_SHOWN = 9;

async function load(def: ProvinceDef): Promise<{ hub: ProvinceHubData; toronto: TorontoIndex | null }> {
  const [hub, toronto] = await Promise.all([
    getProvinceHub(def),
    def.torontoAwards ? getTorontoIndexSafe() : Promise.resolve(null),
  ]);
  return { hub, toronto };
}

export function provinceTitle(def: ProvinceDef) {
  return `${def.name} commercial property RFPs & public tenders (live)`;
}

export async function provinceMetadata(def: ProvinceDef): Promise<Metadata> {
  const { hub } = await load(def);
  const trades = hub.trades.slice(0, 3).map((t) => t.name.toLowerCase()).join(", ");
  return {
    title: provinceTitle(def),
    description: `${hub.open.length} open ${def.name} RFPs and public tenders for commercial property work${
      trades ? ` (${trades} and more)` : ""
    }, plus who won past contracts and ${hub.places.length} cities and regions. Updated daily.`,
    alternates: { canonical: `/${def.slug}` },
  };
}

function faqs(def: ProvinceDef, hub: ProvinceHubData, toronto: TorontoIndex | null) {
  const topTrades = hub.trades.slice(0, 3).map((t) => t.name.toLowerCase());
  const topPlaces = hub.places.filter((p) => p.total > 0).slice(0, 3).map((p) => p.name);
  const qa = [
    {
      q: `How many commercial property RFPs are open in ${def.name} right now?`,
      a: `${SITE.name} lists ${hub.open.length} open ${def.name} RFP${hub.open.length === 1 ? "" : "s"} and public tender${hub.open.length === 1 ? "" : "s"} today${
        topTrades.length ? `, most often for ${topTrades.join(", ")}` : ""
      }. The list refreshes daily from public tender feeds and property managers who post on ${SITE.name}.`,
    },
    {
      q: `Where do ${def.name} public tenders come from?`,
      a: hub.sources.length
        ? `The ${def.name} listings here come from public notices published by ${hub.sources.slice(0, 4).map((s) => s.name).join(", ")}${
            hub.sources.length > 4 ? " and others" : ""
          }. Property managers can also post directly. Each public tender links to the official notice so you bid through the buyer's own process.`
        : `Listings come from public tender feeds and from property managers who post directly. Each public tender links to the official notice so you bid through the buyer's own process.`,
    },
    {
      q: `Which ${def.name} cities have the most tenders?`,
      a: topPlaces.length
        ? `${topPlaces.join(", ")} currently have the most open and recent tenders on ${SITE.name}. Each city page lists its open RFPs, past awards and local trades.`
        : `City pages fill in as tenders import; browse every ${def.name} region from this page.`,
    },
    {
      q: `Can I see who won past ${def.name} contracts?`,
      a: toronto && toronto.suppliers.length
        ? `Yes. ${SITE.name} shows past award notices with the winner, and the amount where the buyer publishes it. That includes ${toronto.rows.toLocaleString("en-CA")} City of Toronto contract awards from Toronto Open Data, grouped by supplier.`
        : `Yes. Where buyers publish award notices, ${SITE.name} shows the winner and amount, and companies with repeat wins get their own contract-winner page.`,
    },
    {
      q: `Is ${SITE.name} run by the ${def.government}?`,
      a: `No. ${SITE.name} is an independent service and is not affiliated with or endorsed by the ${def.government} or any municipality. Always confirm details and submit bids through the official tender documents.`,
    },
  ];
  return qa;
}

/**
 * Province / state hub (/ontario, /alberta) on the simple-page template of the
 * new site: facts, open RFPs, trades, places, recent awards, repeat winners,
 * sources and an FAQ. Every number is computed from the live board, except the
 * City of Toronto tables, which come from the City's own award data.
 */
export async function ProvinceHub({ def }: { def: ProvinceDef }) {
  const lang = getLang();
  const L = (path: string) => localizePath(path, lang);
  const { hub, toronto } = await load(def);
  const qa = faqs(def, hub, toronto);
  const torontoTop = torontoRepeatWinners(toronto?.suppliers ?? [], hub.winners);
  const torontoRecent = toronto?.recent.slice(0, 8) ?? [];
  const boardHref = `/rfps?region=${def.slug}`;
  let no = 0;

  return (
    <>
      <JsonLd
        data={breadcrumbSchema([
          { name: "Home", path: "/" },
          { name: "Regions", path: "/regions" },
          { name: def.name, path: `/${def.slug}` },
        ])}
      />
      <JsonLd data={faqSchema(qa)} />
      <SimplePage
        lang={lang}
        current={null}
        group="company"
        crumbs={[{ label: "Regions", href: "/regions" }]}
        tabs={false}
        aside={false}
        title={provinceTitle(def)}
        lead={`Open public tenders across ${def.name}, ${def.country}, plus private RFPs when property managers post them, and who has been winning the work. Updated daily.`}
        heroImage={def.heroImage ? { src: def.heroImage, alt: "" } : null}
      >
        <div className="s-facts">
          <div><div className="k">Open now</div><div className="v" data-stat="open">{n(hub.open.length)}</div></div>
          <div><div className="k">Past awards</div><div className="v">{n(hub.past.length)}</div></div>
          <div><div className="k">Sources listed</div><div className="v">{n(hub.sources.length)}</div></div>
        </div>
        <div className="g-acts">
          <a href={L(boardHref)} className="btn mint lg">Browse {def.name} RFPs</a>
          <a href={L(signUpHrefForPlan("pro", "monthly"))}>Get {def.name} alerts (${PRICING.proMonthly}/mo) →</a>
        </div>

        <SH2 no={++no} id="open">
          {hub.open.length ? `${n(hub.open.length)} open ${def.name} RFPs and tenders` : `No open ${def.name} tenders this minute`}
        </SH2>
        {hub.open.length > 0 ? (
          <ul className="s-table" data-list="open">
            {hub.open.slice(0, OPEN_SHOWN).map((r) => (
              <li key={r.slug}>
                <span className="code" aria-hidden>{r.deadline ? Number(r.deadline.slice(8, 10)) : "—"}</span>
                <span>
                  <a className="nm" href={L(`/rfps/${r.slug}`)}>{r.title}</a>
                  {(r.city || r.regionName || r.categories[0]) && (
                    <span className="wt">{[r.city ?? r.regionName, r.categories[0]].filter(Boolean).join(" · ")}</span>
                  )}
                  <span className="lic">{r.deadline ? `Closes ${day(r.deadline)}` : "No closing date published"}</span>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">New tenders import daily. Set an alert to hear about the next one first.</p>
        )}
        {hub.open.length > OPEN_SHOWN && (
          <p className="small"><a href={L(boardHref)}>See all {n(hub.open.length)} →</a></p>
        )}

        {hub.trades.length > 0 && (
          <>
            <SH2 no={++no} id="trades">Top trades in {def.name}</SH2>
            <div className="s-dtw">
              <table className="s-dt" data-list="trades">
                <thead>
                  <tr>
                    <th scope="col">Trade</th>
                    <th scope="col" className="r">Open</th>
                    <th scope="col" className="r">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {hub.trades.map((t) => (
                    <tr key={t.slug}>
                      <td><a href={L(t.href)}>{t.name}</a></td>
                      <td className="r">{n(t.open)}</td>
                      <td className="r">{n(t.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {hub.places.length > 0 && (
          <>
            <SH2 no={++no} id="places">{n(hub.places.length)} cities & regions</SH2>
            <ul className="s-chips" data-list="places">
              {hub.places.slice(0, 30).map((p) => (
                <li key={p.slug}>
                  <a href={L(`/regions/${p.slug}`)}>
                    {p.name}
                    {p.open > 0 && <span className="c on">{n(p.open)} open</span>}
                  </a>
                </li>
              ))}
            </ul>
          </>
        )}

        {hub.tradeCity.length > 0 && (
          <>
            <SH2 no={++no} id="trade-city">Trade × city pages</SH2>
            <ul className="s-chips" data-list="trade-city">
              {hub.tradeCity.map((c) => (
                <li key={c.href}>
                  <a href={L(c.href)}>
                    {c.trade} in {c.place}
                    <span className="c">{n(c.count)}</span>
                  </a>
                </li>
              ))}
            </ul>
          </>
        )}

        {(hub.awards.length > 0 || torontoRecent.length > 0) && (
          <>
            <SH2 no={++no} id="awards">Who won {def.name} work lately</SH2>
            {torontoRecent.length > 0 && (
              <>
                <SH2 sm>City of Toronto</SH2>
                <div className="s-dtw">
                  <table className="s-dt" data-list="toronto-awards">
                    <thead>
                      <tr>
                        <th scope="col">Supplier</th>
                        <th scope="col" className="r">Value</th>
                      </tr>
                    </thead>
                    <tbody>
                      {torontoRecent.map((a, i) => (
                        <tr key={`${a.doc}-${i}`}>
                          <td>
                            <a href={L(`/toronto-contracts/${a.slug}`)}>{a.supplier}</a>
                            <span className="sub">{[a.description, a.division, day(a.date)].filter(Boolean).join(" · ")}</span>
                          </td>
                          <td className="r">{a.amount ? compactDollars(a.amount) : "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {toronto && (
                  <p className="small"><a href={L("/toronto-contracts")}>All {n(toronto.suppliers.length)} Toronto suppliers →</a></p>
                )}
              </>
            )}
            {hub.awards.length > 0 && (
              <>
                <SH2 sm>Public award notices on {SITE.name}</SH2>
                <div className="s-dtw">
                  <table className="s-dt" data-list="awards">
                    <thead>
                      <tr>
                        <th scope="col">Winner</th>
                        <th scope="col" className="r">Value</th>
                      </tr>
                    </thead>
                    <tbody>
                      {hub.awards.map((a) => (
                        <tr key={a.slug}>
                          <td>
                            {a.winner}
                            <span className="sub">
                              <a href={L(`/rfps/${a.slug}`)}>{a.title}</a> · {day(a.date)}
                            </span>
                          </td>
                          <td className="r">{a.amount ? compactDollars(a.amount) : "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </>
        )}

        {(hub.winners.length > 0 || torontoTop.length > 0) && (
          <>
            <SH2 no={++no} id="winners">Repeat winners</SH2>
            {hub.winners.length > 0 && (
              <>
                <p className="small muted">
                  Companies with two or more {def.name} awards on {SITE.name}. Wins and totals count {def.name} awards only
                  {hub.winnersPeriod && `, dated ${day(hub.winnersPeriod.from)} to ${day(hub.winnersPeriod.to)}`}.
                </p>
                <div className="s-dtw">
                  <table className="s-dt" data-list="winners">
                    <thead>
                      <tr>
                        <th scope="col">Company</th>
                        <th scope="col" className="r">Wins</th>
                        <th scope="col" className="r">Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {hub.winners.map((w) => (
                        <tr key={w.slug}>
                          <td><a href={L(`/contract-winners/${w.slug}`)}>{w.name}</a></td>
                          <td className="r">{n(w.count)}</td>
                          <td className="r">{w.total ? compactDollars(w.total) : "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
            {torontoTop.length > 0 && (
              <>
                <SH2 sm>City of Toronto records</SH2>
                <p className="small muted">
                  From the City&apos;s own award data, which covers different dates. Each company&apos;s first and last award are shown.
                  {hub.winners.length > 0 && " Companies listed above are not repeated here."}
                </p>
                <div className="s-dtw">
                  <table className="s-dt" data-list="toronto-winners">
                    <thead>
                      <tr>
                        <th scope="col">Company</th>
                        <th scope="col" className="r">Wins</th>
                        <th scope="col" className="r">Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {torontoTop.map((s) => (
                        <tr key={s.slug}>
                          <td>
                            <a href={L(`/toronto-contracts/${s.slug}`)}>{s.name}</a>
                            {s.first && s.latest && <span className="sub">{day(s.first)} to {day(s.latest)}</span>}
                          </td>
                          <td className="r">{n(s.count)}</td>
                          <td className="r">{s.total ? compactDollars(s.total) : "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </>
        )}

        {hub.sources.length > 0 && (
          <>
            <SH2 no={++no} id="sources">Sources with {def.name} listings</SH2>
            <div className="s-dtw">
              <table className="s-dt" data-list="sources">
                <thead>
                  <tr>
                    <th scope="col">Source</th>
                    <th scope="col" className="r">Listings</th>
                  </tr>
                </thead>
                <tbody>
                  {hub.sources.map((s) => (
                    <tr key={s.name}>
                      <td>{s.name}</td>
                      <td className="r">{n(s.count)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        <SH2 no={++no} id="faq">{def.name} tenders, answered</SH2>
        {qa.map((f) => (
          <div key={f.q} className="s-block">
            <h3>{f.q}</h3>
            <p>{f.a}</p>
          </div>
        ))}

        <p className="small muted" style={{ marginTop: 32 }}>
          {SITE.name} is an independent service, not affiliated with the {def.government}.
        </p>
        {toronto && toronto.rows > 0 && (
          <div className="v3-tw" style={{ marginTop: 12 }}>
            <TorontoAttribution />
          </div>
        )}

        <div className="s-links">
          <a href={L("/regions")}>All regions →</a>
          <a href={L("/contract-winners")}>Contract winners →</a>
          {def.torontoAwards && <a href={L("/toronto-contracts")}>City of Toronto awards →</a>}
        </div>
      </SimplePage>
    </>
  );
}
