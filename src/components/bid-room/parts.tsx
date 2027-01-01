import type { ReactNode } from "react";
import { ArrowLeft, CalendarPlus, CircleAlert, CircleCheck, ExternalLink, Lock } from "lucide-react";
import Link from "@/i18n/link";
import { buttonVariants } from "@/components/ui/button";
import { PROFILE_SERVICES_HREF } from "@/components/dashboard/matches-section";
import { closingDayPassed } from "@/lib/data/closing-day";
import { deadlineTone } from "@/lib/platform/deadline";
import { insuranceText } from "@/lib/organizations/insurance";
import { money } from "@/lib/rfp-detail/format";
import { onProfile, type Sign, type SignKey } from "@/lib/bid-room/build";
import type { Room } from "@/lib/bid-room/model";
import { finishHref, stepsFor, type ListingFields } from "@/lib/organizations/listing-steps";
import { getLang, getT } from "@/i18n/server";
import { fmt, formatDate, formatNumber, plural } from "@/i18n/format";

/** Where a gap on the profile is filled in, one question at a time. That never asks a U.S. company about workers' compensation: the full form does. */
const profileLinks = (org: ListingFields) => ({
  insurance: finishHref("insurance"),
  workersComp: stepsFor(org).includes("wsib") ? finishHref("wsib") : "/dashboard/company",
});

/** "6 days left" / "Closes tomorrow" / "Closed", from the closing date only. */
export function whenLeft(days: number | null, closed: boolean): string {
  const t = getT("bidRoom").when;
  if (closed) return t.closed;
  if (days === null) return t.none;
  if (days <= 0) return t.today;
  return days === 1 ? t.tomorrow : plural(days, t.left, { n: formatNumber(days, getLang()) });
}

/**
 * The buyer's own notice, on the buyer's own site: what a public tender has,
 * and a town's post that only points at its official tender. Null for a job
 * that was posted on PMRFP and is answered there.
 */
export interface Official {
  /** Null when we hold no link to it. */
  href: string | null;
  label: string;
  /** Who gets the bid. */
  note: string;
}

/** The top of a room: what the job is, when it closes, and the way to the notice. The same for every member, free or paid. */
export function RoomTop({
  title,
  titleLang,
  line,
  deadline,
  province,
  days,
  closed,
  calendarHref,
  official,
  tenderHref,
  children,
}: {
  title: string;
  titleLang?: string;
  /** Buyer, place and trade. */
  line: string;
  deadline: string | null;
  /** Where the job is: its closing date ends on that place's clock. */
  province: string | null;
  days: number | null;
  closed: boolean;
  calendarHref: string | null;
  official: Official | null;
  /** Null once the job has left the public board. */
  tenderHref: string | null;
  children?: ReactNode;
}) {
  const t = getT("bidRoom");
  const lang = getLang();
  // A job can end before its closing date (filled, or withdrawn): then that date says nothing true.
  const endedEarly = closed && !closingDayPassed(deadline, province);
  const date = deadline && !endedEarly ? formatDate(deadline.slice(0, 10), lang, { weekday: "long", month: "long", day: "numeric", year: "numeric" }) : null;
  return (
    <>
      <Link href="/dashboard/saved-rfps" className="br-back"><ArrowLeft aria-hidden />{t.room.back}</Link>
      <header className="dash-hero br-top">
        <div className="dash-hero-top">
          <div className="dash-hero-copy">
            <p className="dash-hero-eyebrow">{t.room.eyebrow}</p>
            <h1 lang={titleLang}>{title}</h1>
            {line && <p className="dash-hero-sub">{line}</p>}
          </div>
        </div>
        <div className="br-when">
          <div>
            <p className={`br-when-days ${closed ? "later" : deadlineTone(days)}`}>{whenLeft(days, closed)}</p>
            {date && <p className="br-when-date">{closed ? fmt(t.when.closedOn, { date }) : `${fmt(t.when.closes, { date })}.${official ? ` ${t.when.time}` : ""}`}</p>}
          </div>
          <div className="br-when-acts">
            {/* A plain <a>: the calendar file is an API answer, not a page. */}
            {calendarHref && <a href={calendarHref} className="br-when-link"><CalendarPlus aria-hidden />{t.when.add}</a>}
            {official && tenderHref && <Link href={tenderHref} prefetch={false} className="br-when-link">{t.room.tender}</Link>}
            {children}
            {official
              ? official.href && <a href={official.href} target="_blank" rel="noopener noreferrer" className="dash-hero-go">{official.label}<ExternalLink className="size-4" aria-hidden /></a>
              : tenderHref && <Link href={tenderHref} prefetch={false} className="dash-hero-go">{t.send.reply}</Link>}
          </div>
        </div>
      </header>
    </>
  );
}

