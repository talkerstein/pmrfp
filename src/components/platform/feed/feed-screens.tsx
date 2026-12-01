import Image from "next/image";
import type { ReactNode } from "react";
import Link from "@/i18n/link";
import { Acts, Av, Demo, Frame, Grid3, Ic, Post, Row, Tile, type FeedT } from "@/components/platform/feed/feed-kit";
import { BeforeAfter, DemoChips, DemoSwitch, DemoToggle } from "@/components/platform/feed/feed-widgets";
import { daysUntil } from "@/lib/data/fomo";
import type { RfpListItem } from "@/lib/data/types";
import { PHOTOS } from "@/lib/photos";
import { deadlineTone } from "@/lib/platform/deadline";
import { FEED_BUILDINGS, FEED_GRID, FEED_HOME, FEED_PHOTO, TINT, type FeedScreen } from "@/lib/platform/demo/feed";
import { plural } from "@/i18n/format";

/**
 * The social feed demo screens (canvas boards D-Feed and S-*). All sample
 * data, except the tender cards: those are real open tenders, because a
 * made-up tender would look like real work. No screen posts, sends, follows
 * or stores anything; the buttons only change what the page shows.
 */
export interface ScreenProps { t: FeedT; tenders: RfpListItem[] }

const TONE = { now: "red", soon: "amber", later: "line" } as const;

/** A real open tender, drawn as a feed post. */
function TenderCard({ t, r }: { t: FeedT; r: RfpListItem }) {
  const d = daysUntil(r.deadline);
  return (
    <article className="fd-navy">
      <div className="fd-r">
        <Av letter="T" bg={TINT.mint} />
        <span className="fd-g"><strong>{t.home.tenderBy}</strong><br /><span className="fd-mu">{[t.home.tenderKind, r.categories[0]].filter(Boolean).join(" - ")}</span></span>
        <span className="pf-tag navy">{t.home.realTag}</span>
      </div>
      <strong style={{ fontFamily: "var(--pf-fp)", fontSize: 22, lineHeight: 1.1 }}>{r.title}</strong>
      <div className="pf-wrap" style={{ gap: 6 }}>
        {(r.city ?? r.province) && <span className="pf-tag">{r.city ?? r.province}</span>}
        <span className={`pf-tag ${TONE[deadlineTone(d)]}`} style={d !== null && d > 7 ? { color: "#fff", borderColor: "#5D60A6" } : undefined}>{d === null ? t.tenders.noDate : d <= 0 ? t.tenders.today : plural(d, t.tenders.left)}</span>
        <span className="pf-tag green">{t.home.source}</span>
      </div>
      <Link href={`/platform/tender/${r.slug}`} className="pf-btn mint">{t.home.openTender}</Link>
    </article>
  );
}

const Tabs = ({ items, label }: { items: string[]; label: string }) => <DemoChips items={items} label={label} />;
const Stat = ({ n, l, href }: { n: string; l: string; href?: string }) => {
  const inner = <><strong style={{ display: "block", fontFamily: "var(--pf-fp)", fontSize: 20 }}>{n}</strong><span className="fd-mu">{l}</span></>;
  return href ? <Link href={href} style={{ textAlign: "center", textDecoration: "none", color: "inherit" }}>{inner}</Link> : <span style={{ textAlign: "center" }}>{inner}</span>;
};

function ProfileHead({ t, avatar, name, sub, primary }: { t: FeedT; avatar: ReactNode; name: string; sub: string; primary: ReactNode }) {
  return (
    <div className="fd-s">
      <div className="fd-r" style={{ justifyContent: "space-between" }}>
        {avatar}
        <Stat n="[n]" l={t.profile.stats.posts} />
        <Stat n="[n]" l={t.profile.stats.followers} href="/platform/feed/followers" />
        <Stat n="[n]" l={t.profile.stats.following} />
      </div>
      <div><strong style={{ fontFamily: "var(--pf-fp)", fontSize: 17 }}>{name}</strong> <span className="pf-tag green">{t.profile.verified}</span><br /><span className="fd-mu">{sub}</span></div>
      <div className="fd-r">
        {primary}
        <DemoToggle off={t.act.follow} on={t.act.following} className="pf-btn out" onClassName="pf-btn" />
      </div>
    </div>
  );
}

