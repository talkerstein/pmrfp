import "./feed.css";
import Image from "next/image";
import type { ReactNode } from "react";
import Link from "@/i18n/link";
import { DemoIcon } from "@/components/platform/feed/feed-widgets";
import type { Photo } from "@/lib/photos";
import { FEED_HOME } from "@/lib/platform/demo/feed";
import type { getDictionary } from "@/i18n/dictionaries";

export type FeedT = ReturnType<typeof getDictionary>["platformFeed"];

const ICON = {
  heart: "M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z",
  comment: "M4 5h16v11H9l-5 4V5z",
  plane: "M21 3L3 10l7 3 3 7 8-17z",
  mark: "M6 3h12v18l-6-4-6 4V3z",
  dots: "M5 12h.01M12 12h.01M19 12h.01",
  back: "M15 5l-7 7 7 7",
  doc: "M6 3h9l4 4v14H6V3zM14 3v5h5",
  bolt: "M13 2L4 14h7l-1 8 9-12h-7l1-8z",
  star: "M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9L12 3z",
  shield: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3z",
  camera: "M4 8h3l2-3h6l2 3h3v11H4V8zM12 17a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z",
  swap: "M7 7h13l-3-3M17 17H4l3 3",
  play: "M8 5l11 7-11 7V5z",
  people: "M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM2 20a6 6 0 0 1 12 0M17 11a3 3 0 1 0 0-6M16 14a6 6 0 0 1 6 6",
  tag: "M3 12V4h8l10 10-8 8L3 12zM7.5 8h.01",
  plus: "M12 5v14M5 12h14",
  mail: "M3 6h18v12H3V6zM3 7l9 6 9-6",
  link: "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1",
  house: "M3 11l9-7 9 7M5 10v10h14V10",
  search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4",
  x: "M6 6l12 12M18 6L6 18",
  phone: "M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z",
  repeat: "M4 9a6 6 0 0 1 6-6h8l-3-3M20 15a6 6 0 0 1-6 6H6l3 3",
  calendar: "M4 6h16v14H4V6zM4 10h16M8 3v4M16 3v4",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2",
  dollar: "M12 3v18M16 7.5C16 6 14.5 5 12 5S8 6 8 8s2 3 4 3.5 4 1.5 4 3.5-1.5 3-4 3-4-1-4-2.5",
  check: "M5 12l5 5 9-10",
  chev: "M9 5l7 7-7 7",
  megaphone: "M4 10v4h3l8 5V5l-8 5H4zM18 9a4 4 0 0 1 0 6",
  grid: "M4 4h7v7H4V4zM13 4h7v7h-7V4zM4 13h7v7H4v-7zM13 13h7v7h-7v-7z",
  pin: "M12 21s7-6.2 7-11.5a7 7 0 1 0-14 0C5 14.800 12 21 12 21zM12 12a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5z",
  news: "M4 5h13v14H6a2 2 0 0 1-2-2V5zM17 9h3v8a2 2 0 0 1-2 2M8 9h5M8 13h5",
  chart: "M5 20V11M12 20V4M19 20v-6",
} as const;
export type FeedIcon = keyof typeof ICON;

export function Ic({ name, size = 24 }: { name: FeedIcon; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={ICON[name]} />
    </svg>
  );
}

export function Av({ size = 40, photo, letter, bg }: { size?: number; photo?: Photo; letter?: string; bg?: string }) {
  return (
    <span className="fd-av" style={{ width: size, height: size, background: bg, fontSize: Math.round(size * 0.4) }} aria-hidden>
      {photo ? <Image src={photo.src} alt="" width={size * 2} height={size * 2} /> : letter}
    </span>
  );
}

export function Demo({ t }: { t: FeedT }) {
  return <span className="fd-demo">{t.demo}</span>;
}

