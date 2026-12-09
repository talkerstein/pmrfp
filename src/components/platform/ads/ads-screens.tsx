import Image from "next/image";
import type { ReactNode } from "react";
import Link from "@/i18n/link";
import { Money } from "@/components/v3-pages/price";
import { Acts, Av, Ic, Row, Tile, type FeedIcon, type FeedT } from "@/components/platform/feed/feed-kit";
import { DemoChips, DemoSwitch, DemoToggle } from "@/components/platform/feed/feed-widgets";
import { AD_FORMATS, ADS_HOME, type AdScreen } from "@/lib/platform/demo/ads";
import { FEED_GRID, FEED_PHOTO, TINT } from "@/lib/platform/demo/feed";
import { PRICING } from "@/lib/site";
import type { getDictionary } from "@/i18n/dictionaries";
import type { Locale } from "@/i18n/config";
import { fmt, formatNumber } from "@/i18n/format";

/**
 * The "Advertise with us" screens (canvas boards D-AdvertiseMenu and X-*).
 * Two formats are real and hand off to the live pages: the trade-and-province
 * sponsorship (/platform/advertise, which holds the real slots and prices)
 * and the Featured plan (real price, live checkout). The other formats are
 * proposed: every rate reads "Rate not set" and nothing is booked or charged.
 */
export type AdsT = ReturnType<typeof getDictionary>["platformAds"];
export interface AdsProps { t: AdsT; feed: FeedT; lang: Locale; kit: { open: number; winners: number; country: string } }

const Rate = ({ t }: { t: AdsT }) => <span className="pf-tag amber">{t.noRate}</span>;
const LiveTag = ({ t }: { t: AdsT }) => <span className="pf-tag green">{t.live}</span>;
const Big = ({ children }: { children: ReactNode }) => <strong style={{ fontFamily: "var(--pf-fp)", fontSize: 30, lineHeight: 1 }}>{children}</strong>;
const Seg = ({ n }: { n: number }) => <div className="fd-seg">{[1, 2, 3, 4].map((i) => <i key={i} className={i <= n ? "on" : undefined} />)}</div>;

function Frame({ t, title, back, on, wide, demo = true, children }: { t: AdsT; title: string; back?: string; on?: string; wide?: boolean; demo?: boolean; children: ReactNode }) {
  const nav: [string, string, string][] = [
    ["menu", ADS_HOME, t.nav.menu],
    ["formats", "/platform/ads/formats", t.nav.formats],
    ["manager", "/platform/ads/manager", t.nav.manager],
    ["specs", "/platform/ads/specs", t.nav.specs],
    ["kit", "/platform/ads/media-kit", t.nav.kit],
  ];
  return (
    <div className="fd" style={wide ? { maxWidth: 1000 } : undefined}>
      <div className="fd-top">
        {back && <Link href={back} className="fd-ic" aria-label={t.back}><Ic name="back" /></Link>}
        <h1 className="t" style={{ margin: 0 }}>{title}</h1>
        {demo ? <><span className="fd-demo">{t.demo}</span><span className="fd-mu">{t.demoNote}</span></> : <LiveTag t={t} />}
      </div>
      <nav className="fd-nav" aria-label={t.menu.metaTitle}>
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

export function AdsMenu({ t }: AdsProps) {
  const m = t.menu;
  return (
    <Frame t={t} title={m.metaTitle} on="menu" wide>
      <div className="pf-steps" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(280px, 100%), 1fr))", gap: 16, alignItems: "start" }}>
        <Hero eyebrow={m.eyebrow} a={m.h1a} b={m.h1b} sub={m.sub}>
          <span className="fd-mu">{m.labelled}</span>
          <Link href="/platform/ads/boost-1" className="pf-btn mint" style={{ alignSelf: "flex-start" }}>{t.formats.items[0].t}</Link>
        </Hero>
        {m.groups.map((g, gi) => (
          <div key={g} className="fd-pc fd-s">
            <span className="pf-mo" style={{ fontSize: 11 }}>{g}</span>
            <div>
              {AD_FORMATS.map((f, i) => f.group === gi && (
                <Row key={f.slug} href={`/platform/ads/${f.slug}`} lead={<Tile icon={f.icon} bg={f.tint} />} title={t.formats.items[i].t} sub={t.formats.items[i].d} right={f.live ? <LiveTag t={t} /> : undefined} />
              ))}
            </div>
            {gi === 2 && (
              <div className="pf-stack" style={{ gap: 8 }}>
                <Link href="/platform/ads/manager" style={{ fontWeight: 700 }}>{t.nav.manager}</Link>
                <Link href="/platform/ads/specs" style={{ fontWeight: 700 }}>{t.nav.specs}</Link>
                <Link href="/platform/ads/media-kit" style={{ fontWeight: 700 }}>{t.nav.kit}</Link>
                <Link href="/platform/ads/billing" style={{ fontWeight: 700 }}>{m.billing}</Link>
              </div>
            )}
          </div>
        ))}
      </div>
    </Frame>
  );
}