export function FeedHome({ t, tenders }: ScreenProps) {
  const stories: [string, ReactNode, boolean][] = [
    [t.home.you, <Av key="a" size={56} letter="+" bg={TINT.grey} />, false],
    [t.exampleShort, <Av key="a" size={56} photo={FEED_PHOTO.roof} />, false],
    [t.who.gc, <Av key="a" size={56} photo={FEED_PHOTO.gc} />, false],
    [t.who.hvac, <Av key="a" size={56} photo={FEED_PHOTO.hvac} />, false],
    [t.who.supplier, <Av key="a" size={56} photo={FEED_PHOTO.supplier} />, true],
    [t.who.pm, <Av key="a" size={56} photo={FEED_PHOTO.pm} />, true],
    [t.who.cleaning, <Av key="a" size={56} photo={FEED_PHOTO.cleaning} />, true],
  ];
  const first = tenders[0];
  return (
    <div className="fd-cols">
      <Frame t={t} title={t.home.metaTitle} on="home">
        <div className="fd-pc fd-stories">
          {stories.map(([label, av, seen]) => (
            <Link key={label} href="/platform/feed/story"><span className={`fd-ring${seen ? " seen" : ""}`}>{av}</span>{label}</Link>
          ))}
        </div>
        <Post t={t} name={t.example} meta={t.home.post1Meta} photo={FEED_PHOTO.roof} body={t.home.post1} avatar={<Av photo={FEED_PHOTO.roof} />} />
        {first && <TenderCard t={t} r={first} />}
        <Post t={t} name={t.who.supplierName} meta={t.home.sponsored} photo={FEED_PHOTO.supplier} body={t.home.sponsoredBody} avatar={<Av letter="S" bg={TINT.amber} />} cta={{ href: "/platform/feed/supplier", label: t.home.sponsoredCta }} />
        <Post t={t} name={t.who.hvac} meta={t.home.post2Meta} photo={FEED_PHOTO.hvac} body={t.home.post2} avatar={<Av photo={FEED_PHOTO.hvac} />} />
      </Frame>
      <aside className="fd-rail">
        <div className="fd-navy">
          <span className="pf-mo" style={{ color: "var(--pf-mint)", fontSize: 11 }}>{t.home.closing}</span>
          {first ? (
            <>
              <strong>{first.title}</strong>
              <span className="fd-mu">{[first.categories[0], first.city ?? first.province].filter(Boolean).join(" - ")}</span>
              <Link href={`/platform/tender/${first.slug}`} className="pf-btn mint sm" style={{ alignSelf: "flex-start" }}>{t.home.openTender}</Link>
            </>
          ) : <span className="fd-mu">{t.home.noTender}</span>}
        </div>
        <div className="fd-pc fd-s">
          <span className="pf-tag amber" style={{ alignSelf: "flex-start" }}>{t.home.sponsored}</span>
          <div className="fd-r"><Av letter="S" bg={TINT.amber} /><span><strong>{t.who.sponsor}</strong><br /><span className="fd-mu">{t.home.sponsorMeta}</span></span></div>
          <Link href="/platform/advertise" className="fd-mu">{t.home.advertise}</Link>
        </div>
      </aside>
    </div>
  );
}

function Explore({ t }: ScreenProps) {
  return (
    <Frame t={t} title={t.explore.metaTitle} on="explore">
      <Link href="/platform/search" className="fd-fld" style={{ textDecoration: "none" }}><Ic name="search" size={18} />{t.explore.search}</Link>
      <DemoChips items={t.explore.chips} label={t.explore.metaTitle} />
      <Link href="/platform/feed/trade" className="fd-chip" style={{ alignSelf: "flex-start" }}>{t.trade.top}</Link>
      <Grid3 photos={FEED_GRID} href="/platform/feed/post" />
    </Frame>
  );
}

function Clips({ t }: ScreenProps) {
  return (
    <Frame t={t} title={t.clips.metaTitle} on="clips">
      <div className="fd-full">
        <Image src={FEED_PHOTO.hvac.src} alt={FEED_PHOTO.hvac.alt} width={1200} height={1600} />
        <div className="ov" style={{ justifyContent: "flex-end" }}>
          <span aria-label={t.clips.play} role="img" style={{ position: "absolute", left: "50%", top: "45%", transform: "translate(-50%,-50%)", width: 64, height: 64, borderRadius: 32, background: "#FFFFFF33", display: "grid", placeItems: "center" }}><Ic name="play" size={28} /></span>
          <div className="fd-r"><Av size={36} photo={FEED_PHOTO.hvac} /><strong>{t.who.hvac}</strong><DemoToggle off={t.act.follow} on={t.act.following} className="pf-btn mint sm" onClassName="pf-btn out-navy sm" /></div>
          <span>{t.clips.caption}</span>
          <span className="pf-mo" style={{ color: "var(--pf-mint)", fontSize: 11 }}>{t.clips.meta}</span>
        </div>
      </div>
    </Frame>
  );
}

