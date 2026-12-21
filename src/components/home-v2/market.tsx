import { BadgeCheck, MapPin } from "lucide-react";
import { SponsorSeen } from "@/components/sponsors/sponsor-seen";
import type { SponsorUnit } from "@/lib/sponsors/pick";
import type { Shot } from "./cine-story";

/**
 * The marketplace under the board (home-v2 prototype). Every section is built
 * from live records the server passed in. A section with nothing real to show
 * is left out, or says so and offers the way in; nothing is ever filled with
 * made-up rows. Server components only: no script.
 */

export interface BizCard {
  key: string;
  name: string;
  href: string;
  /** Up to three trades, as the listing states them. */
  trades: string[];
  /** Where the business is. */
  place: string | null;
  /** Where it works, as the listing states it. */
  area: string | null;
  verified: boolean;
  logo: string | null;
  /** A photo of this business's own work. Never a stock picture. */
  photo?: Shot;
  jobs?: number;
  sample?: boolean;
}

export interface WorkCard {
  key: string;
  href: string;
  title: string;
  company: string;
  city: string | null;
  photo: Shot;
}

export interface MajorCard {
  key: string;
  href: string;
  name: string;
  place: string | null;
  value: string | null;
  status: string;
  kind: string;
  sample?: boolean;
}

export interface TradeTile {
  slug: string;
  label: string;
  href: string;
  photo: string;
  note: string;
}

export interface CtaLink {
  label: string;
  href: string;
  role?: string;
}

const card = (kind: string) => ({ "data-ev": "home_card_clicked", "data-ev-place": "market", "data-ev-kind": kind });
const cta = (place: string, role?: string) => ({ "data-ev": "home_cta_clicked", "data-ev-place": place, ...(role ? { "data-ev-role": role } : {}) });

const SampleTag = () => <span className="hv2-sample-tag">Sample</span>;

function Head({ id, title, sub, main, side, place }: { id: string; title: string; sub: string; main: CtaLink; side?: CtaLink; place: string }) {
  return (
    <div className="hv2-shelf-head">
      <div>
        <h2 id={id}>{title}</h2>
        <p>{sub}</p>
      </div>
      <div className="hv2-shelf-ctas">
        <a href={main.href} className="hv2-cta2" {...cta(place, main.role)}>{main.label}</a>
        {side && <a href={side.href} className="hv2-shelf-link" {...cta(place, side.role)}>{side.label}</a>}
      </div>
    </div>
  );
}

/** Nothing listed yet: say so, and offer the one useful step. */
function Nothing({ title, text, action, place }: { title: string; text: string; action: CtaLink; place: string }) {
  return (
    <div className="hv2-none">
      <strong>{title}</strong>
      <span>{text}</span>
      <a href={action.href} className="pf-btn mint" {...cta(place, action.role)}>{action.label}</a>
    </div>
  );
}

/** A business with no logo gets its first letter, not a stand-in picture. */
function Mark({ b }: { b: BizCard }) {
  return b.logo ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img className="hv2-mark" src={b.logo} alt="" width={52} height={52} loading="lazy" decoding="async" />
  ) : (
    <span className="hv2-mark" aria-hidden>{b.name.trim().charAt(0).toUpperCase()}</span>
  );
}

function BizText({ b }: { b: BizCard }) {
  return (
    <span className="hv2-biz-text">
      <strong>{b.name}</strong>
      {b.trades.length > 0 && <span className="hv2-biz-trades">{b.trades.join(", ")}</span>}
      {(b.area || b.place) && (
        <span className="hv2-biz-place"><MapPin aria-hidden size={15} strokeWidth={2} />{b.area ? `Works in ${b.area}` : b.place}</span>
      )}
      {(b.verified || b.sample) && (
        <span className="hv2-biz-tags">
          {b.verified && <em><BadgeCheck aria-hidden size={16} strokeWidth={2.25} />Verified</em>}
          {b.sample && <SampleTag />}
        </span>
      )}
    </span>
  );
}