function Formats({ t }: AdsProps) {
  return (
    <Frame t={t} title={t.formats.metaTitle} back={ADS_HOME} on="formats">
      <h2 className="pf-h" style={{ fontSize: 26 }}>{t.formats.h}</h2>
      <div className="fd-g2">
        {AD_FORMATS.map((f, i) => (
          <Link key={f.slug} href={`/platform/ads/${f.slug}`} className="fd-pc fd-s" style={{ textDecoration: "none", color: "inherit" }}>
            <Tile icon={f.icon} bg={f.tint} />
            <strong>{t.formats.items[i].t}</strong>
            <span style={{ marginTop: "auto" }}>{f.live ? <LiveTag t={t} /> : <Rate t={t} />}</span>
          </Link>
        ))}
      </div>
      <div className="fd-soft fd-mu">{t.formats.note}</div>
    </Frame>
  );
}

function Featured({ t, lang }: AdsProps) {
  const f = t.featured;
  const [a, b] = f.price.split("{price}");
  return (
    <Frame t={t} title={f.top} back={ADS_HOME} on="formats" demo={false}>
      <h2 className="pf-h" style={{ fontSize: 26 }}>{f.h}</h2>
      <span className="fd-mu">{f.sub}</span>
      {f.rows.map((r, i) => (
        <div key={i} className="fd-pc fd-s" style={i === 0 ? { border: "2px solid var(--pf-card)" } : undefined}>
          {i === 0 && <span className="pf-tag navy" style={{ alignSelf: "flex-start" }}>{f.tag}</span>}
          <div className="fd-r"><Av size={44} letter={i === 0 ? "Y" : "C"} bg={i === 0 ? TINT.mint : TINT.grey} /><span><strong>{i === 0 ? t.you : t.company}</strong><br /><span className="fd-mu">{r}</span></span></div>
        </div>
      ))}
      <div className="fd-soft"><strong>{a}<Money cad={PRICING.featuredMonthly} lang={lang} />{b}</strong><span className="fd-mu">{f.priceNote}</span></div>
      <Link href="/platform/checkout?plan=featured" className="pf-btn" style={{ minHeight: 48 }}>{f.cta}</Link>
      <Link href="/platform/trade-pro" className="pf-btn out" style={{ minHeight: 48 }}>{f.more}</Link>
    </Frame>
  );
}

function Slot({ t }: AdsProps) {
  const s = t.slot;
  return (
    <Frame t={t} title={s.top} back={ADS_HOME} on="formats" demo={false}>
      <Hero eyebrow={s.eyebrow} a={s.h1a} b={s.h1b} sub={s.sub} />
      <strong style={{ fontSize: 13 }}>{s.trade}</strong>
      <DemoChips items={s.trades} label={s.trade} />
      <strong style={{ fontSize: 13 }}>{s.province}</strong>
      <DemoChips items={s.provinces} label={s.province} />
      <div className="fd-mint"><strong>{s.liveT}</strong><span>{s.liveB}</span></div>
      <Link href="/platform/advertise" className="pf-btn" style={{ minHeight: 48 }}>{s.cta}</Link>
    </Frame>
  );
}