function Story({ t }: ScreenProps) {
  return (
    <Frame t={t} title={t.story.metaTitle} back={FEED_HOME}>
      <div className="fd-full">
        <Image src={FEED_PHOTO.roof.src} alt={FEED_PHOTO.roof.alt} width={1200} height={1600} />
        <div className="ov">
          <div className="fd-seg">{[1, 1, 0].map((on, i) => <i key={i} style={{ height: 3, background: on ? "#fff" : "#FFFFFF55" }} />)}</div>
          <div className="fd-r"><Av size={36} photo={FEED_PHOTO.roof} /><strong>{t.exampleShort}</strong><span style={{ opacity: 0.8 }}>{t.story.ago}</span><Demo t={t} /><span className="fd-g" /><Link href={FEED_HOME} aria-label={t.story.close} style={{ color: "#fff" }}><Ic name="x" /></Link></div>
          <span className="fd-g" />
          <span className="pf-mo" style={{ color: "var(--pf-mint)", fontSize: 11 }}>{t.story.line}</span>
          <strong style={{ fontFamily: "var(--pf-fp)", fontSize: 30, lineHeight: 1.08 }}>{t.story.title}</strong>
          <div className="fd-r"><span className="fd-fld pill fd-g" style={{ background: "transparent", borderColor: "#fff", color: "#fff" }}>{t.story.reply}</span><Ic name="heart" /><Ic name="plane" /></div>
        </div>
      </div>
    </Frame>
  );
}

function Create({ t }: ScreenProps) {
  const opts: [Parameters<typeof Tile>[0]["icon"], string, string][] = [
    ["camera", TINT.mint, "/platform/feed/new-project"],
    ["swap", TINT.amber, "/platform/feed/before-after"],
    ["play", TINT.lilac, "/platform/feed/clips"],
    ["people", TINT.coral, "/platform/jobs"],
    ["doc", TINT.sky, "/platform/post-job"],
    ["tag", TINT.grey, "/platform/feed/supplier"],
  ];
  return (
    <Frame t={t} title={t.create.metaTitle} back={FEED_HOME} on="new">
      <div className="fd-pc fd-s">
        <h2 className="pf-h" style={{ fontSize: 26 }}>{t.create.h}</h2>
        <div>{t.create.options.map((o, i) => <Row key={o.t} href={opts[i][2]} lead={<Tile icon={opts[i][0]} bg={opts[i][1]} />} title={o.t} sub={o.d} />)}</div>
        <div className="fd-soft fd-mu">{t.create.note}</div>
      </div>
    </Frame>
  );
}

function Compose({ t }: ScreenProps) {
  return (
    <Frame t={t} title={t.compose.metaTitle} back="/platform/feed/new">
      <div className="fd-pc fd-s">
        <div className="fd-seg">{[1, 1, 0].map((on, i) => <i key={i} className={on ? "on" : undefined} />)}</div>
        <div className="fd-r" style={{ gap: 6 }}>
          {[FEED_PHOTO.roof, FEED_PHOTO.gc].map((p) => <Image key={p.src} src={p.src} alt={p.alt} width={192} height={192} style={{ width: 96, height: 96, borderRadius: 14, objectFit: "cover" }} />)}
          <span role="img" aria-label={t.compose.addPhoto} style={{ width: 96, height: 96, borderRadius: 14, background: "var(--pf-ground)", border: "1.5px dashed #8492A8", display: "grid", placeItems: "center" }}><Ic name="plus" /></span>
        </div>
        {t.compose.fields.map((f) => (
          <label key={f.l} className="pf-stack" style={{ gap: 4 }}><strong style={{ fontSize: 13 }}>{f.l}</strong><input className="fd-fld" defaultValue={f.v} /></label>
        ))}
        {([[t.compose.website, true], [t.compose.review, false]] as const).map(([x, on]) => (
          <div key={x.t} className="fd-r"><span className="fd-g"><strong>{x.t}</strong><br /><span className="fd-mu">{x.d}</span></span><DemoSwitch label={x.t} start={on} /></div>
        ))}
        <Link href={FEED_HOME} className="pf-btn" style={{ minHeight: 48 }}>{t.compose.share}</Link>
        <span className="fd-mu">{t.compose.shareNote}</span>
      </div>
    </Frame>
  );
}

