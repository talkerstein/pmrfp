import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import "@/components/benchmarks/benchmarks.css";
import "@/components/project-intel/project-intel.css";
import { SH2, SimplePage } from "@/components/v3/simple";
import { getT, setLangFrom } from "@/i18n/server";
import { localizePath } from "@/i18n/config";
import { fmt, formatDate } from "@/i18n/format";
import { getSession } from "@/lib/access/access";
import { signUpHrefForPlan } from "@/lib/billing/plan-intent";
import { upgradeInterval } from "@/lib/billing/checkout-flow";
import { gateKit } from "@/components/trial/gate-kit";
import { intelAvailability } from "@/lib/project-intel/db";
import { currentAsker } from "@/lib/project-intel/asker";
import { loadDossier, projectBySlug } from "@/lib/project-intel/dossier";
import { buildInsights, buildOverview, longDate, tradeName } from "@/lib/project-intel/insights";
import { sourceById } from "@/lib/project-intel/sources/registry";
import { torontoToday } from "@/lib/project-intel/util";
import { answersForProject } from "@/lib/project-intel/ask/engine";
import { allowanceFor } from "@/lib/project-intel/ask/usage";
import { loadOrgContext } from "@/lib/project-intel/ask/context";
import { followState, markSeen } from "@/lib/project-intel/ask/feedback";
import type { EvidenceRef } from "@/lib/project-intel/types";
import { AskBox, type PreviousAnswer } from "@/components/project-intel/ask-box";
import { FollowButton } from "@/components/project-intel/follow-button";

const PATH = "/project-intel";
const SLUG = /^[a-z0-9][a-z0-9-]{0,140}$/;
const MAX_CITES = 6;
const COMMON_TRADES = ["general-contracting", "electrical", "plumbing", "hvac", "roofing", "landscaping", "painting", "cleaning-janitorial", "concrete-and-asphalt", "fire-safety"];