function SupplierCard({ t }: AdsProps) {
  const s = t.supplierCard;
  return (
    <Frame t={t} title={s.top} back={ADS_HOME} on="formats">
      <h2 className="pf-h" style={{ fontSize: 26 }}>{s.h}</h2>
      <div className="fd-navy"><span className="pf-mo" style={{ color: "var(--pf-mint)", fontSize: 11 }}>{s.tender}</span><strong style={{ fontSize: 18 }}>{s.tenderTitle}</strong><span className="fd-mu">{s.tenderMeta}</span></div>
      <div className="fd-pc fd-s" style={{ border: "2px solid var(--pf-card)" }}>
        <span className="pf-tag amber" style={{ alignSelf: "flex-start" }}>{s.tag}</span>
        <div className="fd-r"><Av size={44} letter="Y" bg={TINT.amber} /><span className="fd-g"><strong>{t.you}</strong><br /><span className="fd-mu">{s.line}</span></span><span className="pf-btn sm" aria-disabled>{s.quote}</span></div>
      </div>
      <span className="fd-mu">{s.note}</span>
      <Rate t={t} />
      <Link href="/platform/supplier" className="pf-btn" style={{ minHeight: 48 }}>{s.cta}</Link>
    </Frame>
  );
}

function Digest({ t }: AdsProps) {
  const d = t.digest;
  const tender = <div className="fd-soft" style={{ margin: "0 12px" }}><strong>{d.tender}</strong><span className="fd-mu">{d.closes}</span></div>;
  return (
    <Frame t={t} title={d.top} back={ADS_HOME} on="formats">
      <div className="fd-pc pf-stack" style={{ gap: 10, paddingBottom: 12 }}>
        <div style={{ background: "var(--pf-navy)", color: "#fff", padding: 16 }}><span className="pf-mo" style={{ color: "var(--pf-mint)", fontSize: 11 }}>{d.band}</span><br /><strong style={{ fontFamily: "var(--pf-fp)", fontSize: 20 }}>{d.week}</strong></div>
        {tender}
        <div className="fd-mint" style={{ margin: "0 12px" }}><span className="pf-mo" style={{ fontSize: 11, color: "inherit" }}>{t.sponsored}</span><strong>{d.card}</strong><span className="pf-btn sm" style={{ alignSelf: "flex-start" }} aria-disabled>{d.button}</span></div>
        {tender}
      </div>
      <h2 className="pf-h" style={{ fontSize: 22 }}>{d.h}</h2>
      <span className="fd-mu">{d.sub}</span>
      <div className="fd-g2">{d.stats.map((s, i) => <div key={s} className="fd-soft"><Big>{i === 0 ? "[n]" : "[n]%"}</Big>{s}</div>)}</div>
      <Rate t={t} />
      <Link href="/contact" className="pf-btn" style={{ minHeight: 48 }}>{d.cta}</Link>
    </Frame>
  );
}

function SponsoredPost({ t, feed }: AdsProps) {
  const p = t.post;
  const meta: [FeedIcon, string][] = [["people", TINT.mint], ["tag", TINT.amber], ["chart", TINT.lilac]];
  return (
    <Frame t={t} title={p.metaTitle} back={ADS_HOME} on="formats">
      <h2 className="pf-h" style={{ fontSize: 22 }}>{p.h}</h2>
      <article className="fd-pc">
        <div className="fd-r" style={{ padding: "12px 16px" }}><Av letter="Y" bg={TINT.amber} /><span className="fd-g"><strong>{t.you}</strong><br /><span className="fd-mu">{t.sponsored}</span></span><Ic name="dots" /></div>
        <Image src={FEED_PHOTO.supplier.src} alt={FEED_PHOTO.supplier.alt} width={1200} height={800} className="fd-pimg wide" />
        <div className="fd-r" style={{ justifyContent: "space-between", padding: "12px 16px", background: "var(--pf-mint)", color: "var(--pf-card)", fontWeight: 700 }}>{p.cta}<span aria-hidden>›</span></div>
        <Acts t={feed} />
        <div style={{ padding: "6px 16px 14px" }}><strong>{t.you}</strong> {p.body}</div>
      </article>
      <div className="fd-pc fd-s"><div>{p.rows.map((r, i) => <Row key={r.t} lead={<Tile icon={meta[i][0]} bg={meta[i][1]} />} title={r.t} sub={r.d} />)}</div></div>
      <Rate t={t} />
      <Link href="/platform/ads/boost-1" className="pf-btn" style={{ minHeight: 48 }}>{p.create}</Link>
    </Frame>
  );
}