/** The date moved, or the notice changed: said before anything else, because work already done may be out of date. */
export function NoticeChanged({ moved, on, addendum }: { moved: { from: string; to: string } | null; on: string; /** A town's own words for the change, and where all of them are listed. */ addendum?: { number: number; body: string; href: string | null } }) {
  const t = getT("bidRoom").room;
  const lang = getLang();
  const day = (d: string) => formatDate(d.slice(0, 10), lang, { month: "long", day: "numeric", year: "numeric" });
  const words = getT("townJobs").listing.addenda;
  return (
    <div className="br-moved">
      {moved && <b>{fmt(t.moved, { from: day(moved.from), to: day(moved.to) })}</b>}
      {addendum ? (
        <>
          <b>{fmt(words.number, { n: addendum.number })}. {fmt(words.issued, { date: day(on) })}</b>
          <p>{addendum.body}</p>
          {addendum.href && <Link href={addendum.href} prefetch={false} className="br-link">{t.addenda}</Link>}
        </>
      ) : fmt(t.recheck, { date: day(on) })}
    </div>
  );
}

/** "Good signs" and "Check first". Facts side by side, never a score. */
export function Signs({ good, check, org, trades, yours, area, areaAny, unread }: { good: Sign[]; check: Sign[]; org: ListingFields; /** What the tender is filed under. */ trades: string; /** The part of that which is on their profile. */ yours: string; area: string; areaAny: boolean; /** No one has read this notice's requirements yet. */ unread: boolean }) {
  const t = getT("bidRoom");
  const lang = getLang();
  const links = profileLinks(org);
  const fixes: Partial<Record<SignKey, { href: string; key: "trades" | "areas" | "insurance" | "workersComp" | "projects" }>> = {
    noTrades: { href: PROFILE_SERVICES_HREF, key: "trades" },
    noAreas: { href: PROFILE_SERVICES_HREF, key: "areas" },
    noInsurance: { href: links.insurance, key: "insurance" },
    noWorkersComp: { href: links.workersComp, key: "workersComp" },
    noProjects: { href: "/dashboard/projects/new", key: "projects" },
  };
  const words = (s: Sign): string => {
    if (s.key === "time" || s.key === "shortTime" || s.key === "projects" || s.key === "references") {
      const n = s.n ?? 0;
      return s.key === "shortTime" && n === 0 ? t.counted.today : plural(n, t.counted[s.key], { n: formatNumber(n, lang) });
    }
    return fmt(s.key === "area" && areaAny ? t.signs.areaAny : t.signs[s.key], { trades: s.key === "trade" ? yours : trades, area });
  };
  const row = (s: Sign, i: number, Icon: typeof CircleCheck) => {
    const fix = fixes[s.key];
    return (
      <li key={`${s.key}-${i}`} data-sign={s.key}>
        <Icon aria-hidden />
        <span>
          {words(s)}
          {s.key === "watch" ? <span lang="en"> {s.detail}</span> : s.detail && <small lang="en">{s.detail}</small>}
          {fix && <> <Link href={fix.href} className="br-link">{t.decide.fix[fix.key]}</Link></>}
        </span>
      </li>
    );
  };
  return (
    <>
      <div className="br-signs">
        {good.length > 0 && (
          <div>
            <h3>{t.decide.good}</h3>
            <ul>{good.map((s, i) => row(s, i, CircleCheck))}</ul>
          </div>
        )}
        {check.length > 0 && (
          <div className="check">
            <h3>{t.decide.check}</h3>
            <ul>{check.map((s, i) => row(s, i, CircleAlert))}</ul>
          </div>
        )}
      </div>
      {unread && <p className="br-unread">{t.decide.unread}</p>}
    </>
  );
}

/** What the member can hand over from their own profile. It is what they typed, and it says so. */
export function Paperwork({ org, country }: { org: ListingFields; country: "CA" | "US" }) {
  const t = getT("bidRoom").pack;
  const lang = getLang();
  const links = profileLinks(org);
  // What they typed is shown as typed. "No" or "Expired" is an answer too, but not one to hand over: the link stays.
  const line = (label: string, value: string | null | undefined, href: string) => (
    <div>
      <dt>{label}</dt>
      <dd>{value?.trim() || t.missing}{!onProfile(value) && <> <Link href={href} className="br-link">{t.add}</Link></>}</dd>
    </div>
  );
  return (
    <section className="br-card" data-part="paperwork">
      <h2>{t.title}</h2>
      <dl className="br-facts">
        {line(t.insurance, insuranceText(org.insurance_status, lang), links.insurance)}
        {country === "CA" && line(t.workersComp, org.wsib_status, links.workersComp)}
      </dl>
      <p className="br-note">{t.note}</p>
      <div className="br-acts">
        <Link href="/dashboard/projects/capability-sheet" className={buttonVariants({ variant: "outline", size: "lg", className: "text-foreground" })}>{t.sheet}</Link>
      </div>
      <p className="br-note">{t.sheetBody}</p>
    </section>
  );
}

