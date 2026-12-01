import type { ReactNode } from "react";
import Link from "@/i18n/link";
import { RuleBuilder } from "@/components/platform/auto/auto-widgets";
import { Ic, Row, Tile, type FeedIcon } from "@/components/platform/feed/feed-kit";
import { DemoChips, DemoSwitch, DemoToggle } from "@/components/platform/feed/feed-widgets";
import { AUTOMATIONS, AUTO_HOME, automationIndex, type AutoPage } from "@/lib/platform/demo/automations";
import { TINT } from "@/lib/platform/demo/feed";
import { WEBSITE_MONTHLY_CAD } from "@/lib/platform/website";
import type { getDictionary } from "@/i18n/dictionaries";
import { fmt } from "@/i18n/format";

/**
 * The automations store demo (canvas boards D-Automations and A-*). A
 * proposed product: no automation runs, nothing is connected, sent or
 * charged, and every price reads "Price not set". Buttons only move between
 * the demo screens or change what the page shows.
 */
export type AutoT = ReturnType<typeof getDictionary>["platformAuto"];
interface P { t: AutoT }

const Price = ({ t }: P) => <span className="pf-tag amber">{t.noPrice}</span>;
const icon = (i: number): FeedIcon => AUTOMATIONS[i].icon;

function Frame({ t, title, back, on, wide, children }: P & { title: string; back?: string; on?: string; wide?: boolean; children: ReactNode }) {
  const nav: [string, string, string][] = [
    ["store", AUTO_HOME, t.nav.store],
    ["mine", "/platform/automations/mine", t.nav.mine],
    ["bundles", "/platform/automations/bundles", t.nav.bundles],
    ["log", "/platform/automations/log", t.nav.log],
    ["results", "/platform/automations/results", t.nav.results],
    ["templates", "/platform/automations/templates", t.nav.templates],
  ];
  return (
    <div className="fd" style={wide ? { maxWidth: 1160 } : undefined}>
      <div className="fd-top">
        {back && <Link href={back} className="fd-ic" aria-label={t.back}><Ic name="back" /></Link>}
        <h1 className="t" style={{ margin: 0 }}>{title}</h1>
        <span className="fd-demo">{t.demo}</span>
        <span className="fd-mu">{t.demoNote}</span>
      </div>
      <nav className="fd-nav" aria-label={t.store.metaTitle}>
        {nav.map(([k, href, label]) => <Link key={k} href={href} className={`fd-chip${on === k ? " on" : ""}`} aria-current={on === k ? "page" : undefined}>{label}</Link>)}
      </nav>
      {children}
    </div>
  );
}

const Hero = ({ eyebrow, a, b, sub, children }: { eyebrow: string; a: string; b: string; sub: string; children?: ReactNode }) => (
  <div className="fd-navy" style={{ padding: "20px 16px 22px" }}>
    <span className="pf-mo" style={{ color: "var(--pf-mint)", fontSize: 11 }}>{eyebrow}</span>
    <h2 className="pf-h" style={{ fontSize: 30, color: "#fff" }}>{a} <span className="pf-hl">{b}</span></h2>
    <span className="fd-mu" style={{ fontSize: 15 }}>{sub}</span>
    {children}
  </div>
);
const Seg = ({ n }: { n: number }) => <div className="fd-seg">{[1, 2, 3].map((i) => <i key={i} className={i <= n ? "on" : undefined} />)}</div>;