function SponsoredStory({ t }: AdsProps) {
  const s = t.story;
  return (
    <Frame t={t} title={s.metaTitle} back={ADS_HOME} on="formats">
      <div className="fd-full">
        <Image src={FEED_PHOTO.hvac.src} alt={FEED_PHOTO.hvac.alt} width={1200} height={1600} />
        <div className="ov">
          <div className="fd-seg"><i style={{ height: 3, background: "#fff" }} /></div>
          <div className="fd-r"><Av size={36} letter="Y" bg={TINT.mint} /><span><strong>{t.you}</strong><br /><span style={{ fontSize: 12 }}>{t.sponsored}</span></span><span className="fd-demo">{t.demo}</span><span className="fd-g" /><Link href={ADS_HOME} aria-label={s.close} style={{ color: "#fff" }}><Ic name="x" /></Link></div>
          <span className="fd-g" />
          <strong style={{ fontFamily: "var(--pf-fp)", fontSize: 32, lineHeight: 1.08 }}>{s.h}</strong>
          <span>{s.sub}</span>
          <Link href="/platform/ads/boost-1" className="pf-btn mint">{s.cta}</Link>
        </div>
      </div>
      <Rate t={t} />
    </Frame>
  );
}

function MediaKit({ t, lang, kit }: AdsProps) {
  const k = t.kit;
  // A zero means the board could not be read (or is empty): show no number rather than a wrong one.
  const n = [kit.open > 0 ? formatNumber(kit.open, lang) : null, kit.winners > 0 ? formatNumber(kit.winners, lang) : null, null, null];
  return (
    <Frame t={t} title={k.metaTitle} back={ADS_HOME} on="kit" demo={false}>
      <Hero eyebrow={k.eyebrow} a={k.h1a} b={k.h1b} sub={k.sub} />
      <div className="fd-g2">
        {k.stats.map((s, i) => (
          <div key={s} className={i === 0 ? "fd-mint" : "fd-soft"}>
            {n[i] ? <Big>{n[i]}</Big> : <span className="pf-tag line" style={{ alignSelf: "flex-start" }}>{k.notHere}</span>}
            {fmt(s, { country: kit.country })}
          </div>
        ))}
      </div>
      <span className="fd-mu">{k.foot}</span>
      <Link href="/contact" className="pf-btn" style={{ minHeight: 48 }}>{k.ask}</Link>
      <span className="pf-btn out" aria-disabled style={{ opacity: 0.6, minHeight: 48 }}>{k.download}</span>
      <span className="fd-mu">{k.noKit}</span>
    </Frame>
  );
}

function Boost1({ t }: AdsProps) {
  const s = t.boost.s1;
  return (
    <Frame t={t} title={t.boost.metaTitle} back={ADS_HOME} on="menu">
      <div className="fd-pc fd-s">
        <Seg n={1} />
        <h2 className="pf-h" style={{ fontSize: 26 }}>{s.h}</h2>
        <span className="fd-mu">{s.sub}</span>
        <div className="fd-g3" style={{ gap: 6 }}>
          {FEED_GRID.slice(0, 6).map((p, i) => (
            <span key={p.src} style={{ position: "relative", borderRadius: 12, overflow: "hidden", outline: i === 0 ? "3px solid var(--pf-card)" : undefined, outlineOffset: -3 }}>
              <Image src={p.src} alt={p.alt} width={400} height={400} />
              {i === 0 && <span aria-hidden style={{ position: "absolute", top: 6, right: 6, width: 24, height: 24, borderRadius: 12, background: "var(--pf-card)", color: "var(--pf-mint)", display: "grid", placeItems: "center" }}><Ic name="check" size={14} /></span>}
            </span>
          ))}
        </div>
        <Link href="/platform/ads/boost-2" className="pf-btn" style={{ minHeight: 48 }}>{s.next}</Link>
      </div>
    </Frame>
  );
}

