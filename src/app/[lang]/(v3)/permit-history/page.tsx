import type { Metadata } from "next";
import { headers } from "next/headers";
import "@/components/benchmarks/benchmarks.css";
import "@/components/property-intel/permit-history.css";
import { SH2, SimplePage } from "@/components/v3/simple";
import { JsonLd, breadcrumbSchema } from "@/lib/seo/jsonld";
import { getSession } from "@/lib/access/access";
import { getCategories } from "@/lib/data/taxonomy";
import { signUpHrefForPlan } from "@/lib/billing/plan-intent";
import { upgradeInterval } from "@/lib/billing/checkout-flow";
import { gateKit } from "@/components/trial/gate-kit";
import type { ReactNode } from "react";
import { lookupProperty } from "@/lib/property-intel/lookup";
import { allowLookup, visitorKey } from "@/lib/property-intel/guard";
import { titleCase } from "@/lib/property-intel/address";
import type { Finding, PropertyReport, Project } from "@/lib/property-intel/report";
import { TORONTO_SOURCES, evidenceUrl } from "@/lib/property-intel/toronto/sources";
import { getT, setLangFrom } from "@/i18n/server";
import { getDictionary } from "@/i18n/dictionaries";
import { hasLocale, localizePath, type Locale } from "@/i18n/config";
import { alternatesFor } from "@/i18n/metadata";
import { fmt, formatDate, formatNumber, plural } from "@/i18n/format";
import { tradeName } from "@/i18n/terms";

const PATH = "/permit-history";
const EXAMPLES = ["5 Stratheden Rd", "100 King St W", "2 St Clair Ave W"];

type SP = Promise<Record<string, string | undefined>>;
type T = ReturnType<typeof getDictionary>["permitHistory"];

export async function generateMetadata({ params, searchParams }: { params: Promise<{ lang: string }>; searchParams: SP }): Promise<Metadata> {
  const { lang } = await params;
  const l: Locale = hasLocale(lang) ? lang : "en";
  const t = getDictionary(l).permitHistory.meta;
  const sp = await searchParams;
  // The lookup page is indexed; a looked-up address is for the person who typed it, never a public page.
  return {
    title: { absolute: t.title },
    description: t.description,
    alternates: alternatesFor(l, PATH),
    ...(sp.address ? { robots: { index: false, follow: false } } : {}),
  };
}

/**
 * Permit history for one Toronto address, read live from the City's open
 * data (lib/property-intel). Free: the counts, the findings and the latest
 * job. Trade Pro: every job, the questions to ask, trades, builders and the
 * source row behind each line.
 */
export default async function PermitHistoryPage({ params, searchParams }: { params: Promise<object>; searchParams: SP }) {
  const lang = await setLangFrom(params);
  const sp = await searchParams;
  const t = getT("permitHistory");
  const home = getT("v3Pages").simple.home;
  const L = (p: string) => localizePath(p, lang);
  const address = (sp.address ?? "").slice(0, 200).trim();

  const session = await getSession().catch(() => null);
  // Local previews (never production) can show the member view with ?view=full.
  const full = Boolean(session?.hasTradeAccess) || (process.env.NODE_ENV !== "production" && sp.view === "full");

  let report: PropertyReport | null = null;
  let limited = false;
  if (address) {
    const h = await headers();
    if (allowLookup(visitorKey(h), Boolean(session))) report = await lookupProperty(address);
    else limited = true;
  }
  // Same upgrade path as every other Pro gate: trial-first when eligible, billing when signed in, sign-up otherwise.
  const askInterval = upgradeInterval(Boolean(process.env.STRIPE_PRICE_TRADE_PRO_MONTHLY));
  const upgradeHref = session ? `/dashboard/billing?plan=pro&interval=${askInterval}` : signUpHrefForPlan("pro", askInterval);
  const gate = full ? null : await gateKit(session, { returnPath: address ? `${PATH}?address=${encodeURIComponent(address)}` : PATH, paidHref: upgradeHref });
  const cta = gate ? gate.btn("gate", t.locked.cta, "btn mint lg", { plansClassName: "lnk" }) : null;
  const signIn = session ? null : <a className="lnk" href={L("/sign-in")}>{t.locked.signIn}</a>;
  const categories = report?.permits.length ? await getCategories().catch(() => []) : [];
  const tradeNames = new Map(categories.map((c) => [c.slug, c.name]));
  const trade = (slug: string) => tradeName(tradeNames.get(slug) ?? titleCase(slug.replace(/-/g, " ")), lang);

  return (
    <>
      <JsonLd data={breadcrumbSchema([{ name: home, path: L("/") }, { name: t.crumb, path: L(PATH) }])} />
      <SimplePage lang={lang} current={null} group="company" crumbs={[]} tabs={false} aside={false} title={t.h1} lead={t.lead}>
        <p className="intro">{t.intro}</p>

        <form method="get" action={L(PATH)} className="ph-form" role="search">
          <label className="s-fld">
            <span>{t.form.label}</span>
            <input type="text" name="address" defaultValue={address} placeholder={t.form.placeholder} autoComplete="street-address" maxLength={160} required />
          </label>
          <button type="submit" className="btn mint">{t.form.button}</button>
        </form>
        <div className="ph-try">
          <span>{t.form.examples}:</span>
          {EXAMPLES.map((e) => (
            <a key={e} href={`${L(PATH)}?address=${encodeURIComponent(e)}`}>{e}</a>
          ))}
        </div>

        {limited && <div className="s-callout" data-state="limited"><p>{t.errors.limited}</p></div>}
        {report && <Report report={report} t={t} lang={lang} full={full} trade={trade} L={L} cta={<>{cta}{signIn}</>} />}

        <p className="ph-fine">{t.disclaimer} {t.privacy}</p>
      </SimplePage>
    </>
  );
}