/** Feed section links, so every demo screen can reach the others. */
export function FeedNav({ t, on }: { t: FeedT; on?: string }) {
  const items: [string, string, string][] = [
    ["home", FEED_HOME, t.nav.home],
    ["explore", "/platform/feed/explore", t.nav.explore],
    ["new", "/platform/feed/new", t.nav.post],
    ["clips", "/platform/feed/clips", t.nav.clips],
    ["tenders", "/platform/feed/tenders", t.nav.tenders],
    ["messages", "/platform/feed/messages", t.nav.messages],
    ["activity", "/platform/feed/activity", t.nav.activity],
    ["saved", "/platform/feed/saved", t.nav.saved],
    ["profile", "/platform/feed/profile", t.nav.profile],
  ];
  return (
    <nav className="fd-nav" aria-label={t.nav.home}>
      {items.map(([k, href, label]) => (
        <Link key={k} href={href} className={`fd-chip${on === k ? " on" : ""}`} aria-current={on === k ? "page" : undefined}>{label}</Link>
      ))}
    </nav>
  );
}

/** The frame every demo screen shares: back link, title, Demo tag, section links, and the plain-words demo note. */
export function Frame({ t, title, back, on, wide, children }: { t: FeedT; title: string; back?: string; on?: string; wide?: boolean; children: ReactNode }) {
  return (
    <div className="fd" style={wide ? { maxWidth: 1000 } : undefined}>
      <div className="fd-top">
        {back && <Link href={back} className="fd-ic" aria-label={t.back}><Ic name="back" /></Link>}
        <h1 className="t" style={{ margin: 0 }}>{title}</h1>
        <Demo t={t} />
        <span className="fd-mu">{t.demoNote}</span>
      </div>
      <FeedNav t={t} on={on} />
      {children}
    </div>
  );
}

export function Acts({ t }: { t: FeedT }) {
  return (
    <div className="fd-acts">
      <DemoIcon label={t.act.like}><Ic name="heart" /></DemoIcon>
      <Link href="/platform/feed/post" className="fd-ic" aria-label={t.act.comment}><Ic name="comment" /></Link>
      <Link href="/platform/feed/share" className="fd-ic" aria-label={t.act.share}><Ic name="plane" /></Link>
      <span className="fd-g" />
      <DemoIcon label={t.act.save}><Ic name="mark" /></DemoIcon>
    </div>
  );
}

/** One project post card. `to` makes the photo a link (to the post, or the sponsor's page). */
export function Post({ t, name, meta, photo, body, avatar, cta }: { t: FeedT; name: string; meta: string; photo: Photo; body: string; avatar: ReactNode; cta?: { href: string; label: string } }) {
  return (
    <article className="fd-pc">
      <div className="fd-r" style={{ padding: "12px 16px" }}>
        {avatar}
        <span className="fd-g"><strong>{name}</strong><br /><span className="fd-mu">{meta}</span></span>
        <Ic name="dots" />
      </div>
      <Link href="/platform/feed/post" style={{ display: "block" }}>
        <Image src={photo.src} alt={photo.alt} width={1200} height={800} className="fd-pimg wide" />
      </Link>
      {cta && (
        <Link href={cta.href} className="fd-r" style={{ justifyContent: "space-between", padding: "12px 16px", background: "var(--pf-mint)", color: "var(--pf-card)", fontWeight: 700, textDecoration: "none" }}>
          {cta.label}<span aria-hidden>›</span>
        </Link>
      )}
      <Acts t={t} />
      <div style={{ padding: "6px 16px 14px" }}>
        <strong>{t.home.likes}</strong>
        <br />
        <strong>{name}</strong> {body}
      </div>
    </article>
  );
}

export function Grid3({ photos, href }: { photos: Photo[]; href?: string }) {
  return (
    <div className="fd-g3">
      {photos.map((p, i) => {
        const img = <Image src={p.src} alt={p.alt} width={400} height={400} />;
        return href ? <Link key={i} href={href}>{img}</Link> : <span key={i}>{img}</span>;
      })}
    </div>
  );
}

export function Row({ lead, title, sub, right, href }: { lead: ReactNode; title: string; sub?: string; right?: ReactNode; href?: string }) {
  const inner = (
    <>
      {lead}
      <span className="fd-g"><strong>{title}</strong>{sub ? <><br /><span className="fd-mu">{sub}</span></> : null}</span>
      {right}
    </>
  );
  return href ? <Link href={href} className="fd-rw">{inner}</Link> : <div className="fd-rw">{inner}</div>;
}

export function Tile({ icon, bg }: { icon: FeedIcon; bg: string }) {
  return <span className="fd-tile" style={{ background: bg }} aria-hidden><Ic name={icon} size={22} /></span>;
}