function BeforeAfterScreen({ t }: ScreenProps) {
  const b = t.beforeAfter;
  return (
    <Frame t={t} title={b.metaTitle} back="/platform/feed/new">
      <div className="fd-pc fd-s">
        <BeforeAfter src={PHOTOS.lobby.src} alt={PHOTOS.lobby.alt} before={b.before} after={b.after} label={b.slider} />
        <span className="fd-mu">{b.hint}</span>
        <label className="pf-stack" style={{ gap: 4 }}><strong style={{ fontSize: 13 }}>{b.caption}</strong><input className="fd-fld" defaultValue={b.value} /></label>
        <Link href="/platform/feed/new-project" className="pf-btn" style={{ minHeight: 48 }}>{b.next}</Link>
      </div>
    </Frame>
  );
}

function PostScreen({ t }: ScreenProps) {
  const p = t.post;
  return (
    <Frame t={t} title={p.metaTitle} back={FEED_HOME}>
      <article className="fd-pc">
        <div className="fd-r" style={{ padding: "12px 16px" }}>
          <Av photo={FEED_PHOTO.roof} />
          <span className="fd-g"><strong>{t.example}</strong><br /><span className="fd-mu">{t.home.post1Meta}</span></span>
          <DemoToggle off={t.act.follow} on={t.act.following} />
        </div>
        <Image src={FEED_PHOTO.roof.src} alt={FEED_PHOTO.roof.alt} width={1200} height={800} className="fd-pimg wide" />
        <Acts t={t} />
        <div className="fd-s">
          <span><strong>{t.example}</strong> {t.home.post1}</span>
          <div className="pf-wrap" style={{ gap: 6 }}>{p.tags.map((x) => <span key={x} className="pf-tag">{x}</span>)}</div>
          <div className="fd-mint">
            <strong>{p.askT}</strong>
            <div className="fd-r"><Link href="/platform/feed/thread" className="pf-btn">{p.quote}</Link><Link href="/platform/feed/profile" className="pf-btn out">{p.seeProfile}</Link></div>
          </div>
          <strong>{p.comments}</strong>
          <div className="fd-r"><Av size={32} letter="P" bg={TINT.lilac} /><span><strong>{t.who.pm}</strong><br />{p.c1}</span></div>
          <div className="fd-r"><Av size={32} photo={FEED_PHOTO.roof} /><span><strong>{t.exampleShort}</strong><br />{p.c2}</span></div>
          <span className="fd-fld pill">{p.add}</span>
        </div>
      </article>
    </Frame>
  );
}

function Profile({ t, passport }: ScreenProps & { passport?: boolean }) {
  const p = t.profile;
  const tints = [TINT.mint, TINT.mint, TINT.amber, TINT.lilac];
  const icons = ["doc", "shield", "shield", "star"] as const;
  const tags = ["green", "green", "amber", "red"];
  return (
    <Frame t={t} title={passport ? t.exampleShort : p.metaTitle} back={passport ? "/platform/feed/profile" : undefined} on="profile">
      <div className="fd-pc">
        <ProfileHead t={t} avatar={<Av size={76} photo={FEED_PHOTO.roof} />} name={t.example} sub={t.exampleSub} primary={<Link href="/platform/feed/thread" className="pf-btn fd-g">{p.quote}</Link>} />
        <nav className="fd-nav" style={{ padding: "0 16px 12px" }} aria-label={p.metaTitle}>
          <Link href="/platform/feed/profile" className={`fd-chip${passport ? "" : " on"}`}>{p.tabs.projects}</Link>
          <Link href="/platform/feed/passport" className={`fd-chip${passport ? " on" : ""}`}>{p.tabs.passport}</Link>
          <span className="fd-chip" aria-disabled>{p.tabs.reviews}</span>
          <span className="fd-chip" aria-disabled>{p.tabs.jobs}</span>
        </nav>
        {passport ? (
          <div className="fd-s">
            <div>{p.creds.map((c, i) => <Row key={c.t} lead={<Tile icon={icons[i]} bg={tints[i]} />} title={c.t} sub={c.d} right={<span className={`pf-tag ${tags[i]}`}>{c.tag}</span>} />)}</div>
            <Link href="/platform/passport" className="pf-btn out">{p.fullPassport}</Link>
          </div>
        ) : <Grid3 photos={FEED_GRID} href="/platform/feed/post" />}
      </div>
    </Frame>
  );
}