function Report({ report: r, t, lang, full, trade, L, cta }: { report: PropertyReport; t: T; lang: Locale; full: boolean; trade: (s: string) => string; L: (p: string) => string; cta: ReactNode }) {
  const date = (d: string | null) => (d ? formatDate(`${d}T12:00:00Z`, lang) : "–");
  const money = (v: number) => formatNumber(v, lang, { style: "currency", currency: "CAD", maximumFractionDigits: 0 });
  const n = (x: number) => formatNumber(x, lang);
  const sourceLabel = (id: string) => TORONTO_SOURCES[id as keyof typeof TORONTO_SOURCES]?.label ?? id;

  if (r.parseError) return <div className="s-callout" data-state="parse-error"><p>{t.errors[r.parseError]}</p></div>;
  if (r.resolution.status === "error") {
    return <div className="s-callout" data-state="city-down"><p>{r.resolution.message === "busy" ? t.errors.busy : t.errors.cityDown}</p></div>;
  }
  if (r.resolution.status === "ambiguous") {
    return (
      <div className="s-callout" data-state="ambiguous">
        <p>{t.resolution.ambiguous}</p>
        <div className="ph-try">
          {r.resolution.candidates.map((c) => (
            <a key={c.street} href={`${L(PATH)}?address=${encodeURIComponent(c.addressFull)}`}>{c.addressFull}</a>
          ))}
        </div>
      </div>
    );
  }

  const typed = r.parsed?.display ?? r.query;
  const resolved = r.resolution.status === "resolved" ? r.resolution : null;
  const lead = resolved?.points[0];
  const facts = r.findings.filter((f) => f.kind === "fact" && (full || f.code !== "builder_named"));
  const questions = r.findings.filter((f) => f.kind === "question");
  const projects = full ? r.projects : r.projects.slice(0, 1);
  const hidden = r.projects.length - projects.length;
  const s = r.summary;
  let no = 0;

  const findingText = (f: Finding) => {
    const tpl = t.findings[f.code];
    const p: Record<string, string | number> = { ...f.params };
    if (typeof p.date === "string" && p.date) p.date = date(p.date);
    if (typeof p.value === "number") p.value = money(p.value);
    return typeof tpl === "string" ? fmt(tpl, p) : plural(Number(f.params.n ?? 0), tpl, p);
  };
  const evidence = (f: Finding) =>
    full && (
      <span className="ph-ev">
        {t.findings.evidence}:{" "}
        {f.evidence.slice(0, 6).map((e, i) => {
          const u = evidenceUrl(e);
          return (
            <span key={e}>
              {i > 0 && ", "}
              {u ? <a href={u} rel="nofollow noopener" target="_blank">{e}</a> : e}
            </span>
          );
        })}
        {f.evidence.length > 6 && ` +${f.evidence.length - 6}`}
      </span>
    );

  return (
    <div data-report={r.resolution.status}>
      {resolved && lead ? (
        <p className="ph-where" data-geo={resolved.points.map((p) => p.geoId).join(",")}>
          {fmt(t.resolution.resolved, { address: lead.addressFull })}
          {lead.municipality && lead.ward ? ` · ${fmt(t.resolution.where, { place: lead.municipality, ward: lead.ward })}` : ""}
          {resolved.points.length > 1 ? ` · ${fmt(t.resolution.points, { n: resolved.points.length })}` : ""}
        </p>
      ) : (
        <div className="s-callout" data-state="not-found">
          <p>{fmt(r.permits.length ? t.resolution.notFound : t.resolution.notFoundNone, { address: typed })}</p>
          {r.resolution.status === "not_found" && r.resolution.within?.length ? (
            <>
              <p>{t.resolution.within}</p>
              <div className="ph-try" data-list="within">
                {r.resolution.within.map((c) => (
                  <a key={c.addressFull} href={`${L(PATH)}?address=${encodeURIComponent(c.addressFull)}`}>{c.addressFull}</a>
                ))}
              </div>
            </>
          ) : null}
        </div>
      )}
      {/* "1-87 Bredonhill Crt" reads as unit 1 of 87 until the City's point says it is one complex numbered 1 to 87. */}
      {r.parsed?.unit && !(resolved && r.parsed.civicRaw && resolved.points.some((p) => p.number === r.parsed?.civicRaw)) && (
        <p className="ph-where">{fmt(t.resolution.unit, { unit: r.parsed.unit })}</p>
      )}

      <SH2 no={++no} id="summary">{t.sec.summary}</SH2>
      {s.permits ? (
        <div className="ph-stats" data-list="summary">
          <div><span className="n">{n(s.permits)}</span><span className="l">{t.summary.permits}</span></div>
          <div><span className="n">{n(s.projects)}</span><span className="l">{t.summary.projects}</span></div>
          <div><span className="n">{n(s.openPermits)}</span><span className="l">{t.summary.open}</span></div>
          <div><span className="n">{date(s.firstApplied)}</span><span className="l">{t.summary.firstApplied}</span></div>
          <div><span className="n">{date(s.lastActivity)}</span><span className="l">{t.summary.lastActivity}</span></div>
          {s.declaredValueCad != null && <div><span className="n">{money(s.declaredValueCad)}</span><span className="l">{t.summary.value}</span></div>}
          {s.unitsCreated > 0 && <div><span className="n">{n(s.unitsCreated)}</span><span className="l">{t.summary.units}</span></div>}
        </div>
      ) : (
        <div className="s-callout" data-empty="permits"><p>{t.summary.none}</p></div>
      )}

      {facts.length > 0 && (
        <>
          <SH2 no={++no} id="findings">{t.sec.findings}</SH2>
          <ul className="ph-list" data-list="facts">
            {facts.map((f, i) => (
              <li key={`${f.code}-${i}`} data-code={f.code}>{findingText(f)}{evidence(f)}</li>
            ))}
          </ul>
        </>
      )}

      {questions.length > 0 && (
        <>
          <SH2 no={++no} id="questions">{t.sec.questions}</SH2>
          {full ? (
            <ul className="ph-list q" data-list="questions">
              {questions.map((f, i) => (
                <li key={`${f.code}-${i}`} data-code={f.code}>{findingText(f)}{evidence(f)}</li>
              ))}
            </ul>
          ) : (
            <Locked t={t} note={null} cta={cta} />
          )}
        </>
      )}

      {r.projects.length > 0 && (
        <>
          <SH2 no={++no} id="jobs">{t.sec.jobs}</SH2>
          {projects.map((p) => (
            <Job key={p.key} p={p} t={t} full={full} date={date} money={money} trade={trade} />
          ))}
          {hidden > 0 && <Locked t={t} note={fmt(t.locked.shown, { n: hidden })} cta={cta} />}
        </>
      )}

      {r.applications.length > 0 && (
        <>
          <SH2 no={++no} id="planning">{t.sec.planning}</SH2>
          <ul className="ph-list" data-list="applications">
            {(full ? r.applications : r.applications.slice(0, 1)).map((a) => (
              <li key={a.evidenceId}>
                <strong>{a.typeLabel}</strong> · {a.applicationNum} · {a.statusNative ?? "–"} · {date(a.submittedOn)}
                {a.description && <span className="ph-ev">{a.description}</span>}
                {full && a.url && <span className="ph-ev"><a href={a.url} rel="nofollow noopener" target="_blank">{a.url.replace(/^https?:\/\//, "").slice(0, 60)}…</a></span>}
              </li>
            ))}
          </ul>
        </>
      )}

      <SH2 no={++no} id="gaps">{t.sec.gaps}</SH2>
      <ul className="ph-list q" data-list="gaps">
        {r.gaps.map((g, i) => (
          <li key={`${g.code}-${i}`} data-code={g.code}>{fmt(t.gaps[g.code], { source: g.source ? sourceLabel(g.source) : "" })}</li>
        ))}
      </ul>

      <SH2 no={++no} id="sources">{t.sec.sources}</SH2>
      <ul className="ph-src" data-list="sources">
        {r.attribution.datasets.map((d) => {
          const id = Object.values(TORONTO_SOURCES).find((x) => x.label === d.label)?.id;
          const check = r.sources.find((x) => x.id === id);
          // Distinct records this report used from the source (the two lookup routes return the same rows).
          const used =
            id === "toronto-address-points" ? (resolved?.points.length ?? 0)
            : id === "toronto-dev-applications" ? r.applications.length
            : r.permits.filter((x) => x.source === id || x.alsoIn === id).length;
          return (
            <li key={d.url}>
              <a href={d.url} rel="noopener" target="_blank">{d.label}</a>
              {check && (check.ok ? ` · ${t.sources.ok} · ${plural(used, t.sources.rows, { n: n(used) })}` : <span className="bad"> · {t.sources.failed}</span>)}
            </li>
          );
        })}
      </ul>
      <p className="ph-fine">
        {r.attribution.text} <a href={r.attribution.licenceUrl} rel="noopener" target="_blank">{t.licence}: {r.attribution.licence}</a> · {fmt(t.sources.checked, { date: formatDate(r.generatedAt, lang, { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/Toronto" }) })}
      </p>
    </div>
  );
}

function Job({ p, t, full, date, money, trade }: { p: Project; t: T; full: boolean; date: (d: string | null) => string; money: (v: number) => string; trade: (s: string) => string }) {
  const lead = p.lead;
  const builders = [...new Set(p.permits.map((x) => x.builder).filter((b): b is string => !!b))];
  const withheld = !builders.length && p.permits.some((x) => x.builderWithheld);
  return (
    <div className="ph-job" data-project={p.key}>
      <div className="hd">
        <span className="ttl">{[lead.permitType, lead.work].filter(Boolean).join(" · ")}</span>
        <span className={`ph-badge${p.open ? " open" : ""}`}>{p.open ? t.job.open : t.job.closed}</span>
      </div>
      <div className="meta">
        <span className="key">{p.key}</span> · {date(p.firstDate)} → {date(p.lastDate)}
        {p.valueCad != null && ` · ${fmt(t.job.value, { value: money(p.valueCad) })}`}
        {(p.unitsCreated ?? 0) > 0 && ` · ${plural(p.unitsCreated ?? 0, t.job.units)}`}
      </div>
      {lead.description && <p className="desc">{lead.description}</p>}
      {full && builders.length > 0 && <p className="meta">{t.job.builder}: <strong>{builders.join(", ")}</strong></p>}
      {full && withheld && <p className="meta">{t.job.builderWithheld}</p>}
      {full && p.trades.length > 0 && (
        <div className="ph-chips" aria-label={t.job.trades}>
          {p.trades.map((x) => (
            <span key={x.slug} className={x.basis === "explicit" ? "x" : undefined} title={x.reason}>
              {trade(x.slug)} <small>({x.basis === "explicit" ? t.job.explicit : t.job.inferred})</small>
            </span>
          ))}
        </div>
      )}
      <div className="s-dtw">
        <table className="s-dt" data-list="permits">
          <thead>
            <tr>
              <th scope="col">{t.cols.permit}</th>
              <th scope="col">{t.cols.status}</th>
              <th scope="col">{t.cols.applied}</th>
              <th scope="col">{t.cols.issued}</th>
              <th scope="col">{t.cols.done}</th>
            </tr>
          </thead>
          <tbody>
            {p.permits.map((x) => {
              const u = full ? evidenceUrl(x.evidenceId) : null;
              return (
                <tr key={`${x.permitNum}|${x.revision}`} data-stage={x.stage}>
                  <td className="nm">
                    {u ? <a href={u} rel="nofollow noopener" target="_blank">{x.permitNum}</a> : x.permitNum}
                    {x.revision !== "00" && <small> r{x.revision}</small>}
                    {x.permitType && <span className="ph-ev">{x.permitType}</span>}
                  </td>
                  <td>
                    {x.statusNative ?? "–"}
                    <span className="ph-ev">{t.stages[x.stage]}{x.alsoIn ? ` · ${t.job.alsoIn}` : ""}</span>
                  </td>
                  <td>{date(x.appliedOn)}</td>
                  <td>{date(x.issuedOn)}</td>
                  <td>{date(x.completedOn)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Locked({ t, note, cta }: { t: T; note: string | null; cta: ReactNode }) {
  return (
    <div className="bm-lock" data-locked="permit-history">
      <div className="hd">{t.locked.hd}</div>
      {note && <p>{note}</p>}
      <p>{t.locked.body}</p>
      <div className="blur" aria-hidden><span /><span /><span /></div>
      <div className="acts">
        {cta}
      </div>
    </div>
  );
}