function Boost2({ t }: AdsProps) {
  const s = t.boost.s2;
  return (
    <Frame t={t} title={t.boost.metaTitle} back="/platform/ads/boost-1" on="menu">
      <div className="fd-pc fd-s">
        <Seg n={2} />
        <h2 className="pf-h" style={{ fontSize: 26 }}>{s.h}</h2>
        {([[s.who, s.whos], [s.where, s.wheres], [s.type, s.types]] as const).map(([l, items]) => (
          <div key={l} className="pf-stack" style={{ gap: 6 }}><strong style={{ fontSize: 13 }}>{l}</strong><DemoChips items={[...items]} label={l} /></div>
        ))}
        <div className="fd-soft"><strong>{s.reach}</strong><span className="fd-mu">{s.reachNote}</span></div>
        <Link href="/platform/ads/boost-3" className="pf-btn" style={{ minHeight: 48 }}>{s.next}</Link>
      </div>
    </Frame>
  );
}

function Boost3({ t }: AdsProps) {
  const s = t.boost.s3;
  return (
    <Frame t={t} title={t.boost.metaTitle} back="/platform/ads/boost-2" on="menu">
      <div className="fd-pc fd-s">
        <Seg n={3} />
        <h2 className="pf-h" style={{ fontSize: 26 }}>{s.h}</h2>
        <strong style={{ fontSize: 13 }}>{s.budget}</strong>
        <DemoChips items={s.budgets} label={s.budget} />
        <strong style={{ fontSize: 13 }}>{s.run}</strong>
        <DemoChips items={s.runs} label={s.run} />
        <div className="fd-r"><span className="fd-g"><strong>{s.cap.t}</strong><br /><span className="fd-mu">{s.cap.d}</span></span><DemoSwitch label={s.cap.t} start /></div>
        <div className="fd-soft fd-mu">{s.note}</div>
        <Link href="/platform/ads/boost-4" className="pf-btn" style={{ minHeight: 48 }}>{s.next}</Link>
      </div>
    </Frame>
  );
}

function Boost4({ t }: AdsProps) {
  const s = t.boost.s4;
  return (
    <Frame t={t} title={t.boost.metaTitle} back="/platform/ads/boost-3" on="menu">
      <div className="fd-pc fd-s">
        <Seg n={4} />
        <h2 className="pf-h" style={{ fontSize: 26 }}>{s.h}</h2>
        <div className="fd-soft fd-r" style={{ flexDirection: "row" }}>
          <Image src={FEED_PHOTO.roof.src} alt="" width={128} height={128} style={{ width: 64, height: 64, borderRadius: 12, objectFit: "cover" }} />
          <span><strong>{s.post}</strong><br /><span className="fd-mu">{s.meta}</span></span>
        </div>
        <div className="fd-navy">
          <div className="fd-r" style={{ justifyContent: "space-between" }}><span>{s.line}</span><strong>{t.noRate}</strong></div>
          <div className="fd-r" style={{ justifyContent: "space-between", borderTop: "1px solid #383C72", paddingTop: 8 }}><strong>{s.due}</strong><strong style={{ fontFamily: "var(--pf-fp)", fontSize: 22, color: "var(--pf-mint)" }}>{t.noRate}</strong></div>
        </div>
        <span className="fd-mu">{s.foot}</span>
        <span className="pf-tag amber" style={{ alignSelf: "flex-start" }}>{s.notYet}</span>
        <Link href="/platform/ads/boosted" className="pf-btn" style={{ minHeight: 48 }}>{s.pay}</Link>
      </div>
    </Frame>
  );
}