export function AutoStore({ t }: P) {
  const s = t.store;
  return (
    <Frame t={t} title={s.metaTitle} on="store" wide>
      <section className="pf-hero pf-wrap" style={{ borderRadius: 24, gap: 32, alignItems: "center" }}>
        <div className="pf-stack" style={{ flex: "1 1 480px", gap: 14 }}>
          <div className="pf-mo">{s.eyebrow}</div>
          <h2 className="pf-h" style={{ fontSize: 56, lineHeight: 1, letterSpacing: -2 }}>{s.h1a} <span className="pf-hl" style={{ borderRadius: 12, padding: "0 10px" }}>{s.h1b}</span></h2>
          <p className="pf-mu" style={{ margin: 0, fontSize: 17, maxWidth: 520 }}>{s.lead}</p>
          <div className="pf-wrap" style={{ gap: 10 }}>
            <a href="#all" className="pf-btn mint" style={{ minHeight: 48 }}>{s.browse}</a>
            <Link href="/platform/automations/done-for-you" className="pf-btn out-navy" style={{ minHeight: 48 }}>{s.setup}</Link>
          </div>
        </div>
        <div className="fd-mint pf-tilt" style={{ flex: "0 1 260px" }}>
          <span className="pf-mo" style={{ fontSize: 11, color: "inherit" }}>{s.sampleTag}</span>
          <strong>{s.sample}</strong>
        </div>
      </section>

      <section id="all" className="pf-steps" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(240px, 100%), 1fr))", gap: 14 }}>
        {AUTOMATIONS.map((a, i) => (
          <Link key={a.slug} href={`/platform/automations/${a.slug}`} className="fd-pc fd-s" style={{ textDecoration: "none", color: "inherit" }}>
            <Tile icon={a.icon} bg={a.tint} />
            <strong style={{ fontFamily: "var(--pf-fp)", fontSize: 19, lineHeight: 1.15 }}>{t.detail.items[i].t}</strong>
            <span className="fd-mu" style={{ fontSize: 14 }}>{t.detail.items[i].short}</span>
            <span style={{ marginTop: "auto" }}><Price t={t} /></span>
          </Link>
        ))}
      </section>

      <section className="pf-steps" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(280px, 100%), 1fr))", gap: 14 }}>
        <Link href="/platform/automations/property-managers" className="fd-navy" style={{ textDecoration: "none" }}>
          <span className="pf-mo" style={{ color: "var(--pf-mint)", fontSize: 11 }}>{s.pmTag}</span>
          <strong style={{ fontFamily: "var(--pf-fp)", fontSize: 22 }}>{s.pmT}</strong><span className="fd-mu">{s.pmB}</span>
        </Link>
        <Link href="/platform/automations/suppliers" className="fd-mint" style={{ textDecoration: "none" }}>
          <span className="pf-mo" style={{ fontSize: 11, color: "inherit" }}>{s.supTag}</span>
          <strong style={{ fontFamily: "var(--pf-fp)", fontSize: 22 }}>{s.supT}</strong><span>{s.supB}</span>
        </Link>
        <Link href="/platform/automations/bundles" className="fd-pc fd-s" style={{ textDecoration: "none", color: "inherit" }}>
          <span className="pf-mo" style={{ fontSize: 11 }}>{s.bundlesTag}</span>
          <strong style={{ fontFamily: "var(--pf-fp)", fontSize: 22 }}>{s.bundlesT}</strong><span className="fd-mu">{s.bundlesB}</span>
        </Link>
      </section>
      <Link href="/platform/automations/done-for-you" className="fd-mint" style={{ textDecoration: "none", maxWidth: 600 }}><strong>{s.ratherT}</strong><span>{s.ratherB}</span></Link>
    </Frame>
  );
}