function PmProfile({ t }: ScreenProps) {
  return (
    <Frame t={t} title={t.who.pmCo} back="/platform/feed/explore">
      <div className="fd-pc">
        <ProfileHead t={t} avatar={<Av size={76} photo={FEED_PHOTO.pm} />} name={t.who.pmCo} sub={t.pm.sub} primary={<Link href="/platform/jobs" className="pf-btn fd-g">{t.pm.jobs}</Link>} />
        <div style={{ padding: "0 16px 12px" }}><Tabs items={t.pm.tabs} label={t.pm.metaTitle} /></div>
        <Grid3 photos={FEED_BUILDINGS} />
        <div className="fd-s"><div className="fd-mint"><strong>{t.pm.askT}</strong><span style={{ fontSize: 13 }}>{t.pm.askB}</span><Link href="/platform/passport" className="pf-btn" style={{ alignSelf: "flex-start" }}>{t.pm.cta}</Link></div></div>
      </div>
    </Frame>
  );
}

function SupplierProfile({ t }: ScreenProps) {
  return (
    <Frame t={t} title={t.who.supplierName} back="/platform/feed/explore">
      <div className="fd-pc">
        <ProfileHead t={t} avatar={<Av size={76} photo={FEED_PHOTO.supplier} />} name={t.who.supplierName} sub={t.supplier.sub} primary={<Link href="/platform/supplier/quote" className="pf-btn fd-g">{t.supplier.cta}</Link>} />
        <div style={{ padding: "0 16px 12px" }}><Tabs items={t.supplier.tabs} label={t.supplier.metaTitle} /></div>
        <div className="fd-s"><div className="fd-g2">
          {[TINT.mint, TINT.amber, TINT.lilac, TINT.sky].map((bg) => (
            <div key={bg} className="fd-pc"><div style={{ height: 80, background: bg, display: "grid", placeItems: "center" }}><Ic name="tag" size={28} /></div><div style={{ padding: "10px 12px" }}><strong>{t.supplier.product}</strong><br /><span className="fd-mu">{t.supplier.pricing}</span></div></div>
          ))}
        </div></div>
      </div>
    </Frame>
  );
}

function Followers({ t }: ScreenProps) {
  const rows: [string, string, string, boolean][] = [
    ["P", TINT.lilac, t.who.pm, true],
    ["G", TINT.amber, t.who.gcFull, false],
    ["S", TINT.coral, t.who.supplier, false],
    ["R", TINT.sky, t.who.realtor, true],
  ];
  return (
    <Frame t={t} title={t.followers.metaTitle} back="/platform/feed/profile" on="profile">
      <Tabs items={t.followers.tabs} label={t.followers.metaTitle} />
      <div className="fd-pc fd-s">
        <div>{rows.map(([l, bg, name, msg], i) => (
          <Row key={l} lead={<Av letter={l} bg={bg} />} title={name} sub={t.followers.rows[i]} right={msg ? <Link href="/platform/feed/thread" className="pf-btn sm out">{t.act.message}</Link> : <DemoToggle off={t.act.followBack} on={t.act.following} />} />
        ))}</div>
        <div className="fd-soft fd-mu">{t.followers.note}</div>
      </div>
    </Frame>
  );
}