function Boosted({ t }: AdsProps) {
  const d = t.boost.done;
  return (
    <Frame t={t} title={d.metaTitle} on="menu">
      <div className="fd-navy" style={{ alignItems: "center", textAlign: "center", padding: "36px 16px" }}>
        <span className="fd-tile" style={{ width: 72, height: 72, background: TINT.mint, borderRadius: 22 }} aria-hidden><Ic name="megaphone" size={34} /></span>
        <h2 className="pf-h" style={{ fontSize: 32, color: "#fff" }}>{d.h1a} <span className="pf-hl">{d.h1b}</span></h2>
        <span className="fd-mu" style={{ fontSize: 15 }}>{d.sub}</span>
        <span className="pf-tag amber">{d.demo}</span>
      </div>
      <div className="fd-pc fd-s"><div>
        <Row href="/platform/ads/campaign" lead={<Tile icon="chart" bg={TINT.mint} />} title={d.rows[0].t} sub={d.rows[0].d} />
        <Row href="/platform/automations/missed-call" lead={<Tile icon="bolt" bg={TINT.amber} />} title={d.rows[1].t} sub={d.rows[1].d} />
      </div></div>
      <Link href="/platform/ads/manager" className="pf-btn" style={{ minHeight: 48 }}>{d.manager}</Link>
    </Frame>
  );
}

function Campaign({ t }: AdsProps) {
  const c = t.campaign;
  const look = ["fd-mint", "fd-soft", "fd-soft", "fd-mint"];
  return (
    <Frame t={t} title={c.top} back="/platform/ads/manager" on="manager">
      <div className="fd-r">
        <Image src={FEED_PHOTO.roof.src} alt="" width={128} height={128} style={{ width: 64, height: 64, borderRadius: 12, objectFit: "cover" }} />
        <span><strong style={{ fontFamily: "var(--pf-fp)", fontSize: 18 }}>{c.name}</strong><br /><span className="pf-tag green">{c.status}</span></span>
      </div>
      <div className="fd-g2">{c.stats.map((s, i) => <div key={s} className={look[i]} style={i === 3 ? { background: TINT.amber } : undefined}><Big>[n]</Big>{s}</div>)}</div>
      <div className="fd-pc fd-s">
        <strong>{c.whoT}</strong>
        {c.who.map((w) => (
          <div key={w} className="pf-stack" style={{ gap: 4 }}>
            <span className="fd-r" style={{ justifyContent: "space-between" }}><span>{w}</span><span className="pf-mo" style={{ letterSpacing: 0 }}>[n]%</span></span>
            <span style={{ height: 8, borderRadius: 4, background: "var(--pf-line-soft)" }} />
          </div>
        ))}
      </div>
      <div className="fd-r">
        <DemoToggle off={c.pause} on={c.paused} className="pf-btn out fd-g" onClassName="pf-btn fd-g" style={{ minHeight: 48 }} />
        <Link href="/platform/ads/boost-3" className="pf-btn fd-g" style={{ minHeight: 48 }}>{c.extend}</Link>
      </div>
      <span className="fd-mu">{c.foot}</span>
    </Frame>
  );
}

function Manager({ t }: AdsProps) {
  const m = t.manager;
  const leads: ReactNode[] = [
    <Image key="0" src={FEED_PHOTO.roof.src} alt="" width={96} height={96} style={{ width: 48, height: 48, borderRadius: 10, objectFit: "cover" }} />,
    <Tile key="1" icon="pin" bg={TINT.coral} />,
    <Image key="2" src={FEED_PHOTO.hvac.src} alt="" width={96} height={96} style={{ width: 48, height: 48, borderRadius: 10, objectFit: "cover" }} />,
  ];
  return (
    <Frame t={t} title={m.metaTitle} back={ADS_HOME} on="manager">
      <div className="fd-g2">{m.stats.map((s, i) => <div key={s} className={i === 0 ? "fd-mint" : "fd-soft"}><Big>[n]</Big>{s}</div>)}</div>
      <DemoChips items={m.chips} label={m.metaTitle} />
      <div className="fd-pc fd-s"><div>
        {m.rows.map((r, i) => <Row key={r.t} href="/platform/ads/campaign" lead={leads[i]} title={r.t} sub={r.d} right={<span className={`pf-tag ${i === 2 ? "amber" : "green"}`}>{r.tag}</span>} />)}
      </div></div>
      <Link href={ADS_HOME} className="pf-btn" style={{ minHeight: 48 }}>{m.add}</Link>
      <Link href="/platform/ads/billing" className="pf-btn out" style={{ minHeight: 48 }}>{m.billing}</Link>
    </Frame>
  );
}