function Detail({ t, i }: P & { i: number }) {
  const d = t.detail;
  const x = d.items[i];
  const a = AUTOMATIONS[i];
  const steps: [string, string, string, string][] = [["01", d.when, x.when, "#fff"], ["02", d.then, x.then, TINT.mint], ["03", d.result, x.result, TINT.amber]];
  return (
    <Frame t={t} title={d.top} back={AUTO_HOME} on="store">
      <div className="fd-navy" style={{ padding: "20px 16px 22px" }}>
        <div className="fd-r"><span className="fd-tile" style={{ width: 52, height: 52, background: a.tint }} aria-hidden><Ic name={a.icon} size={26} /></span><Price t={t} /></div>
        <h2 className="pf-h" style={{ fontSize: 28, color: "#fff" }}>{x.t}</h2>
        <span className="fd-mu" style={{ fontSize: 15 }}>{x.sub}</span>
      </div>
      <div className="fd-navy" style={{ gap: 0 }}>
        {steps.map(([n, l, v, bg], k) => (
          <div key={n}>
            {k > 0 && <i aria-hidden style={{ display: "block", width: 2, height: 12, background: "#5D60A6", marginLeft: 34 }} />}
            <div className="fd-r" style={{ background: bg, color: "var(--pf-card)", borderRadius: 16, padding: "12px 14px" }}>
              <span className="pf-num">{n}</span>
              <span><span className="pf-mo" style={{ fontSize: 11 }}>{l}</span><br /><strong>{v}</strong></span>
            </div>
          </div>
        ))}
      </div>
      <div className="fd-pc fd-s">
        <strong style={{ fontSize: 13 }}>{d.receive}</strong>
        <div className="fd-bub">{x.msg}</div>
        <strong style={{ fontSize: 13 }}>{d.need}</strong>
        <div>{x.needs.map((n) => <Row key={n} lead={<span className="fd-tile" style={{ width: 32, height: 32, background: "var(--pf-mint-soft)" }} aria-hidden><Ic name="check" size={16} /></span>} title={n} />)}</div>
        <div className="fd-soft fd-mu">{d.note}</div>
        <Link href="/platform/automations/setup-1" className="pf-btn" style={{ minHeight: 48 }}>{d.on}</Link>
        <Link href="/platform/automations/bundles" className="pf-btn out" style={{ minHeight: 48 }}>{d.bundle}</Link>
      </div>
    </Frame>
  );
}

function Bundles({ t }: P) {
  const b = t.bundles;
  const look = ["fd-pc fd-s", "fd-navy", "fd-mint"];
  const btn = ["pf-btn out", "pf-btn mint", "pf-btn"];
  const to = ["/platform/automations/checkout", "/platform/automations/checkout", "/platform/automations/done-for-you"];
  return (
    <Frame t={t} title={b.metaTitle} back={AUTO_HOME} on="bundles">
      <h2 className="pf-h" style={{ fontSize: 26 }}>{b.h}</h2>
      <span className="fd-mu">{b.sub}</span>
      {b.cards.map((c, i) => (
        <article key={c.t} className={look[i]}>
          <span className="pf-mo" style={{ fontSize: 11, color: i === 1 ? "var(--pf-mint)" : "inherit" }}>{c.tag}</span>
          <strong style={{ fontFamily: "var(--pf-fp)", fontSize: 22 }}>{c.t}</strong>
          <span><strong style={{ fontFamily: "var(--pf-fp)", fontSize: 24 }}>{t.noPrice}</strong></span>
          {c.items.map((x) => <span key={x}>- {x}</span>)}
          <Link href={to[i]} className={btn[i]} style={{ minHeight: 48 }}>{c.cta}</Link>
        </article>
      ))}
      <div className="fd-soft fd-mu">{fmt(b.foot, { price: `$${WEBSITE_MONTHLY_CAD} CAD` })}</div>
    </Frame>
  );
}

function Setup1({ t }: P) {
  const s = t.setup.s1;
  const meta: [FeedIcon, string, string][] = [["phone", TINT.mint, "navy"], ["mail", TINT.amber, "green"], ["calendar", TINT.lilac, ""]];
  return (
    <Frame t={t} title={t.setup.metaTitle} back="/platform/automations/missed-call" on="store">
      <div className="fd-pc fd-s">
        <Seg n={1} />
        <h2 className="pf-h" style={{ fontSize: 26 }}>{s.h}</h2>
        <span className="fd-mu">{s.sub}</span>
        <div>{s.rows.map((r, i) => <Row key={r.t} lead={<Tile icon={meta[i][0]} bg={meta[i][1]} />} title={r.t} sub={r.d} right={<span className={`pf-tag ${meta[i][2]}`}>{r.tag}</span>} />)}</div>
        <div className="fd-soft fd-mu">{s.note}</div>
        <Link href="/platform/automations/setup-2" className="pf-btn" style={{ minHeight: 48 }}>{s.next}</Link>
      </div>
    </Frame>
  );
}

