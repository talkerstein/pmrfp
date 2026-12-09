import "./live-feed.css";
import type { ReactNode } from "react";
import Link from "@/i18n/link";
import { compactDollars, daysUntil } from "@/lib/data/fomo";
import type { RfpListItem } from "@/lib/data/types";
import { deadlineTone } from "@/lib/platform/deadline";
import { NEW_DAYS, daysAgo, postedOn, type AwardPost, type FeedItem, type FeedShow, type PermitPost, type TradeRing } from "@/lib/platform/live-feed";
import { SIGN_UP } from "@/lib/platform/nav";
import type { VisitorStat } from "@/lib/platform/visitor-stats";
import { getLang, getT } from "@/i18n/server";
import type { getDictionary } from "@/i18n/dictionaries";
import { fmt, formatDate, formatNumber, plural } from "@/i18n/format";
import { regionName, tradeName } from "@/i18n/terms";

/**
 * The live feed (/platform/feed). Every post is a real record: an open tender
 * from the board, a published contract award, or a building permit that names
 * the builder. No sample company, no stock photo standing in for a job, and no
 * like or follow count (there are none to show). The sponsor is the site's
 * real, labelled sponsor slot.
 *
 * Every link here is prefetch={false}: the feed shows dozens of links at once,
 * and prefetching them all tripped the server's per-visitor request limit
 * (12 nginx 429s on one signed-out page load, Dec 8, 2026).
 */
type LiveT = ReturnType<typeof getDictionary>["platformLive"];

const FEED = "/platform/feed";
const showHref = (s: FeedShow) => (s === "all" ? FEED : `${FEED}?show=${s}`);
const SHOWS: FeedShow[] = ["all", "tenders", "closing", "winners", "permits"];
const RING_TINTS = ["#91F2CF", "#FFD98A", "#C9CCF2", "#FFB4A8", "#A8D8FF", "#E3FBF2", "#FFF1CC", "#EEF1F5"];
const TONE = { now: "red", soon: "amber", later: "line" } as const;

const ICON = {
  tender: "M6 3h9l4 4v14H6V3zM14 3v5h5M9 13h6M9 17h6",
  award: "M8 4h8v5a4 4 0 0 1-8 0V4zM8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8 21h8M10 17h4v4h-4z",
  permit: "M3 21h18M5 21V9l7-5 7 5v12M9 21v-6h6v6M9 11h.01M15 11h.01",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2",
} as const;

function Glyph({ name, size = 18 }: { name: keyof typeof ICON; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={ICON[name]} />
    </svg>
  );
}

/** Puts a node where `{key}` sits in a translated line, so a name can be a link in any language's word order. */
function slot(template: string, key: string, node: ReactNode): ReactNode {
  const [before, after = ""] = template.split(`{${key}}`);
  return <>{before}{node}{after}</>;
}

function agoText(t: LiveT, n: number | null): string | null {
  if (n === null || n < 0) return null;
  if (n === 0) return t.ago.today;
  if (n === 1) return t.ago.yesterday;
  return fmt(t.ago.days, { n });
}

const meta = (...parts: (string | null | undefined | false)[]) => parts.filter(Boolean).join(" · ");

/** The city, else the province or state in the page's language. */
const placeOf = (r: Pick<RfpListItem, "city" | "province">, lang: ReturnType<typeof getLang>) => r.city ?? (r.province ? regionName(r.province, lang) : null);

function DeadlineTag({ t, r }: { t: LiveT; r: RfpListItem }) {
  const d = daysUntil(r.deadline);
  if (d === null) return <span className="pf-tag">{t.tender.noDate}</span>;
  const label = d <= 0 ? t.tender.closesToday : d === 1 ? t.tender.closesTomorrow : plural(d, t.tender.left);
  return <span className={`pf-tag ${TONE[deadlineTone(d)]}`}>{label}</span>;
}