function Suggested({ t }: ScreenProps) {
  const avs = [<Av key="0" letter="T" bg={TINT.mint} />, <Av key="1" photo={FEED_PHOTO.pm} />, <Av key="2" photo={FEED_PHOTO.gc} />, <Av key="3" photo={FEED_PHOTO.supplier} />, <Av key="4" photo={PHOTOS.officeTower} />];
  return (
    <Frame t={t} title={t.suggested.top} back="/platform/finish-setup">
      <div className="fd-pc fd-s">
        <div className="fd-seg">{[0, 1, 2].map((i) => <i key={i} className="on" />)}</div>
        <h2 className="pf-h" style={{ fontSize: 24 }}>{t.suggested.h}</h2>
        <span className="fd-mu">{t.suggested.sub}</span>
        <div>{t.suggested.rows.map((r, i) => <Row key={r.t} lead={avs[i]} title={r.t} sub={r.d} right={<DemoToggle off={t.act.follow} on={t.act.following} start={i === 3} />} />)}</div>
        <Link href={FEED_HOME} className="pf-btn" style={{ minHeight: 48 }}>{t.suggested.done}</Link>
      </div>
    </Frame>
  );
}

function Trade({ t }: ScreenProps) {
  const x = t.trade;
  return (
    <Frame t={t} title={x.top} back="/platform/feed/explore" on="explore">
      <div className="fd-navy" style={{ padding: "20px 16px 22px" }}>
        <span className="pf-mo" style={{ color: "var(--pf-mint)", fontSize: 11 }}>{x.eyebrow}</span>
        <h2 className="pf-h" style={{ fontSize: 30, color: "#fff" }}>{x.h1a} <span className="pf-hl">{x.h1b}</span></h2>
        <span className="fd-mu" style={{ fontSize: 15 }}>{x.sub}</span>
        <div className="fd-r"><DemoToggle off={t.act.follow} on={t.act.following} className="pf-btn mint" onClassName="pf-btn out-navy" /><Link href="/platform/search" className="pf-btn out-navy">{x.open}</Link></div>
      </div>
      <Tabs items={x.tabs} label={x.metaTitle} />
      <Grid3 photos={FEED_GRID} href="/platform/feed/post" />
    </Frame>
  );
}

function Activity({ t, tenders }: ScreenProps) {
  const a = t.activity;
  const real = tenders[0];
  const leads: ReactNode[] = [
    <Tile key="0" icon="doc" bg={TINT.coral} />, <Av key="1" letter="P" bg={TINT.lilac} />, <Tile key="2" icon="bolt" bg={TINT.mint} />,
    <Av key="3" letter="G" bg={TINT.amber} />, <Tile key="4" icon="star" bg={TINT.amber} />, <Tile key="5" icon="shield" bg={TINT.amber} />,
  ];
  const hrefs = [real ? `/platform/tender/${real.slug}` : "/platform/saved", "/platform/feed/thread", undefined, undefined, "/platform/feed/award", "/platform/passport"];
  const row = (i: number) => (
    <Row key={i} href={hrefs[i]} lead={leads[i]} title={a.rows[i].t} sub={i === 0 ? real?.title : a.rows[i].d || undefined} right={i === 3 ? <DemoToggle off={t.act.follow} on={t.act.following} /> : undefined} />
  );
  return (
    <Frame t={t} title={a.metaTitle} back={FEED_HOME} on="activity">
      <DemoChips items={a.chips} label={a.metaTitle} />
      <div className="fd-pc fd-s">
        <span className="pf-mo" style={{ fontSize: 11 }}>{a.today}</span>
        <div>{[0, 1, 2].map(row)}</div>
        <span className="pf-mo" style={{ fontSize: 11 }}>{a.week}</span>
        <div>{[3, 4, 5].map(row)}</div>
      </div>
    </Frame>
  );
}

function Inbox({ t }: ScreenProps) {
  const who: [string, string, string][] = [["P", TINT.lilac, t.who.pm], ["S", TINT.coral, t.who.supplier], ["G", TINT.amber, t.who.gcFull], ["P", TINT.mint, "PMRFP"]];
  return (
    <Frame t={t} title={t.inbox.metaTitle} back={FEED_HOME} on="messages">
      <DemoChips items={t.inbox.chips} label={t.inbox.metaTitle} />
      <div className="fd-pc fd-s"><div>
        {t.inbox.rows.map((r, i) => (
          <Row key={r.d} href={i === 3 ? "/platform/saved" : "/platform/feed/thread"} lead={<Av size={48} letter={who[i][0]} bg={who[i][1]} />} title={who[i][2]} sub={`${r.d} - ${r.at}`} right={i === 0 ? <span className="pf-tag navy">{t.inbox.quoteTag}</span> : undefined} />
        ))}
      </div></div>
    </Frame>
  );
}