function Setup2({ t }: P) {
  const s = t.setup.s2;
  return (
    <Frame t={t} title={t.setup.metaTitle} back="/platform/automations/setup-1" on="store">
      <div className="fd-pc fd-s">
        <Seg n={2} />
        <h2 className="pf-h" style={{ fontSize: 26 }}>{s.h}</h2>
        <div className="fd-bub me" style={{ maxWidth: "100%" }}>{s.msg}</div>
        <DemoChips items={s.tones} label={s.tone} />
        <label className="pf-stack" style={{ gap: 4 }}><strong style={{ fontSize: 13 }}>{s.sign}</strong><input className="fd-fld" defaultValue={s.signValue} /></label>
        {([[s.quiet, true], [s.contacts, false]] as const).map(([x, on]) => (
          <div key={x.t} className="fd-r"><span className="fd-g"><strong>{x.t}</strong>{x.d ? <><br /><span className="fd-mu">{x.d}</span></> : null}</span><DemoSwitch label={x.t} start={on} /></div>
        ))}
        <Link href="/platform/automations/setup-3" className="pf-btn" style={{ minHeight: 48 }}>{s.next}</Link>
      </div>
    </Frame>
  );
}

function Setup3({ t }: P) {
  const s = t.setup.s3;
  return (
    <Frame t={t} title={t.setup.metaTitle} back="/platform/automations/setup-2" on="store">
      <div className="fd-pc fd-s">
        <Seg n={3} />
        <h2 className="pf-h" style={{ fontSize: 26 }}>{s.h}</h2>
        <span className="fd-mu">{s.sub}</span>
        <div className="fd-navy" style={{ alignItems: "center", textAlign: "center", padding: 26 }}>
          <span className="fd-tile" style={{ width: 64, height: 64, background: TINT.mint }} aria-hidden><Ic name="phone" size={30} /></span>
          <strong>{s.waiting}</strong><span className="fd-mu">{s.waitingSub}</span>
        </div>
        <div>{s.checks.map((c, i) => (
          <Row key={c} lead={<span className="fd-tile" style={{ width: 32, height: 32, background: i < 2 ? "var(--pf-mint-soft)" : "var(--pf-amber-bg)" }} aria-hidden><Ic name={i < 2 ? "check" : "clock"} size={16} /></span>} title={c} sub={i === 2 ? s.pending : undefined} />
        ))}</div>
        <Link href="/platform/automations/live" className="pf-btn" style={{ minHeight: 48 }}>{s.ok}</Link>
        <Link href="/platform/automations/live" className="pf-btn out" style={{ minHeight: 48 }}>{s.skip}</Link>
      </div>
    </Frame>
  );
}

function Live({ t }: P) {
  const l = t.live;
  return (
    <Frame t={t} title={l.metaTitle} on="store">
      <div className="fd-navy" style={{ alignItems: "center", textAlign: "center", padding: "36px 16px" }}>
        <span className="fd-tile" style={{ width: 72, height: 72, background: TINT.mint, borderRadius: 22 }} aria-hidden><Ic name="check" size={34} /></span>
        <h2 className="pf-h" style={{ fontSize: 32, color: "#fff" }}>{l.h1a} <span className="pf-hl">{l.h1b}</span></h2>
        <span className="fd-mu" style={{ fontSize: 15 }}>{l.sub}</span>
        <span className="pf-tag amber">{l.demo}</span>
      </div>
      <div className="fd-pc fd-s">
        <span className="pf-mo" style={{ fontSize: 11 }}>{l.also}</span>
        <div>{[5, 1].map((i) => <Row key={i} href={`/platform/automations/${AUTOMATIONS[i].slug}`} lead={<Tile icon={icon(i)} bg={AUTOMATIONS[i].tint} />} title={t.detail.items[i].t} right={<span className="pf-btn sm">{l.add}</span>} />)}</div>
        <Link href="/platform/automations/mine" className="pf-btn" style={{ minHeight: 48 }}>{l.mine}</Link>
      </div>
    </Frame>
  );
}