function TenderPost({ t, r, save }: { t: LiveT; r: RfpListItem; save?: ReactNode }) {
  const lang = getLang();
  const ago = daysAgo(postedOn(r));
  const fresh = ago !== null && ago >= 0 && ago <= NEW_DAYS;
  const posted = agoText(t, ago);
  const trade = r.categories[0] ? tradeName(r.categories[0], lang) : null;
  return (
    <article className="lf-post lf-tender">
      <div className="lf-head">
        <span className="lf-ic"><Glyph name="tender" /></span>
        <span className="lf-g">
          <span className="lf-kind">{fresh ? t.tender.newTag : t.tender.tag}</span>
          <span className="lf-meta">{meta(placeOf(r, lang), posted && fmt(t.tender.posted, { ago: posted }))}</span>
        </span>
      </div>
      <Link prefetch={false} href={`/rfps/${r.slug}`} className="lf-title">{r.title}</Link>
      <div className="pf-wrap" style={{ gap: 6 }}>
        <DeadlineTag t={t} r={r} />
        {trade && <span className="pf-tag">{trade}</span>}
      </div>
      <div className="lf-acts">
        <Link prefetch={false} href={`/rfps/${r.slug}`} className="pf-btn mint sm">{t.tender.open}</Link>
        {save}
      </div>
    </article>
  );
}

function AwardCard({ t, a }: { t: LiveT; a: AwardPost }) {
  const lang = getLang();
  const trade = a.categories[0] ? tradeName(a.categories[0], lang) : null;
  return (
    <article className="lf-post lf-award">
      <div className="lf-head">
        <span className="lf-ic"><Glyph name="award" /></span>
        <span className="lf-g">
          <span className="lf-kind">{t.award.tag}</span>
          <span className="lf-meta">{meta(a.region && regionName(a.region, lang), trade, a.date && fmt(t.award.awarded, { date: formatDate(a.date, lang) }))}</span>
        </span>
      </div>
      {a.amount ? (
        <>
          <strong className="lf-big">{compactDollars(a.amount, lang)}</strong>
          <span className="lf-who">{slot(t.award.line, "winner", <Link prefetch={false} href={`/contract-winners/${a.winnerSlug}`}>{a.winner}</Link>)}</span>
        </>
      ) : (
        // No published value: the winner is the headline, not the missing number.
        <>
          <Link prefetch={false} href={`/contract-winners/${a.winnerSlug}`} className="lf-big lf-name">{a.winner}</Link>
          <span className="lf-who">{t.award.wonNoValue}</span>
        </>
      )}
      <Link prefetch={false} href={`/rfps/${a.slug}`} className="lf-title sm">{a.title}</Link>
      <div className="lf-acts">
        <Link prefetch={false} href={`/rfps/${a.slug}`} className="pf-btn sm">{t.award.seeNotice}</Link>
        <Link prefetch={false} href={`/contract-winners/${a.winnerSlug}`} className="pf-btn out sm">{t.award.seeWins}</Link>
      </div>
    </article>
  );
}

function PermitCard({ t, p }: { t: LiveT; p: PermitPost }) {
  const lang = getLang();
  const issued = agoText(t, daysAgo(p.issued));
  return (
    <article className="lf-post lf-permit">
      <div className="lf-head">
        <span className="lf-ic"><Glyph name="permit" /></span>
        <span className="lf-g">
          <span className="lf-kind">{t.permit.tag}</span>
          <span className="lf-meta">{meta(p.city, issued ? fmt(t.permit.issued, { ago: issued }) : formatDate(p.issued, lang))}</span>
        </span>
      </div>
      <strong className="lf-big">{compactDollars(p.value, lang)}</strong>
      <span className="lf-who">{slot(t.permit.line, "contractor", <strong>{p.contractor}</strong>)}</span>
      <span className="lf-meta">{p.work ? fmt(t.permit.work, { work: p.work, city: p.city }) : fmt(t.permit.city, { city: p.city })}</span>
      <div className="lf-acts">
        <Link prefetch={false} href={`/building-permits/${p.citySlug}`} className="pf-btn out sm">{fmt(t.permit.seeCity, { city: p.city })}</Link>
      </div>
    </article>
  );
}

export interface LiveFeedProps {
  countryName: string;
  show: FeedShow;
  items: FeedItem[];
  rings: TradeRing[];
  closing: RfpListItem[];
  stats: VisitorStat[];
  /** Labelled sponsor tiles by the index of the post each follows (lib/sponsors/feed-ads); a spot nobody fits is absent. */
  ads?: ReadonlyMap<number, ReactNode>;
  /** The side column's sponsor tile, under the stats. */
  railAd?: ReactNode;
  /** A save button for a tender, for accounts that can save. */
  save?: (r: RfpListItem) => ReactNode;
  /** Licence credits for every source shown on the page. */
  credits: string[];
  signedIn: boolean;
}