function Thread({ t }: ScreenProps) {
  const m = t.thread;
  return (
    <Frame t={t} title={t.who.pm} back="/platform/feed/messages" on="messages">
      <div className="fd-pc fd-s">
        <Link href="/platform/feed/post" className="fd-soft fd-r" style={{ flexDirection: "row", textDecoration: "none", color: "inherit" }}>
          <Image src={FEED_PHOTO.roof.src} alt="" width={96} height={96} style={{ width: 48, height: 48, borderRadius: 10, objectFit: "cover" }} />
          <span><strong>{m.about}</strong><br /><span className="fd-mu">{m.aboutMeta}</span></span>
        </Link>
        <div className="fd-bub">{m.m1}</div>
        <div className="fd-bub me">{m.m2}</div>
        <div className="fd-bub">{m.m3}</div>
        <div className="pf-stack" style={{ alignSelf: "flex-end", maxWidth: "84%", border: "1.5px solid var(--pf-card)", borderRadius: 18, padding: "10px 14px", gap: 2 }}>
          <span className="pf-mo" style={{ fontSize: 11 }}>{m.visit}</span><strong>{m.visitAt}</strong><span className="fd-mu">{m.visitNote}</span>
        </div>
        <Link href="/platform/passport" className="fd-mint" style={{ textDecoration: "none" }}>
          <span className="pf-mo" style={{ fontSize: 11, color: "inherit" }}>{m.suggested}</span><strong>{m.suggestT}</strong><span style={{ fontSize: 13 }}>{m.suggestB}</span>
        </Link>
        <div className="fd-r"><span className="fd-fld pill fd-g">{m.field}</span><span className="fd-tile" style={{ background: "var(--pf-card)", color: "var(--pf-mint)", borderRadius: 22 }} aria-hidden><Ic name="plane" size={20} /></span></div>
      </div>
    </Frame>
  );
}

function Saved({ t }: ScreenProps) {
  const to = ["/platform/saved", "/platform/feed/explore", "/platform/feed/supplier", "/platform/buyers"];
  const ph = [FEED_PHOTO.gc, FEED_PHOTO.roof, FEED_PHOTO.supplier, FEED_PHOTO.pm];
  return (
    <Frame t={t} title={t.saved.top} back="/platform/feed/profile" on="saved">
      <div className="fd-g2">
        {t.saved.cards.map((c, i) => (
          <Link key={c.t} href={to[i]} className="fd-pc" style={{ textDecoration: "none", color: "inherit" }}>
            <Image src={ph[i].src} alt="" width={600} height={220} style={{ display: "block", width: "100%", height: 110, objectFit: "cover" }} />
            <div style={{ padding: "10px 12px" }}><strong>{c.t}</strong><br /><span className="fd-mu">{c.d}</span></div>
          </Link>
        ))}
      </div>
      <span className="pf-btn out" aria-disabled style={{ opacity: 0.6 }}>{t.saved.add}</span>
    </Frame>
  );
}

function Share({ t }: ScreenProps) {
  const ch: [Parameters<typeof Tile>[0]["icon"], string][] = [["comment", TINT.mint], ["mail", TINT.amber], ["link", TINT.lilac], ["doc", TINT.coral], ["house", TINT.sky]];
  return (
    <Frame t={t} title={t.share.metaTitle} back="/platform/feed/post">
      <div className="fd-sheet"><div>
        <i aria-hidden style={{ width: 40, height: 4, borderRadius: 2, background: "var(--pf-line)", alignSelf: "center" }} />
        <h2 className="pf-h" style={{ fontSize: 20 }}>{t.share.h}</h2>
        <div className="fd-r" style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
          {t.share.channels.map((c, i) => <span key={c} className="pf-stack" style={{ alignItems: "center", gap: 4, fontSize: 11, textAlign: "center", width: 60 }}><span className="fd-tile" style={{ width: 52, height: 52, background: ch[i][1] }}><Ic name={ch[i][0]} size={26} /></span>{c}</span>)}
        </div>
        <div>
          <Row lead={<Av letter="P" bg={TINT.lilac} />} title={t.who.pm} sub={t.share.r1} right={<DemoToggle off={t.act.send} on={t.act.sent} />} />
          <Row lead={<Av letter="R" bg={TINT.sky} />} title={t.who.realtor} sub={t.share.r2} right={<DemoToggle off={t.act.send} on={t.act.sent} />} />
        </div>
      </div></div>
    </Frame>
  );
}

