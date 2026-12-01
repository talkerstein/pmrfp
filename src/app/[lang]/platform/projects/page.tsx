import type { Metadata } from "next";
import Link from "@/i18n/link";
import { TrackedLink } from "@/components/platform/tracked-link";
import { compactDollars } from "@/lib/data/fomo";
import { getMajorProjects, type MajorProject } from "@/lib/major-projects/data";
import { provinceCounts } from "@/lib/major-projects/filters";
import type { MajorProjectStatus } from "@/lib/major-projects/model";
import { MemberWall } from "@/components/platform/member-wall";
import { visitorCut } from "@/lib/platform/nav";
import { platformContext } from "@/lib/platform/feed";
import { slugify } from "@/lib/tenders/shared";
import { getT, setLangFrom } from "@/i18n/server";
import { getDictionary } from "@/i18n/dictionaries";
import { hasLocale } from "@/i18n/config";
import { fmt, formatNumber } from "@/i18n/format";
import { tradeName } from "@/i18n/terms";

/**
 * Canvas board "What is being built". The design's map has placeholder pins;
 * the records carry no coordinates, so the navy panel shows the real count by
 * province instead. Every card is a real project from the major-projects
 * tracker, which covers Canada only.
 */
export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  return { title: getDictionary(hasLocale(lang) ? lang : "en").platformBets.projects.metaTitle };
}

const PATH = "/platform/projects";
const SHOWN = 12;
type StageKey = "planned" | "approved" | "building" | "done" | "other";
const STAGE: Record<MajorProjectStatus, { key: StageKey; step: number }> = {
  application: { key: "planned", step: 1 },
  proposed: { key: "planned", step: 1 },
  approved: { key: "approved", step: 2 },
  under_construction: { key: "building", step: 3 },
  completed: { key: "done", step: 4 },
  on_hold: { key: "other", step: 0 },
  cancelled: { key: "other", step: 0 },
  unknown: { key: "other", step: 0 },
};
const FILTER_STAGES: StageKey[] = ["planned", "approved", "building"];
const MARK: Record<StageKey, string> = { planned: " idle", approved: " warn", building: "", done: "", other: " idle" };

