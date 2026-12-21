import { BellRing, Building2, Check, ClipboardList, Images, Trophy } from "lucide-react";
import type { CompareRow } from "@/lib/home-v2/pro";
import { ProPrice, type PriceOption } from "./pro-price";

/**
 * Trade Pro on the home: what it does, the morning email it sends, the price
 * and a short comparison. Prices, plan limits and the tenders in the email all
 * come from the server (lib/home-v2/pro, lib/tenders/email-preview); this file
 * holds words only. A member who already has Trade Pro gets ProMember instead.
 */

export interface MailItem {
  key: string;
  title: string;
  /** "Electrical · Toronto · Closes Dec 30, 2026", as the email writes it. */
  meta: string;
}

export interface MailPreview {
  subject: string;
  items: MailItem[];
  /** "electrical", for the line under the picture. */
  trade: string;
  board: string;
  sample: boolean;
}

const ICONS = { rfp: ClipboardList, alerts: BellRing, early: Building2, winners: Trophy, work: Images };

/** The email a member gets (lib/email/send sendDailyMatches), same words and colours, shortened to three tenders. */
function Mail({ mail }: { mail: MailPreview }) {
  return (
    <figure className="hv2-mail">
      <div className="hv2-mail-paper">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/email-logo.png" alt="PMRFP" width={146} height={28} loading="lazy" decoding="async" />
        <p className="hv2-mail-subject">{mail.subject}</p>
        <p>New RFPs and public tenders in your trades and regions since yesterday, soonest deadline first:</p>
        <ul>
          {mail.items.map((i) => (
            <li key={i.key}><strong>{i.title}</strong><span>{i.meta}</span></li>
          ))}
        </ul>
        <span className="hv2-mail-btn" aria-hidden>Open your feed</span>
      </div>
      <figcaption>
        The Trade Pro morning email, shown with {mail.sample ? "sample tenders" : `${mail.trade} tenders open now`}.{" "}
        <a href={mail.board} data-ev="home_card_clicked" data-ev-place="pro" data-ev-kind="email">See the board</a>
      </figcaption>
    </figure>
  );
}

function Cell({ v }: { v: boolean | string }) {
  if (typeof v === "string") return <>{v}</>;
  return v ? <><Check aria-hidden size={20} strokeWidth={2.5} /><span className="hv2-sr">Included</span></> : <span className="hv2-no">Not included</span>;
}

export function TradePro({ canada, options, cta, second, mail, rows, prices, freeProjects, postHref, termsHref }: {
  canada: boolean;
  options: PriceOption[];
  cta: string;
  second: { label: string; href: string; role?: string };
  /** Null when there is no real tender to show: the email is left out, never filled in. */
  mail: MailPreview | null;
  rows: CompareRow[];
  prices: { free: string; pro: string };
  freeProjects: number;
  postHref: string;
  termsHref: string;
}) {
  const perks: { icon: keyof typeof ICONS; title: string; text: string }[] = [
    { icon: "rfp", title: "Full RFP access", text: "The scope, documents and contact for every RFP property managers post." },
    { icon: "alerts", title: "Matching alerts", text: "New work in your trade and region, by email in the morning." },
    canada
      ? { icon: "early", title: "Get in early", text: "Major projects, large permits and development applications, before the trade work goes out." }
      : { icon: "winners", title: "Know who just won", text: "Contractors who just won public work in your trade and state, often before they hire subs." },
    { icon: "work", title: "Showcase your work", text: `Unlimited finished projects on your profile. Free profiles hold ${freeProjects}.` },
  ];
  return (
    <section className="hv2-pro" aria-labelledby="hv2-pro-h">
      <div className={mail ? "hv2-pro-top" : "hv2-pro-top solo"}>
        <div className="hv2-pro-copy">
          <h2 id="hv2-pro-h">Your next contract could change your year.</h2>
          <p className="hv2-pro-sub">Spend less time looking for work. Spend more time going after it.</p>
          <ul className="hv2-perks">
            {perks.map((p) => {
              const Icon = ICONS[p.icon];
              return <li key={p.title}><Icon aria-hidden size={26} strokeWidth={1.75} /><strong>{p.title}</strong><span>{p.text}</span></li>;
            })}
          </ul>
          <ProPrice options={options} cta={cta} second={second} />
          <p className="hv2-pro-fine">Not ready? Start with a free business profile and upgrade any time. Cancel any time and keep access to the end of the period you paid for.</p>
        </div>
        {mail && <Mail mail={mail} />}
      </div>
      <div className="hv2-pro-low">
        <table className="hv2-compare">
          <caption>Free or Trade Pro</caption>
          <thead><tr><th scope="col"><span className="hv2-sr">What you get</span></th><th scope="col">Free</th><th scope="col">Trade Pro</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}><th scope="row">{r.label}</th><td><Cell v={r.free} /></td><td><Cell v={r.pro} /></td></tr>
            ))}
            <tr className="sum"><th scope="row">Price</th><td>{prices.free}</td><td>{prices.pro}</td></tr>
          </tbody>
        </table>
        <PostFree postHref={postHref} termsHref={termsHref} />
      </div>
    </section>
  );
}

function PostFree({ postHref, termsHref }: { postHref: string; termsHref: string }) {
  return (
    <aside className="hv2-postfree" aria-labelledby="hv2-postfree-h">
      <h3 id="hv2-postfree-h">Posting work is free.</h3>
      <p>Property managers, boards, builders and owners never pay to post a project or to browse businesses. Posts follow our <a href={termsHref}>terms</a>.</p>
      <a href={postHref} className="hv2-cta2" data-ev="home_cta_clicked" data-ev-place="pro-buyers" data-ev-role="property_manager">Post a project free</a>
    </aside>
  );
}

/** Signed in as a buyer: nothing to sell them, only what is free. */
export function BuyerNote({ postHref, termsHref }: { postHref: string; termsHref: string }) {
  return <section className="hv2-pro slim"><PostFree postHref={postHref} termsHref={termsHref} /></section>;
}

/** Already on Trade Pro: the two pages they came for, and no offer. */
export function ProMember({ feed, billing }: { feed: string; billing: string }) {
  return (
    <section className="hv2-pro slim" aria-labelledby="hv2-promember-h">
      <aside className="hv2-postfree">
        <h2 id="hv2-promember-h">You have Trade Pro.</h2>
        <p>Work that matches your trades and regions shows up in your feed. Change either any time.</p>
        <div className="hv2-hero-ctas">
          <a href={feed} className="pf-btn mint hv2-cta" data-ev="home_cta_clicked" data-ev-place="pro-member">Open your matches</a>
          <a href={billing} className="hv2-cta2" data-ev="home_cta_clicked" data-ev-place="pro-member">Manage your plan</a>
        </div>
      </aside>
    </section>
  );
}