function Tenders({ t, tenders }: ScreenProps) {
  return (
    <Frame t={t} title={t.tenders.top} back={FEED_HOME} on="tenders">
      <h2 className="pf-h" style={{ fontSize: 26 }}>{t.tenders.h}</h2>
      <span className="fd-mu">{t.tenders.sub}</span>
      {tenders.length === 0 && <div className="fd-soft fd-mu">{t.home.noTender}</div>}
      {tenders.slice(0, 2).map((r) => <TenderCard key={r.slug} t={t} r={r} />)}
      <div className="fd-soft"><strong>{t.tenders.whyT}</strong><span className="fd-mu">{t.tenders.whyB}</span></div>
    </Frame>
  );
}

function Award({ t }: ScreenProps) {
  const a = t.award;
  return (
    <Frame t={t} title={a.top} back={FEED_HOME}>
      <article className="fd-mint" style={{ gap: 10 }}>
        <div className="fd-r"><Av letter="W" bg="#fff" /><span className="fd-g"><strong>{a.head}</strong><br /><span style={{ fontSize: 13 }}>{a.from}</span></span><span className="pf-tag navy">{a.tag}</span></div>
        <strong style={{ fontFamily: "var(--pf-fp)", fontSize: 24, lineHeight: 1.1 }}>{a.title}</strong>
        <div className="fd-g2">
          {[["[$]", a.value], ["[n]", a.bidders]].map(([n, l]) => <div key={l} style={{ background: "#fff", borderRadius: 14, padding: 12 }}><strong style={{ display: "block", fontFamily: "var(--pf-fp)", fontSize: 30, lineHeight: 1 }}>{n}</strong>{l}</div>)}
        </div>
        <div className="fd-r"><Link href="/platform/buyers" className="pf-btn">{a.buyer}</Link><Link href="/platform/winners" className="pf-btn out">{a.winners}</Link></div>
      </article>
      <div className="fd-soft"><strong>{a.noteT}</strong><span className="fd-mu">{a.noteB}</span></div>
    </Frame>
  );
}

export const FEED_SCREEN: Record<FeedScreen, { title: (t: FeedT) => string; render: (p: ScreenProps) => ReactNode }> = {
  explore: { title: (t) => t.explore.metaTitle, render: (p) => <Explore {...p} /> },
  clips: { title: (t) => t.clips.metaTitle, render: (p) => <Clips {...p} /> },
  story: { title: (t) => t.story.metaTitle, render: (p) => <Story {...p} /> },
  new: { title: (t) => t.create.metaTitle, render: (p) => <Create {...p} /> },
  "new-project": { title: (t) => t.compose.metaTitle, render: (p) => <Compose {...p} /> },
  "before-after": { title: (t) => t.beforeAfter.metaTitle, render: (p) => <BeforeAfterScreen {...p} /> },
  post: { title: (t) => t.post.metaTitle, render: (p) => <PostScreen {...p} /> },
  profile: { title: (t) => t.profile.metaTitle, render: (p) => <Profile {...p} /> },
  passport: { title: (t) => t.profile.tabs.passport, render: (p) => <Profile {...p} passport /> },
  pm: { title: (t) => t.pm.metaTitle, render: (p) => <PmProfile {...p} /> },
  supplier: { title: (t) => t.supplier.metaTitle, render: (p) => <SupplierProfile {...p} /> },
  followers: { title: (t) => t.followers.metaTitle, render: (p) => <Followers {...p} /> },
  suggested: { title: (t) => t.suggested.metaTitle, render: (p) => <Suggested {...p} /> },
  trade: { title: (t) => t.trade.metaTitle, render: (p) => <Trade {...p} /> },
  activity: { title: (t) => t.activity.metaTitle, render: (p) => <Activity {...p} /> },
  messages: { title: (t) => t.inbox.metaTitle, render: (p) => <Inbox {...p} /> },
  thread: { title: (t) => t.thread.metaTitle, render: (p) => <Thread {...p} /> },
  saved: { title: (t) => t.saved.metaTitle, render: (p) => <Saved {...p} /> },
  share: { title: (t) => t.share.metaTitle, render: (p) => <Share {...p} /> },
  tenders: { title: (t) => t.tenders.metaTitle, render: (p) => <Tenders {...p} /> },
  award: { title: (t) => t.award.metaTitle, render: (p) => <Award {...p} /> },
};