export default async function PlatformProjectsPage({ params, searchParams }: { params: Promise<object>; searchParams: Promise<{ stage?: string; province?: string; mine?: string }> }) {
  const lang = await setLangFrom(params);
  const [sp, ctx] = await Promise.all([searchParams, platformContext()]);
  const t = getT("platformBets").projects;
  const home = getT("platformCore").home;
  const all: MajorProject[] = ctx.country === "CA" ? (await getMajorProjects().catch(() => [])).filter((p) => !p.stale) : [];
  const provinces = provinceCounts(all);
  const province = provinces.find((p) => slugify(p.province) === sp.province)?.province ?? null;
  const stage = FILTER_STAGES.find((s) => s === sp.stage) ?? null;
  const picks = new Set(ctx.prefs?.picks ?? []);
  const mine = sp.mine === "1" && picks.size > 0;
  const tradeNames = new Map(ctx.categories.map((c) => [c.slug, tradeName(c.name, lang)]));

  const rows = all
    .filter((p) => (!province || p.province === province) && (!stage || STAGE[p.status].key === stage) && (!mine || p.tradesNeeded.some((s) => picks.has(s))))
    .sort((a, b) => (b.statusChangedAt ?? b.firstSeen).localeCompare(a.statusChangedAt ?? a.firstSeen));
  const href = (next: { stage?: string | null; province?: string | null; mine?: boolean }) => {
    const q = new URLSearchParams();
    const s = next.stage === undefined ? stage : next.stage;
    const p = next.province === undefined ? province : next.province;
    const m = next.mine === undefined ? mine : next.mine;
    if (s) q.set("stage", s);
    if (p) q.set("province", slugify(p));
    if (m) q.set("mine", "1");
    const qs = q.toString();
    return qs ? `${PATH}?${qs}` : PATH;
  };
  const max = provinces[0]?.n ?? 0;

  const cut = visitorCut(rows.length, SHOWN, !!ctx.session);
  return (
    <div className="pf-stack" style={{ gap: 18 }}>
      <div className="pf-wrap" style={{ justifyContent: "space-between", alignItems: "flex-end", gap: 16 }}>
        <div className="pf-stack" style={{ gap: 8 }}>
          <div className="pf-mo">{fmt(t.eyebrow, { country: home.country[ctx.country] })}</div>
          <h1 className="pf-h" style={{ fontSize: 44, lineHeight: 1.02, letterSpacing: -1.6 }}>{t.h1a} <span className="pf-hl" style={{ borderRadius: 12, padding: "0 10px" }}>{t.h1b}</span></h1>
        </div>
        <div className="pf-wrap" style={{ gap: 8 }}>
          <Link href={href({ stage: null })} className={`pf-chip${stage ? "" : " on"}`}>{t.stageAll}</Link>
          {FILTER_STAGES.map((s) => (
            <Link key={s} href={href({ stage: s })} className={`pf-chip${stage === s ? " on" : ""}`}>{t.stage[s]}</Link>
          ))}
          {picks.size > 0 && <Link href={href({ mine: !mine })} className={`pf-chip${mine ? " on" : ""}`}>{t.mine}</Link>}
        </div>
      </div>

      {ctx.country !== "CA" ? (
        <div className="pf-card" style={{ padding: 24, borderRadius: 20 }}>{t.usOnly}</div>
      ) : (
        <div className="pf-wrap" style={{ gap: 20, alignItems: "stretch" }}>
          <section className="pf-navy pf-stack" style={{ flex: "3 1 420px", borderRadius: 24, padding: 24, gap: 14 }} aria-label={t.byProvince}>
            <span className="pf-tag green" style={{ alignSelf: "flex-start", fontSize: 12 }}>{fmt(t.badge, { n: formatNumber(all.length, lang) })}</span>
            <h2 className="pf-h" style={{ fontSize: 22 }}>{t.byProvince}</h2>
            <Link href={href({ province: null })} style={{ color: province ? "var(--pf-lav)" : "var(--pf-mint)", fontWeight: 700 }}>{t.everywhere}</Link>
            {provinces.map((p) => (
              <Link key={p.province} href={href({ province: p.province })} className="pf-stack" style={{ gap: 4, color: "#fff", textDecoration: "none" }} aria-current={province === p.province ? "true" : undefined}>
                <span className="pf-row" style={{ justifyContent: "space-between" }}>
                  <strong style={{ color: province === p.province ? "var(--pf-mint)" : "#fff" }}>{p.province}</strong>
                  <span className="pf-mo" style={{ letterSpacing: 0 }}>{formatNumber(p.n, lang)}</span>
                </span>
                <span className="pf-meter"><i style={{ width: `${max ? Math.max(2, Math.round((p.n / max) * 100)) : 0}%` }} /></span>
              </Link>
            ))}
            <div className="pf-wrap" style={{ gap: 8, marginTop: "auto" }}>
              {FILTER_STAGES.map((s) => (
                <span key={s} className="pf-row" style={{ gap: 6, padding: "6px 10px", borderRadius: 999, background: "var(--pf-card)", fontSize: 13 }}>
                  <i aria-hidden style={{ width: 10, height: 10, borderRadius: 5, background: s === "planned" ? "#C9CCF2" : s === "approved" ? "#FFD98A" : "var(--pf-mint)" }} />
                  {t.stage[s]}
                </span>
              ))}
            </div>
          </section>

          <section className="pf-stack" style={{ flex: "2 1 380px", gap: 12 }}>
            {rows.length === 0 && <div className="pf-card" style={{ padding: 20, borderRadius: 20 }}>{t.none}</div>}
            {rows.slice(0, cut.shown).map((p, i) => {
              const st = STAGE[p.status];
              const needs = p.tradesNeeded.slice(0, 3).map((s) => tradeNames.get(s) ?? s.replace(/-/g, " "));
              const place = [p.city, p.province].filter(Boolean).join(", ");
              return (
                <article key={p.id} className="pf-card pf-stack" style={{ padding: 18, borderRadius: 20, gap: 10, ...(i === 0 ? { border: "2px solid var(--pf-card)" } : {}) }}>
                  <div className="pf-row" style={{ gap: 12, alignItems: "flex-start" }}>
                    <span className={`pf-mark round${MARK[st.key]}`} aria-hidden>{i + 1}</span>
                    <div className="pf-grow">
                      <strong className="pf-h" style={{ fontSize: 18 }}>{p.name}</strong>
                      <div className="pf-mu" style={{ fontSize: 14 }}>{[place, p.estValueCad ? compactDollars(p.estValueCad, lang) : null].filter(Boolean).join(" - ")}</div>
                    </div>
                  </div>
                  <div className="pf-bar4" aria-hidden>{[1, 2, 3, 4].map((n) => <i key={n} className={st.step >= n ? "on" : undefined} />)}</div>
                  <div className="pf-row pf-mo" style={{ justifyContent: "space-between", fontSize: 11, gap: 8 }}>
                    <span>{t.stage[st.key]}</span>
                    <span>{fmt(t.source, { source: p.sources[0]?.label ?? p.source })}</span>
                  </div>
                  <div className="pf-mu" style={{ fontSize: 14 }}>{needs.length ? fmt(t.needs, { trades: needs.join(", ") }) : p.hasGc ? t.gc : t.early}</div>
                  <Link href={`/major-projects/${p.slug}`} className="pf-btn out" style={{ alignSelf: "flex-start" }}>{t.open}</Link>
                </article>
              );
            })}
            <MemberWall held={cut.held} />
            {ctx.session && rows.length > SHOWN && <Link href="/major-projects" style={{ fontWeight: 700 }}>{fmt(t.seeAll, { n: formatNumber(rows.length, lang) })}</Link>}
            <div className="pf-navy pf-stack" style={{ borderRadius: 18, padding: "16px 18px", gap: 8 }}>
              <span className="pf-mo" style={{ fontSize: 11 }}>{t.proTag}</span>
              <span>{t.pro}</span>
              <TrackedLink href="/platform/trade-pro" event="upgrade_clicked" props={{ from: "platform_projects" }} className="pf-btn mint sm" style={{ alignSelf: "flex-start" }}>{t.proCta}</TrackedLink>
            </div>
          </section>
        </div>
      )}
      <span className="pf-mu" style={{ fontSize: 13 }}>{t.foot}</span>
    </div>
  );
}