export function LiveFeed({ countryName, show, items, rings, closing, stats, ads, railAd, save, credits, signedIn }: LiveFeedProps) {
  const t = getT("platformLive");
  const statsT = getT("platformGate").home.stats;
  const lang = getLang();
  return (
    <div className="lf-cols">
      <div className="lf">
        <header className="lf-top">
          <h1 className="pf-h" style={{ margin: 0, fontSize: 30 }}>{t.metaTitle}</h1>
          <span className="lf-live"><i aria-hidden />{t.live}</span>
          <p className="lf-note">{fmt(t.note, { country: countryName })}</p>
        </header>

        {(closing.length > 0 || rings.length > 0) && (
          <nav className="lf-rings" aria-label={t.trades}>
            {closing.length > 0 && (
              <Link prefetch={false} href={showHref("closing")} className="lf-ring">
                <span className="lf-dot hot"><b>{formatNumber(closing.length, lang)}</b></span>
                <span>{t.closingRing}</span>
              </Link>
            )}
            {rings.map((r, i) => (
              <Link prefetch={false} key={r.slug} href={`/rfps?category=${encodeURIComponent(r.slug)}`} className="lf-ring">
                <span className="lf-dot" style={{ background: RING_TINTS[i % RING_TINTS.length] }}><b>{formatNumber(r.n, lang)}</b></span>
                <span>{tradeName(r.name, lang)}</span>
              </Link>
            ))}
          </nav>
        )}

        <nav className="lf-chips" aria-label={t.show.label}>
          {SHOWS.map((s) => (
            <Link prefetch={false} key={s} href={showHref(s)} className={`lf-chip${s === show ? " on" : ""}`} aria-current={s === show ? "page" : undefined}>{t.show[s]}</Link>
          ))}
        </nav>

        {items.length === 0 && <div className="lf-empty">{t.empty}</div>}
        {items.map((it, i) => (
          <div key={it.key} className="lf-slot">
            {it.kind === "tender" && <TenderPost t={t} r={it.r} save={save?.(it.r)} />}
            {it.kind === "award" && <AwardCard t={t} a={it.a} />}
            {it.kind === "permit" && <PermitCard t={t} p={it.p} />}
            {ads?.get(i)}
          </div>
        ))}

        {items.length > 0 && (
          <div className="lf-end">
            <strong className="pf-h" style={{ fontSize: 20 }}>{t.end.t}</strong>
            <span className="lf-meta">{t.end.d}</span>
            <div className="lf-acts">
              <Link prefetch={false} href="/rfps" className="pf-btn sm">{t.end.board}</Link>
              {!signedIn && <Link prefetch={false} href={SIGN_UP} className="pf-btn out sm">{t.end.join}</Link>}
            </div>
          </div>
        )}

        {credits.length > 0 && (
          <details className="lf-credits">
            <summary>{t.sources}</summary>
            <ul>{credits.map((c) => <li key={c}>{c}</li>)}</ul>
          </details>
        )}
      </div>

      <aside className="lf-rail">
        <div className="lf-railbox navy">
          <span className="lf-eyebrow"><Glyph name="clock" size={14} /> {t.rail.closing}</span>
          {closing.length === 0 && <span className="lf-meta">{t.rail.none}</span>}
          {closing.slice(0, 3).map((r) => (
            <Link prefetch={false} key={r.slug} href={`/rfps/${r.slug}`} className="lf-railrow">
              <strong>{r.title}</strong>
              <span className="lf-meta">{meta(placeOf(r, lang), r.categories[0] && tradeName(r.categories[0], lang))}</span>
              <DeadlineTag t={t} r={r} />
            </Link>
          ))}
          {closing.length > 3 && <Link prefetch={false} href={showHref("closing")} className="pf-btn mint sm" style={{ alignSelf: "flex-start" }}>{t.rail.seeClosing}</Link>}
        </div>
        {stats.length > 0 && (
          <div className="lf-railbox">
            <span className="lf-eyebrow">{fmt(t.rail.now, { country: countryName })}</span>
            <dl className="lf-stats">
              {stats.map(({ key, n }) => (
                <div key={key}><dt>{key === "awards" ? compactDollars(n, lang) : formatNumber(n, lang)}</dt><dd>{statsT[key]}</dd></div>
              ))}
            </dl>
          </div>
        )}
        {railAd}
      </aside>
    </div>
  );
}