/** Businesses: the ones that show their work lead with a photo of it, the rest are compact rows. */
export function Businesses({ photo, plain, sub, main, side }: { photo: BizCard[]; plain: BizCard[]; sub: string; main: CtaLink; side: CtaLink }) {
  return (
    <section className="hv2-shelf" aria-labelledby="hv2-biz-h">
      <Head id="hv2-biz-h" title="Businesses you can hire" sub={sub} main={main} side={side} place="businesses" />
      {photo.length > 0 && (
        <ul className="hv2-biz-photos">
          {photo.map((b) => (
            <li key={b.key}>
              <a href={b.href} className="hv2-biz-big" {...card("business")}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {b.photo && <img className="hv2-biz-cover" src={b.photo.src} alt={b.photo.alt} width={640} height={420} loading="lazy" decoding="async" />}
                <span className="hv2-biz-row"><Mark b={b} /><BizText b={b} /></span>
                {b.jobs ? <span className="hv2-biz-jobs">{b.jobs === 1 ? "1 finished job with photos" : `${b.jobs} finished jobs with photos`}</span> : null}
              </a>
            </li>
          ))}
        </ul>
      )}
      {plain.length > 0 && (
        <ul className="hv2-biz-grid">
          {plain.map((b) => (
            <li key={b.key}>
              <a href={b.href} className="hv2-biz-row hv2-biz-line" {...card("business")}><Mark b={b} /><BizText b={b} /></a>
            </li>
          ))}
        </ul>
      )}
      {photo.length + plain.length === 0 && (
        <Nothing title="No businesses listed here yet." text="Listings are free, and the first ones are the first ones found." action={side} place="businesses" />
      )}
    </section>
  );
}