function Billing({ t }: AdsProps) {
  const b = t.billing;
  const meta: [FeedIcon, string][] = [["megaphone", TINT.mint], ["pin", TINT.coral], ["news", TINT.amber]];
  return (
    <Frame t={t} title={b.top} back="/platform/ads/manager" on="manager">
      <h2 className="pf-h" style={{ fontSize: 26 }}>{b.metaTitle}</h2>
      <div className="fd-navy"><span className="pf-mo" style={{ color: "var(--pf-mint)", fontSize: 11 }}>{b.month}</span><Big>{b.amount}</Big><span className="fd-mu">{b.card}</span></div>
      <div className="fd-pc fd-s"><div>
        {b.rows.map((r, i) => <Row key={r.t} lead={<Tile icon={meta[i][0]} bg={meta[i][1]} />} title={r.t} sub={r.d} right={<strong>{b.amount}</strong>} />)}
      </div></div>
      <span className="pf-btn out" aria-disabled style={{ opacity: 0.6, minHeight: 48 }}>{b.receipts}</span>
      <div className="fd-soft"><span>{b.real}</span><Link href="/platform/billing" style={{ fontWeight: 700 }}>{b.realCta}</Link></div>
      <span className="fd-mu">{b.foot}</span>
    </Frame>
  );
}

function Specs({ t }: AdsProps) {
  const s = t.specs;
  const meta: [FeedIcon, string][] = [["grid", TINT.mint], ["play", TINT.amber], ["pin", TINT.lilac], ["news", TINT.coral]];
  return (
    <Frame t={t} title={s.top} back={ADS_HOME} on="specs">
      <h2 className="pf-h" style={{ fontSize: 26 }}>{s.h}</h2>
      <span className="fd-mu">{s.proposed}</span>
      <div className="fd-pc fd-s"><div>{s.rows.map((r, i) => <Row key={r.t} lead={<Tile icon={meta[i][0]} bg={meta[i][1]} />} title={r.t} sub={r.d} />)}</div></div>
      <div className="fd-soft"><strong>{s.rulesT}</strong><span className="fd-mu">{s.rules}</span></div>
      <Link href="/platform/ads/media-kit" className="pf-btn out" style={{ minHeight: 48 }}>{s.cta}</Link>
    </Frame>
  );
}

export const AD_SCREEN: Record<AdScreen, { title: (t: AdsT) => string; render: (p: AdsProps) => ReactNode }> = {
  formats: { title: (t) => t.formats.metaTitle, render: (p) => <Formats {...p} /> },
  featured: { title: (t) => t.featured.metaTitle, render: (p) => <Featured {...p} /> },
  slot: { title: (t) => t.slot.metaTitle, render: (p) => <Slot {...p} /> },
  "supplier-card": { title: (t) => t.supplierCard.metaTitle, render: (p) => <SupplierCard {...p} /> },
  digest: { title: (t) => t.digest.metaTitle, render: (p) => <Digest {...p} /> },
  "sponsored-post": { title: (t) => t.post.metaTitle, render: (p) => <SponsoredPost {...p} /> },
  "sponsored-story": { title: (t) => t.story.metaTitle, render: (p) => <SponsoredStory {...p} /> },
  "media-kit": { title: (t) => t.kit.metaTitle, render: (p) => <MediaKit {...p} /> },
  "boost-1": { title: (t) => t.boost.metaTitle, render: (p) => <Boost1 {...p} /> },
  "boost-2": { title: (t) => t.boost.metaTitle, render: (p) => <Boost2 {...p} /> },
  "boost-3": { title: (t) => t.boost.metaTitle, render: (p) => <Boost3 {...p} /> },
  "boost-4": { title: (t) => t.boost.metaTitle, render: (p) => <Boost4 {...p} /> },
  boosted: { title: (t) => t.boost.done.metaTitle, render: (p) => <Boosted {...p} /> },
  campaign: { title: (t) => t.campaign.metaTitle, render: (p) => <Campaign {...p} /> },
  manager: { title: (t) => t.manager.metaTitle, render: (p) => <Manager {...p} /> },
  billing: { title: (t) => t.billing.metaTitle, render: (p) => <Billing {...p} /> },
  specs: { title: (t) => t.specs.metaTitle, render: (p) => <Specs {...p} /> },
};