export interface SendInfo {
  official: Official | null;
  tenderHref: string | null;
  /** How to submit, as the notice says it (English, read by AI) or as the poster typed it. */
  stated: { text: string; lang?: string } | null;
  contact: { name: string | null; email: string | null; phone: string | null } | null;
}

/** Where the bid goes. For a public tender that is always the buyer, never PMRFP. */
export function HowToSend({ official, tenderHref, stated, contact }: SendInfo) {
  const t = getT("bidRoom");
  return (
    <section className="br-card" data-part="send">
      <h2>{t.send.title}</h2>
      <p className="br-text">{official ? official.note : t.send.private}</p>
      {stated && (
        <dl className="br-facts">
          <div>
            <dt>{t.send.stated}</dt>
            <dd className="br-text" style={{ marginTop: 2 }} lang={stated.lang}>{stated.text}</dd>
          </div>
        </dl>
      )}
      {contact && (contact.name || contact.email || contact.phone) && (
        <dl className="br-facts">
          <div>
            <dt>{t.send.contact}</dt>
            <dd>
              {contact.name}
              {contact.email && <><br /><a href={`mailto:${contact.email}`} className="br-link">{contact.email}</a></>}
              {contact.phone && <><br /><a href={`tel:${contact.phone.replace(/[^\d+]/g, "")}`} className="br-link">{contact.phone}</a></>}
            </dd>
          </div>
        </dl>
      )}
      <div className="br-acts">
        {official
          ? official.href && <a href={official.href} target="_blank" rel="noopener noreferrer" className="br-link">{official.label} ↗</a>
          : tenderHref && <Link href={tenderHref} prefetch={false} className="br-link">{t.send.reply}</Link>}
      </div>
    </section>
  );
}

/**
 * What a member without Trade Pro sees: what is in the room, in counts. The
 * component is handed only how many, and how much is known, so no price,
 * winner or requirement can reach the page. It never offers more than the
 * room will show.
 */
export function LockedRoom({ noticeItems, pastContracts, earlier, cta }: { noticeItems: number; pastContracts: number; /** What we know about the earlier contract: who won it and the price, only who won it, or not even that. */ earlier: "priced" | "won" | null; cta: ReactNode }) {
  const t = getT("bidRoom").locked;
  const lang = getLang();
  const lines = [
    noticeItems > 0 ? plural(noticeItems, t.handIn, { n: formatNumber(noticeItems, lang) }) : t.handInUsual,
    ...(pastContracts > 0 ? [plural(pastContracts, t.price, { n: formatNumber(pastContracts, lang) })] : []),
    ...(earlier ? [earlier === "priced" ? t.previous : t.previousWinner] : []),
    t.own,
  ];
  return (
    <section className="br-locked" data-gate="bid-room">
      <h2>{t.title}</h2>
      <p>{t.body}</p>
      <ul>
        {lines.map((l) => <li key={l}><Lock aria-hidden /><span>{l}</span></li>)}
      </ul>
      {cta}
    </section>
  );
}

/** A trial or a plan ended: what the member wrote stays theirs to read. */
export function KeptRoom({ room, currency, cta }: { room: Room; currency: "CAD" | "USD"; cta: ReactNode }) {
  const t = getT("bidRoom");
  const k = t.kept;
  const lang = getLang();
  return (
    <section className="br-card" data-part="kept">
      <h2>{k.title}</h2>
      <p className="br-text">{k.body}</p>
      <div className="br-acts">{cta}</div>
      <dl className="br-facts">
        <div><dt>{k.stage}</dt><dd>{t.stage.names[room.stage]}</dd></div>
        {room.decision && <div><dt>{t.decide.question}</dt><dd>{t.decide[room.decision]}</dd></div>}
        {room.total > 0 && <div><dt>{t.handIn.title}</dt><dd>{fmt(t.handIn.progress, { done: formatNumber(room.done, lang), total: formatNumber(room.total, lang) })}</dd></div>}
        {room.price !== null && <div><dt>{k.price}</dt><dd>{money(room.price, currency, lang, { cents: true })}</dd></div>}
        {room.own.length > 0 && (
          <div>
            <dt>{k.list}</dt>
            <dd>{room.own.map((o) => <span key={o.id} style={{ display: "block" }}>{o.text} ({o.done ? k.done : k.todo})</span>)}</dd>
          </div>
        )}
        <div><dt>{k.notes}</dt><dd className="br-text" style={{ marginTop: 2, fontWeight: 400 }}>{room.notes.trim() || k.none}</dd></div>
      </dl>
    </section>
  );
}