export async function generateMetadata({ params }: { params: Promise<{ lang: string; slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const avail = SLUG.test(slug) ? await intelAvailability() : null;
  const project = avail?.ok ? await projectBySlug(avail.db, slug) : null;
  // Not indexed until the pages are switched on in production and reviewed.
  return { title: { absolute: project ? `${project.title} | PMRFP` : "Project | PMRFP" }, robots: { index: false, follow: true } };
}

/** Numbered citations: every statement on the page points at an entry in "Evidence and sources". */
function citer(evidence: Record<string, EvidenceRef>) {
  const order: string[] = [];
  const cite = (keys: string[]): ReactNode => {
    // Only the cited keys that are shown get a number, so the evidence list stays readable.
    const known = [...new Set(keys)].filter((k) => evidence[k]);
    const nums = known.slice(0, MAX_CITES).map((k) => {
      let i = order.indexOf(k);
      if (i < 0) i = order.push(k) - 1;
      return { k, n: i + 1 };
    });
    if (!nums.length) return null;
    const more = known.length - nums.length;
    return (
      <sup className="pi-cite">
        {nums.map(({ k, n }) => <a key={k} href={`#ev-${n}`} data-cite={k}>[{n}]</a>)}
        {more > 0 ? ` +${more}` : null}
      </sup>
    );
  };
  return { cite, order };
}

/**
 * One public project, answering: what's happening, what's the opportunity,
 * who's involved, what to watch, and what is known vs missing. Facts are
 * free; derived insights and hypotheses follow the existing Trade Pro gate;
 * Ask is metered per organization (lib/project-intel/ask/usage).
 */
export default async function ProjectIntelPage({ params }: { params: Promise<{ lang: string; slug: string }> }) {
  const lang = await setLangFrom(params);
  const { slug } = await params;
  if (!SLUG.test(slug)) notFound();
  const t = getT("projectIntel");
  const L = (p: string) => localizePath(p, lang);
  const date = (d: string | null | undefined) => (d ? formatDate(`${d.slice(0, 10)}T12:00:00Z`, lang) : "–");

  const avail = await intelAvailability();
  if (!avail.ok) {
    return (
      <SimplePage lang={lang} current={null} group="company" crumbs={[]} tabs={false} aside={false} title={t.h1}>
        <div className="s-callout" data-state={avail.reason}><p>{t.notReady[avail.reason]}</p></div>
      </SimplePage>
    );
  }
  const db = avail.db;
  const project = await projectBySlug(db, slug);
  if (!project) notFound();
  const today = torontoToday();
  const d = await loadDossier(db, project, today);
  if (!d) notFound();
  const overview = buildOverview(d);
  const insights = buildInsights(d);
  const { cite, order } = citer(d.evidence);

  const [session, asker] = await Promise.all([getSession().catch(() => null), currentAsker()]);
  const full = Boolean(session?.hasTradeAccess) || asker?.plan === "paid" || asker?.plan === "trial";
  const interval = upgradeInterval(Boolean(process.env.STRIPE_PRICE_TRADE_PRO_MONTHLY));
  const gate = await gateKit(session, { returnPath: `${PATH}/${slug}`, paidHref: session ? `/dashboard/billing?plan=pro&interval=${interval}` : signUpHrefForPlan("pro", interval) });
  const signInHref = `${L("/sign-in")}?next=${encodeURIComponent(L(`${PATH}/${slug}`))}`;

  let previous: PreviousAnswer[] = [];
  let allowance: { limit: number; remaining: number } | null = null;
  let profileTrades: string[] = [];
  let following = false;
  if (asker) {
    const [prev, allow, ctx, fs] = await Promise.all([
      answersForProject(db, asker.organizationId, project.id, 10),
      allowanceFor(db, asker.organizationId, asker.plan, new Date()),
      loadOrgContext(db, asker.organizationId),
      followState(db, asker.userId, project.id),
    ]);
    previous = prev.map((p) => ({ id: p.id, question: p.question, status: p.status, createdAt: p.createdAt, projectVersion: p.projectVersion, stale: !!p.stale, units: p.units, answer: p.answer }));
    allowance = { limit: allow.limit, remaining: allow.remaining };
    profileTrades = ctx.trades;
    following = fs.following;
    if (fs.following && (fs.lastSeenVersion ?? 0) < project.version) await markSeen(db, asker.userId, project.id, project.version).catch(() => undefined);
  }
  const tradeOptions = [...new Set([...d.trades, ...COMMON_TRADES])].map((v) => ({ value: v, label: tradeName(v) }));
  const p = d.primary;
  const stage = d.stage;
  const free = insights.filter((i) => i.tier === "free");
  const pro = insights.filter((i) => i.tier === "pro");

  // Built in reading order so citation numbers follow the page.
  const head = (
    <span className="pi-head">
      <span className="pi-badge" data-stage={stage.stage}>{t.stages[stage.stage]}</span>
      <span className="meta">{[p.reference, (p.fields.divisions as string[] | undefined)?.join(", "), p.fields.rfx_type, p.closesOn ? `${t.table.closes} ${longDate(p.closesOn)}` : null, fmt(t.changes.version, { v: project.version })].filter(Boolean).join(" · ")}</span>
      {cite(stage.evidence)}
    </span>
  );
  const happening = <div className="pi-card"><p>{overview.happening.text}{cite(overview.happening.evidence)}</p><p style={{ color: "var(--sub)", fontSize: 14 }}>{stage.reason}</p></div>;
  const opportunity = <div className="pi-card"><p>{overview.opportunity.text}{cite(overview.opportunity.evidence)}</p></div>;
  const involved = (
    <ul className="pi-who" data-list="involved">
      {overview.involved.map((x) => <li key={`${x.name}-${x.role}`}><strong>{x.name}</strong>{cite(x.evidence)}<span className="role">{x.role}</span></li>)}
    </ul>
  );
  const watch = overview.watch.length ? <ul className="ph-list q" data-list="watch">{overview.watch.map((w) => <li key={w.text}>{w.text}{cite(w.evidence)}</li>)}</ul> : null;
  const knownMissing = (
    <div className="pi-kv">
      <dl data-list="known">
        <dt style={{ fontWeight: 700 }}>{t.sections.known}</dt>
        {overview.known.map((k) => <div key={k.label}><dt>{k.label}</dt><dd>{k.value}{cite(k.evidence)}</dd></div>)}
      </dl>
      <dl className="missing" data-list="missing">
        <dt style={{ fontWeight: 700 }}>{t.sections.missing}</dt>
        {overview.missing.map((m) => <div key={m.label}><dt>{m.label}</dt><dd>{m.note}</dd></div>)}
      </dl>
    </div>
  );
  const insightCard = (i: (typeof insights)[number]) => (
    <article key={i.id} data-cls={i.cls} data-insight={i.id}>
      <span className="cls">{t.insight[i.cls]}</span>
      <h3>{i.title}</h3>
      <p>{i.body}{cite(i.evidence)}</p>
      {i.method && <p className="how"><strong>{t.insight.method}:</strong> {i.method}</p>}
      {i.sample && <p className="how"><strong>{t.insight.sample}:</strong> n={i.sample.n} · {i.sample.period} · {i.sample.geography} · {i.sample.basis}</p>}
      {i.validate && <p className="how"><strong>{t.insight.validate}:</strong> {i.validate}</p>}
    </article>
  );
  const insightBlock = (
    <div className="pi-ins">
      {free.map(insightCard)}
      {full ? pro.map(insightCard) : pro.length > 0 && (
        <div className="bm-lock" data-locked="project-insights">
          <div className="hd">{t.insight.locked}</div>
          <div className="blur" aria-hidden><span /><span /><span /></div>
          <div className="acts">{gate.btn("projects", t.insight.lockedCta, "btn mint lg", { plansClassName: "lnk" })}</div>
        </div>
      )}
    </div>
  );
  const changes = d.events.length > 1 || d.changes.length ? (
    <ul className="pi-events" data-list="events">
      {d.events.filter((e) => e.kind !== "created").map((e) => <li key={e.id}><span className="v">{fmt(t.changes.version, { v: e.version })} · {date(e.createdAt)}</span>{e.summary}</li>)}
      {d.changes.filter((c) => c.material).slice(0, 10).map((c) => <li key={c.id}><span className="v">{date(c.observedAt)}</span>{c.field.replace(/_/g, " ")}: {String(c.oldValue ?? "–").slice(0, 80)} → {String(c.newValue ?? "–").slice(0, 80)}{cite([`C:${c.id}`])}</li>)}
    </ul>
  ) : <p className="pi-fresh">{t.changes.none}</p>;

  // Evidence list last, once every citation above has been numbered.
  const records = [d.primary, ...d.links.map((l) => l.record)];
  const evidenceList = (
    <ol className="pi-ev" data-list="evidence">
      {order.map((k, i) => {
        const e = d.evidence[k];
        return (
          <li key={k} id={`ev-${i + 1}`} data-evidence={k}>
            <span className="n">[{i + 1}]</span>{e.label}
            {e.quote && <blockquote>{e.quote}</blockquote>}
            <span className="src">{e.observedAt ? `${t.evidence.observed} ${date(e.observedAt)}` : ""}{e.url ? <> · <a href={e.url} rel="nofollow noopener" target="_blank">{t.evidence.open}</a></> : null}</span>
          </li>
        );
      })}
    </ol>
  );
  const sourceList = (
    <ul className="ph-src" data-list="sources">
      {[...new Set(records.map((r) => r.sourceId))].map((id) => {
        const s = sourceById(id);
        return s ? <li key={id}>{s.name} · {s.publisher} · {t.sources.licence}: <a href={s.licence.url} rel="nofollow noopener" target="_blank">{s.licence.name}</a></li> : null;
      })}
    </ul>
  );

  return (
    <SimplePage
      lang={lang} current={null} group="company" tabs={false} aside={false} title={project.title}
      lead={head}
      crumbs={[{ label: t.crumb, href: PATH }]}
    >
      <div style={{ marginTop: 4 }}>
        <FollowButton slug={slug} following={following} signedIn={!!asker} signInHref={signInHref} t={t.follow} />
      </div>
      <SH2 no={1}>{t.sections.happening}</SH2>
      {happening}
      <SH2 no={2}>{t.sections.opportunity}</SH2>
      {opportunity}
      <SH2 no={3}>{t.sections.involved}</SH2>
      {involved}
      {watch && <><SH2 no={4}>{t.sections.watch}</SH2>{watch}</>}
      <SH2 no={5}>{t.sections.known} / {t.sections.missing}</SH2>
      {knownMissing}
      <SH2 no={6}>{t.sections.insights}</SH2>
      {insightBlock}
      <SH2 no={7} id="ask">{t.sections.ask}</SH2>
      <AskBox
        slug={slug} t={t.ask}
        access={!asker ? "signin" : asker.plan === "none" ? "upgrade" : "ok"}
        signIn={<a className="btn mint" href={signInHref}>{t.ask.signIn}</a>}
        upgrade={gate.btn("projects", t.insight.lockedCta, "btn mint", { plansClassName: "lnk" })}
        allowance={allowance} tradeOptions={tradeOptions} profileTrades={profileTrades} previous={previous}
      />
      <SH2 no={8}>{t.sections.changes}</SH2>
      {changes}
      <SH2 no={9} id="evidence">{t.sections.sources}</SH2>
      {evidenceList}
      {sourceList}
      <p className="pi-fine">{t.fine}</p>
    </SimplePage>
  );
}