/** Finished work: one large job and up to four more around it. */
export function FinishedWork({ items, main, side }: { items: WorkCard[]; main: CtaLink; side: CtaLink }) {
  if (items.length === 0) return null;
  return (
    <section className="hv2-shelf" aria-labelledby="hv2-work-h">
      <Head id="hv2-work-h" title="Finished work" sub="Real jobs from businesses in the directory." main={main} side={side} place="finished-work" />
      <ul className={`hv2-mosaic n${Math.min(items.length, 5)}`}>
        {items.slice(0, 5).map((w) => (
          <li key={w.key}>
            <a href={w.href} {...card("finished-work")}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={w.photo.src} alt={w.photo.alt} width={640} height={480} loading="lazy" decoding="async" />
              <strong>{w.title}</strong>
              <span>{[w.company, w.city].filter(Boolean).join(", ")}</span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Major projects: a full-width band of its own, so nobody mistakes them for a routine tender. */
export function MajorProjects({ items, sub, kinds, main }: { items: MajorCard[]; sub: string; kinds: CtaLink[]; main: CtaLink }) {
  return (
    <section className="hv2-major" aria-labelledby="hv2-major-h">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="hv2-major-bg" src="/images/photos/site-crew-deck.webp" alt="" width={1600} height={1067} loading="lazy" decoding="async" />
      <div className="hv2-major-in">
        <div className="hv2-major-copy">
          <h2 id="hv2-major-h">Major projects</h2>
          <p>{sub}</p>
          <a href={main.href} className="pf-btn mint hv2-cta" {...cta("major-projects", main.role)}>{main.label}</a>
        </div>
        {items.length > 0 ? (
          <ul className="hv2-major-list">
            {items.map((p) => (
              <li key={p.key}>
                <a href={p.href} {...card("major-project")}>
                  <span className="hv2-major-n">{p.value ?? p.kind}</span>
                  <span className="hv2-major-what">
                    <strong>{p.name}</strong>
                    <span>{[p.place, p.status].filter(Boolean).join(", ")}</span>
                    {p.sample && <SampleTag />}
                  </span>
                </a>
              </li>
            ))}
          </ul>
        ) : (
          <nav className="hv2-major-kinds" aria-label="Major projects by type">
            {kinds.map((k) => (
              <a key={k.href} href={k.href} {...card("major-project-type")}>{k.label}</a>
            ))}
          </nav>
        )}
      </div>
    </section>
  );
}

/** Suppliers: the yard, what they carry by trade, then the listings. */
export function Suppliers({ items, trades, sub, main, side }: { items: BizCard[]; trades: CtaLink[]; sub: string; main: CtaLink; side: CtaLink }) {
  return (
    <section className="hv2-shelf hv2-sup" aria-labelledby="hv2-sup-h">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="hv2-sup-pic" src="/images/home-v2/yard.webp" alt="A building supply yard with lumber, brick and palletized materials" width={1920} height={1080} loading="lazy" decoding="async" />
      <div className="hv2-sup-body">
        <h2 id="hv2-sup-h">Suppliers and distributors</h2>
        <p>{sub}</p>
        {trades.length > 0 && (
          <nav className="hv2-sup-trades" aria-label="Suppliers by trade">
            {trades.map((t) => (
              <a key={t.href} href={t.href} {...card("supplier-trade")}>{t.label}</a>
            ))}
          </nav>
        )}
        {items.length > 0 ? (
          <ul className="hv2-sup-list">
            {items.map((b) => (
              <li key={b.key}>
                <a href={b.href} className="hv2-biz-row hv2-biz-line" {...card("supplier")}><Mark b={b} /><BizText b={b} /></a>
              </li>
            ))}
          </ul>
        ) : (
          <p className="hv2-sup-none">No suppliers listed here yet. Listings are free.</p>
        )}
        <div className="hv2-hero-ctas">
          <a href={main.href} className="hv2-cta2" {...cta("suppliers", main.role)}>{main.label}</a>
          <a href={side.href} className="hv2-shelf-link" {...cta("suppliers", side.role)}>{side.label}</a>
        </div>
      </div>
    </section>
  );
}

/**
 * Where a supplier buys a spot. The card beside it is the live sponsor unit
 * (paid sponsor first, house sponsor otherwise), so the example is the product:
 * labelled, linked through /go and counted like every other sponsor card.
 */
export function Advertise({ price, area, main, unit, label }: { price: string; /** "province" or "state". */ area: string; main: CtaLink; unit: SponsorUnit | null; label: string }) {
  return (
    <section className={unit ? "hv2-shelf hv2-adv" : "hv2-shelf hv2-adv solo"} aria-labelledby="hv2-adv-h">
      <div className="hv2-adv-copy">
        <h2 id="hv2-adv-h">Advertise to the trades who buy from you</h2>
        <p>Put your supply business beside the tenders, projects and price pages your customers read. One sponsor for each trade in each {area}.</p>
        <div className="hv2-hero-ctas">
          <a href={main.href} className="pf-btn mint hv2-cta" {...cta("advertise", main.role)}>{main.label}</a>
          <span className="hv2-adv-price">{price}</span>
        </div>
      </div>
      {unit && (
        <a href={unit.href} target="_blank" rel="sponsored noopener" className="hv2-adv-card" data-sponsor={unit.id} data-placement={unit.placement} aria-label={`${label}: ${unit.name}`}>
          <span className="hv2-adv-head">
            {unit.logo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={unit.logo} alt="" width={64} height={64} loading="lazy" decoding="async" />
            ) : (
              <span className="hv2-mark" aria-hidden>{unit.name.charAt(0)}</span>
            )}
            <span><strong>{unit.name}</strong><em>{label}</em></span>
          </span>
          <span className="hv2-adv-line">{unit.headline}</span>
          <span className="hv2-adv-body">{unit.body}</span>
          <span className="hv2-adv-go">{unit.cta}</span>
          <SponsorSeen s={unit.id} p={unit.placement} t={unit.trade} r={unit.region} />
        </a>
      )}
    </section>
  );
}

export function Trades({ tiles, sub, main }: { tiles: TradeTile[]; sub: string; main: CtaLink }) {
  if (tiles.length === 0) return null;
  return (
    <section className="hv2-shelf" aria-labelledby="hv2-trades-h">
      <Head id="hv2-trades-h" title="Browse by trade" sub={sub} main={main} place="trades" />
      <ul className="hv2-trade-grid">
        {tiles.map((t) => (
          <li key={t.slug}>
            <a href={t.href} {...card("trade")}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={t.photo} alt="" width={400} height={300} loading="lazy" decoding="async" />
              <strong>{t.label}</strong>
              <span>{t.note}</span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