function Checkout({ t }: P) {
  const c = t.checkout;
  return (
    <Frame t={t} title={c.metaTitle} back="/platform/automations/bundles" on="bundles">
      <h2 className="pf-h" style={{ fontSize: 26 }}>{c.h}</h2>
      <div className="fd-navy">
        <div className="fd-r" style={{ justifyContent: "space-between" }}><span>{c.line}</span><strong>{t.noPrice}</strong></div>
        <div className="fd-r" style={{ justifyContent: "space-between" }}><span>{c.setup}</span><strong>{c.setupValue}</strong></div>
        <div className="fd-r" style={{ justifyContent: "space-between", borderTop: "1px solid #383C72", paddingTop: 8 }}><strong>{c.due}</strong><strong style={{ fontFamily: "var(--pf-fp)", fontSize: 24, color: "var(--pf-mint)" }}>{t.noPrice}</strong></div>
      </div>
      <div className="fd-mint"><strong>{c.proT}</strong><span>{c.proB}</span></div>
      <div className="pf-stack" style={{ gap: 4 }}><strong style={{ fontSize: 13 }}>{c.card}</strong><span className="fd-fld">{c.cardValue}</span></div>
      <span className="pf-tag amber" style={{ alignSelf: "flex-start" }}>{c.notYet}</span>
      <Link href="/platform/automations/live" className="pf-btn" style={{ minHeight: 48 }}>{c.cta}</Link>
      <span className="fd-mu">{c.foot}</span>
    </Frame>
  );
}

function Mine({ t }: P) {
  const m = t.mine;
  const idx = [0, 1, 3, 4];
  const on = [true, true, false, true];
  return (
    <Frame t={t} title={m.metaTitle} back={AUTO_HOME} on="mine">
      <div className="fd-g2">
        <div className="fd-mint"><strong style={{ fontFamily: "var(--pf-fp)", fontSize: 30, lineHeight: 1 }}>[n]</strong>{m.ran}</div>
        <div className="fd-soft"><strong style={{ fontFamily: "var(--pf-fp)", fontSize: 30, lineHeight: 1 }}>[n]</strong>{m.leads}</div>
      </div>
      <div className="fd-pc fd-s"><div>
        {m.rows.map((r, i) => <Row key={r.t} lead={<Tile icon={icon(idx[i])} bg={AUTOMATIONS[idx[i]].tint} />} title={r.t} sub={r.d} right={<DemoSwitch label={r.t} start={on[i]} />} />)}
      </div></div>
      <Link href={AUTO_HOME} className="pf-btn" style={{ minHeight: 48 }}>{m.add}</Link>
      <Link href="/platform/automations/builder" className="pf-btn out" style={{ minHeight: 48 }}>{m.build}</Link>
    </Frame>
  );
}

function Log({ t }: P) {
  const l = t.log;
  const meta: [FeedIcon, string, string][] = [["phone", TINT.mint, "green"], ["star", TINT.amber, ""], ["phone", TINT.mint, "amber"], ["shield", TINT.sky, ""], ["mail", "var(--pf-red-bg)", "red"]];
  const row = (i: number) => <Row key={i} lead={<Tile icon={meta[i][0]} bg={meta[i][1]} />} title={l.rows[i].t} sub={l.rows[i].d} right={<span className={`pf-tag ${meta[i][2]}`}>{l.rows[i].tag}</span>} />;
  return (
    <Frame t={t} title={l.top} back="/platform/automations/mine" on="log">
      <DemoChips items={l.chips} label={l.top} />
      <div className="fd-pc fd-s">
        <span className="pf-mo" style={{ fontSize: 11 }}>{l.today}</span>
        <div>{[0, 1, 2].map(row)}</div>
        <span className="pf-mo" style={{ fontSize: 11 }}>{l.yesterday}</span>
        <div>{[3, 4].map(row)}</div>
        <div className="fd-soft fd-mu">{l.note}</div>
      </div>
    </Frame>
  );
}

