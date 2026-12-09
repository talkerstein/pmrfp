import type { Metadata } from "next";
import "@/components/benchmarks/benchmarks.css";
import "@/components/project-intel/project-intel.css";
import { SimplePage } from "@/components/v3/simple";
import { getT, setLangFrom } from "@/i18n/server";
import { getDictionary } from "@/i18n/dictionaries";
import { hasLocale, localizePath, type Locale } from "@/i18n/config";
import { alternatesFor } from "@/i18n/metadata";
import { fmt, formatDate } from "@/i18n/format";
import { intelAvailability } from "@/lib/project-intel/db";
import { listProjects } from "@/lib/project-intel/dossier";
import { lastCheckedAt, listSourceStates } from "@/lib/project-intel/store";
import { COLLECTED_SOURCES } from "@/lib/project-intel/sources/registry";
import { torontoToday } from "@/lib/project-intel/util";

const PATH = "/project-intel";
type SP = Promise<Record<string, string | undefined>>;
const VIEWS = ["open", "recent", "awarded"] as const;

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  const l: Locale = hasLocale(lang) ? lang : "en";
  const t = getDictionary(l).projectIntel.meta;
  // Not indexed until the pages are switched on in production and reviewed.
  return { title: { absolute: t.title }, description: t.description, alternates: alternatesFor(l, PATH), robots: { index: false, follow: true } };
}

/**
 * Public projects, City of Toronto first: open solicitations, closed ones
 * waiting for an award, and awarded ones. Read-only over the collected
 * records; shows nothing at all (not sample data) until the tables exist.
 */
export default async function ProjectIntelList({ params, searchParams }: { params: Promise<object>; searchParams: SP }) {
  const lang = await setLangFrom(params);
  const sp = await searchParams;
  const t = getT("projectIntel");
  const L = (p: string) => localizePath(p, lang);
  const view = VIEWS.find((v) => v === sp.view) ?? "open";
  const q = (sp.q ?? "").slice(0, 80);
  const avail = await intelAvailability();
  const today = torontoToday();
  const date = (d: string | null) => (d ? formatDate(`${d.slice(0, 10)}T12:00:00Z`, lang) : "–");

  const rows = avail.ok ? await listProjects(avail.db, { today, view, q, limit: 100 }) : [];
  const states = avail.ok ? await listSourceStates(avail.db) : [];
  const href = (v: string) => `${L(PATH)}?view=${v}${q ? `&q=${encodeURIComponent(q)}` : ""}`;

  return (
    <SimplePage lang={lang} current={null} group="company" crumbs={[]} tabs={false} aside={false} title={t.h1} lead={t.lead}>
      <p className="intro">{t.intro}</p>
      {!avail.ok ? (
        <div className="s-callout" data-state={avail.reason}><p>{t.notReady[avail.reason]}</p></div>
      ) : (
        <>
          <nav className="pi-tabs" aria-label={t.h1}>
            {VIEWS.map((v) => (
              <a key={v} href={href(v)} aria-current={v === view ? "page" : undefined}>{t.views[v]}</a>
            ))}
          </nav>
          <form method="get" action={L(PATH)} className="pi-form" role="search">
            <input type="hidden" name="view" value={view} />
            <label className="s-fld">
              <span>{t.search.label}</span>
              <input type="text" name="q" defaultValue={q} placeholder={t.search.placeholder} maxLength={80} />
            </label>
            <button type="submit" className="btn mint">{t.search.button}</button>
          </form>
          <p className="pi-fresh">
            {COLLECTED_SOURCES.map((s) => {
              const checked = lastCheckedAt(states.find((x) => x.sourceId === s.id));
              return <span key={s.id} style={{ display: "block" }}>{fmt(t.freshness, { source: s.name, date: checked ? date(checked) : "–" })}</span>;
            })}
          </p>
          {rows.length === 0 ? (
            <div className="s-callout" data-empty="projects"><p>{t.empty}</p></div>
          ) : (
            <div className="s-dtw" style={{ marginTop: 14 }}>
              <table className="s-dt pi-list" data-list="projects">
                <thead>
                  <tr><th>{t.table.project}</th><th>{t.table.closes}</th><th>{t.table.division}</th><th>{t.table.type}</th><th>{t.table.stage}</th></tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.slug}>
                      <td className="nm"><a href={L(`${PATH}/${r.slug}`)}>{r.title}</a><span className="ref">{r.reference}</span></td>
                      <td>{date(r.closesOn)}</td>
                      <td>{r.division ?? "–"}</td>
                      <td>{r.rfxType ?? "–"}</td>
                      <td><span className="pi-badge" data-stage={r.stage}>{t.stages[r.stage]}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
      <p className="pi-fine">{t.fine}</p>
    </SimplePage>
  );
}