function Results({ t }: P) {
  const r = t.results;
  const look = ["fd-mint", "fd-soft", "fd-soft", "fd-mint"];
  return (
    <Frame t={t} title={r.metaTitle} back="/platform/automations/mine" on="results">
      <h2 className="pf-h" style={{ fontSize: 26 }}>{r.h}</h2>
      <span className="fd-mu">{r.sub}</span>
      <div className="fd-g2">
        {r.tiles.map((x, i) => <div key={x} className={look[i]} style={i === 3 ? { background: TINT.amber } : undefined}><strong style={{ fontFamily: "var(--pf-fp)", fontSize: 30, lineHeight: 1 }}>[n]</strong>{x}</div>)}
      </div>
      <div className="fd-pc fd-s">
        <strong>{r.chartT}</strong>
        <div role="img" aria-label={r.chartAlt} className="fd-r" style={{ height: 90, alignItems: "flex-end", gap: 8 }}>
          {[30, 45, 40, 60, 55, 75].map((h, i) => <i key={i} style={{ flex: 1, height: `${h}%`, borderRadius: "6px 6px 0 0", background: "var(--pf-line-soft)" }} />)}
        </div>
        <span className="fd-mu">{r.chartNote}</span>
      </div>
      <span className="pf-btn out" aria-disabled style={{ opacity: 0.6, minHeight: 48 }}>{r.download}</span>
    </Frame>
  );
}

function Templates({ t }: P) {
  const x = t.templates;
  const meta: [FeedIcon, string][] = [["comment", TINT.mint], ["comment", TINT.amber], ["mail", TINT.lilac], ["mail", TINT.coral], ["comment", TINT.sky]];
  return (
    <Frame t={t} title={x.metaTitle} back="/platform/automations/mine" on="templates">
      <DemoChips items={x.chips} label={x.metaTitle} />
      <div className="fd-pc fd-s"><div>
        {x.rows.map((r, i) => <Row key={r.t} href="/platform/automations/setup-2" lead={<Tile icon={meta[i][0]} bg={meta[i][1]} />} title={r.t} sub={r.d} />)}
      </div></div>
      <Link href="/platform/automations/setup-2" className="pf-btn out" style={{ minHeight: 48 }}>{x.own}</Link>
    </Frame>
  );
}

function Builder({ t }: P) {
  const b = t.builder;
  return (
    <Frame t={t} title={b.metaTitle} back="/platform/automations/mine" on="mine">
      <div className="fd-pc fd-s">
        <h2 className="pf-h" style={{ fontSize: 26 }}>{b.h}</h2>
        <RuleBuilder preview={b.preview} groups={[{ label: b.when, items: b.whens, start: 1 }, { label: b.wait, items: b.waits, start: 2 }, { label: b.then, items: b.thens, start: 0 }]} />
        <Link href="/platform/automations/templates" className="pf-btn" style={{ minHeight: 48 }}>{b.pick}</Link>
        <span className="fd-mu">{b.foot}</span>
      </div>
    </Frame>
  );
}

function DoneForYou({ t }: P) {
  const d = t.done;
  return (
    <Frame t={t} title={d.metaTitle} back="/platform/automations/bundles" on="bundles">
      <Hero eyebrow={d.eyebrow} a={d.h1a} b={d.h1b} sub={d.sub} />
      <div className="fd-pc fd-s">
        <div>{d.steps.map((s, i) => <Row key={s.t} lead={<span className="pf-num">{String(i + 1).padStart(2, "0")}</span>} title={s.t} sub={s.d} />)}</div>
        <strong style={{ fontSize: 13 }}>{d.day}</strong>
        <DemoChips items={d.days} label={d.day} />
        <strong style={{ fontSize: 13 }}>{d.time}</strong>
        <DemoChips items={d.times} label={d.time} />
        <DemoToggle off={d.cta} on={d.notYet} className="pf-btn" onClassName="pf-btn out" style={{ minHeight: 48, height: "auto", padding: "10px 20px" }} />
        <Link href="/contact" style={{ fontWeight: 700 }}>{d.contact}</Link>
        <span className="fd-mu">{d.foot}</span>
      </div>
    </Frame>
  );
}

function ForPms({ t }: P) {
  const p = t.pms;
  const meta: [FeedIcon, string, string][] = [
    ["shield", TINT.mint, "/pm-dashboard/vendor-insurance"], ["doc", TINT.amber, "/platform/properties"], ["comment", TINT.lilac, "/platform/compare"],
    ["calendar", TINT.coral, "/platform/properties"], ["mail", TINT.sky, "/platform/properties"],
  ];
  return (
    <Frame t={t} title={p.top} back={AUTO_HOME} on="store">
      <Hero eyebrow={p.eyebrow} a={p.h1a} b={p.h1b} sub={p.sub} />
      <div className="fd-pc fd-s"><div>
        {p.rows.map((r, i) => <Row key={r.t} href={meta[i][2]} lead={<Tile icon={meta[i][0]} bg={meta[i][1]} />} title={r.t} sub={r.d} />)}
      </div></div>
      <Link href="/platform/properties" className="pf-btn" style={{ minHeight: 48 }}>{p.cta}</Link>
    </Frame>
  );
}

function ForSuppliers({ t }: P) {
  const s = t.suppliers;
  const meta: [FeedIcon, string, string][] = [
    ["bolt", TINT.mint, "/platform/supplier"], ["doc", TINT.amber, "/platform/supplier/quote"], ["repeat", TINT.lilac, "/platform/automations/quote-follow-up"], ["tag", TINT.coral, "/platform/feed/new"],
  ];
  return (
    <Frame t={t} title={s.top} back={AUTO_HOME} on="store">
      <Hero eyebrow={s.eyebrow} a={s.h1a} b={s.h1b} sub={s.sub} />
      <div className="fd-pc fd-s"><div>
        {s.rows.map((r, i) => <Row key={r.t} href={meta[i][2]} lead={<Tile icon={meta[i][0]} bg={meta[i][1]} />} title={r.t} sub={r.d} />)}
      </div></div>
      <Price t={t} />
      <Link href="/platform/supplier" className="pf-btn" style={{ minHeight: 48 }}>{s.cta}</Link>
    </Frame>
  );
}

const PAGES: Record<AutoPage, { title: (t: AutoT) => string; render: (p: P) => ReactNode }> = {
  bundles: { title: (t) => t.bundles.metaTitle, render: (p) => <Bundles {...p} /> },
  "setup-1": { title: (t) => t.setup.metaTitle, render: (p) => <Setup1 {...p} /> },
  "setup-2": { title: (t) => t.setup.metaTitle, render: (p) => <Setup2 {...p} /> },
  "setup-3": { title: (t) => t.setup.metaTitle, render: (p) => <Setup3 {...p} /> },
  live: { title: (t) => t.live.metaTitle, render: (p) => <Live {...p} /> },
  checkout: { title: (t) => t.checkout.metaTitle, render: (p) => <Checkout {...p} /> },
  mine: { title: (t) => t.mine.metaTitle, render: (p) => <Mine {...p} /> },
  log: { title: (t) => t.log.metaTitle, render: (p) => <Log {...p} /> },
  results: { title: (t) => t.results.metaTitle, render: (p) => <Results {...p} /> },
  templates: { title: (t) => t.templates.metaTitle, render: (p) => <Templates {...p} /> },
  builder: { title: (t) => t.builder.metaTitle, render: (p) => <Builder {...p} /> },
  "done-for-you": { title: (t) => t.done.metaTitle, render: (p) => <DoneForYou {...p} /> },
  "property-managers": { title: (t) => t.pms.metaTitle, render: (p) => <ForPms {...p} /> },
  suppliers: { title: (t) => t.suppliers.metaTitle, render: (p) => <ForSuppliers {...p} /> },
};

/** Title and body for one /platform/automations/<slug> screen, or null when the slug is unknown. */
export function autoScreen(slug: string, t: AutoT): { title: string; body: ReactNode } | null {
  const i = automationIndex(slug);
  if (i >= 0) return { title: t.detail.items[i].t, body: <Detail t={t} i={i} /> };
  const page = PAGES[slug as AutoPage];
  return page ? { title: page.title(t), body: page.render({ t }) } : null;
}
