import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "@/i18n/link";
import { daysUntil } from "@/lib/data/fomo";
import type { RfpListItem } from "@/lib/data/types";
import { DIGEST_ADDRESS } from "@/lib/digest/config";
import { LIFECYCLE_REPLY_TO } from "@/lib/lifecycle/config";
import { requirePlatformAdmin } from "@/lib/platform/admin";
import { openTenders } from "@/lib/platform/feed";
import { PRICING } from "@/lib/site";
import { setLangFrom } from "@/i18n/server";

/**
 * Canvas boards "Lifecycle emails" and "Follow-up emails": six proposed
 * templates, shown as previews for the owner. Admin-only and in English
 * (src/i18n/README.md). Nothing on this page sends an email or touches a
 * workflow; the emails PMRFP sends today are under /admin/lifecycle. The
 * tender rows are real open tenders, read when the page loads.
 */
export const metadata: Metadata = { title: "Email previews · Admin" };

const MONTH = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const day = (d: string | null) => (d ? Number(d.slice(8, 10)) : "—");
const mon = (d: string | null) => (d ? MONTH[Number(d.slice(5, 7)) - 1] : "");
const meta = (r: RfpListItem) => [r.categories[0], r.city ?? r.province].filter(Boolean).join(" - ");
const left = (r: RfpListItem) => {
  const d = daysUntil(r.deadline);
  return d === null ? "no closing date" : d <= 0 ? "closes today" : d === 1 ? "closes tomorrow" : `${d} days left`;
};
const tone = (r: RfpListItem) => {
  const d = daysUntil(r.deadline);
  return d !== null && d <= 2 ? { background: "var(--pf-red-bg)", color: "var(--pf-red)" } : d !== null && d <= 7 ? { background: "var(--pf-amber-bg)", color: "var(--pf-amber)" } : { background: "var(--pf-chip)", color: "var(--pf-card)" };
};

function TenderRow({ r }: { r: RfpListItem }) {
  return (
    <div className="pf-row" style={{ gap: 12, background: "var(--pf-ground)", borderRadius: 14, padding: 12, alignItems: "flex-start" }}>
      <span style={{ width: 58, flex: "none", borderRadius: 12, padding: "8px 0", textAlign: "center", ...tone(r) }}>
        <strong style={{ display: "block", fontFamily: "var(--pf-fp)", fontSize: 22, lineHeight: 1 }}>{day(r.deadline)}</strong>
        <span style={{ fontFamily: "var(--pf-fm)", fontSize: 11 }}>{mon(r.deadline)}</span>
      </span>
      <span><strong>{r.title}</strong><br /><span className="pf-mu" style={{ fontSize: 14 }}>{[meta(r), left(r)].filter(Boolean).join(" - ")}</span></span>
    </div>
  );
}

function Tile({ k, bg, t, d }: { k: string; bg: string; t: string; d: string }) {
  return (
    <div className="pf-row" style={{ gap: 12, background: "var(--pf-ground)", borderRadius: 14, padding: 12 }}>
      <span style={{ width: 58, flex: "none", borderRadius: 12, padding: "8px 0", textAlign: "center", background: bg, fontFamily: "var(--pf-fp)", fontWeight: 700, fontSize: 18 }}>{k}</span>
      <span><strong>{t}</strong><br /><span className="pf-mu" style={{ fontSize: 14 }}>{d}</span></span>
    </div>
  );
}

interface Mail { when: string; trigger: string; stop: string; subject: string; mint?: boolean; eyebrow?: string; head: ReactNode; body: ReactNode; cta: string; note?: string; footer: string }

export default async function PlatformEmailsPage({ params }: { params: Promise<object> }) {
  await setLangFrom(params);
  await requirePlatformAdmin();
  const open = await openTenders("CA");
  const two = open.slice(0, 2);
  const four = open.slice(0, 4);
  const three = open.slice(0, 3);
  const tomorrow = four.filter((r) => (daysUntil(r.deadline) ?? 99) <= 1).length;
  const std = `PMRFP, ${DIGEST_ADDRESS}. Unsubscribe - Email settings`;
  const none = <span className="pf-mu">No open tender on the board right now, so this email would not be sent.</span>;

  const mails: Mail[] = [
    {
      when: "Minute 0 - welcome",
      trigger: "registration completed, right away",
      stop: "sent once",
      subject: `Welcome to PMRFP. ${two.length} tenders already match you.`,
      head: <>You are in. <span style={{ color: "var(--pf-mint)" }}>Here is what is open for you.</span></>,
      body: <><span>We set your feed to <strong>[trades] in [area]</strong>, from what you told us.</span>{two.length ? two.map((r) => <TenderRow key={r.slug} r={r} />) : none}</>,
      cta: "See my opportunities",
      note: "One thing left: add your company name so property managers can find you.",
      footer: std,
    },
    {
      when: "Day 1 - only if setup is unfinished",
      trigger: "24 hours after signup, if setup is not complete",
      stop: "setup is completed, or after this one send",
      subject: "Two answers and your feed is ready",
      mint: true,
      head: "Right now you are seeing every tender in the country.",
      body: <><span>Tell us two things and we cut it down to the work you can actually win.</span><Tile k="01" bg="rgba(30,33,71,.08)" t="Your trades" d="A few taps" /><Tile k="02" bg="rgba(30,33,71,.08)" t="Where you work" d="One tap" /></>,
      cta: "Pick up where I left off",
      note: "The link opens the step you stopped on. Sent once.",
      footer: std,
    },
    {
      when: "Every week - digest",
      trigger: "weekly schedule, for members with the digest on",
      stop: "member unsubscribes or turns the digest off",
      subject: `${four.length} open tenders in your trades.${tomorrow ? ` ${tomorrow} closes tomorrow.` : ""}`,
      eyebrow: "[trades] - Canada",
      head: "Your week in tenders.",
      body: (
        <>
          {four.length ? four.map((r) => (
            <div key={r.slug} className="pf-row" style={{ gap: 12, padding: "12px 0", borderBottom: "1px solid var(--pf-line-soft)", alignItems: "flex-start" }}>
              <strong style={{ width: 54, flex: "none", color: tone(r).color }}>{r.deadline ? `${mon(r.deadline).charAt(0)}${mon(r.deadline).slice(1).toLowerCase()} ${day(r.deadline)}` : "—"}</strong>
              <span><strong>{r.title}</strong><br /><span className="pf-mu" style={{ fontSize: 14 }}>{meta(r)}</span></span>
            </div>
          )) : none}
          <div style={{ background: "var(--pf-navy)", color: "#fff", borderRadius: 14, padding: "14px 16px" }}>
            <span className="pf-mo" style={{ fontSize: 11, color: "var(--pf-mint)" }}>Trade Pro</span><br />
            Matching alerts by email, plus private RFPs from property managers. ${PRICING.proAnnual} CAD/year.
          </div>
        </>
      ),
      cta: `Open all ${four.length}`,
      footer: "You get this because you asked for a weekly digest. Unsubscribe - Change trades or area",
    },
    {
      when: "Day 3 - only if setup is unfinished",
      trigger: "72 hours after signup, if setup is not complete",
      stop: "setup is completed, or after this one send",
      subject: `${open.length} tenders are open this week. Are any yours?`,
      head: "We do not know your trade yet. So here is everything.",
      body: <><span>These are open in Canada now. Pick your trade and we only show you the ones you can bid.</span>{three.length ? three.map((r) => <TenderRow key={r.slug} r={r} />) : none}</>,
      cta: "Show me only my trade",
      note: "Tenders are real, pulled at send time. No tender in range means this email is not sent.",
      footer: std,
    },
    {
      when: "Day 7 - last setup reminder",
      trigger: "7 days after signup, if setup is not complete",
      stop: "always. No setup reminders after this one.",
      subject: "Last one from us about setup",
      mint: true,
      head: "One tap and we stop guessing.",
      body: <><span>Tap your trade below. That is the whole setup. If none fit, ignore this and we will not ask again.</span><Tile k="01" bg="rgba(30,33,71,.08)" t="Roofing - HVAC - Electrical" d="Each trade is its own link. One tap saves it." /><Tile k="02" bg="rgba(30,33,71,.08)" t="Cleaning - Landscaping - Snow" d="More trades on the next screen." /></>,
      cta: "See all trades",
      note: "After this the member only gets the weekly digest, unless they turn it off.",
      footer: std,
    },
    {
      when: "30 days quiet - win back",
      trigger: "no login for 30 days, setup complete, digest still on",
      stop: "member logs in, or after one send per 90 days",
      subject: "What you missed in [trade] this month",
      head: "A month of [trade] work, in three lines.",
      body: <><span>You have not been by in a while. Here is what moved in [region].</span><Tile k="[n]" bg="var(--pf-mint)" t="new tenders in your trade" d="[n] are still open" /><Tile k="[n]" bg="#FFD98A" t="contracts awarded" d="See who won and for how much" /><Tile k="[n]" bg="#C9CCF2" t="private jobs posted near you" d="Shown only when the count is above zero" /></>,
      cta: "See what is still open",
      note: "Opens the personal opportunity report. Counts come from the member's own filters.",
      footer: std,
    },
  ];

  return (
    <div className="pf-stack" style={{ gap: 20 }}>
      <div className="pf-wrap" style={{ gap: 10, alignItems: "center" }}>
        <h1 className="pf-h pf-grow" style={{ fontSize: 36, letterSpacing: -1.2 }}>Lifecycle emails. <span className="pf-hl" style={{ borderRadius: 12, padding: "0 10px" }}>Previews only.</span></h1>
        <span className="pf-tag amber">Proposed - nothing here is sent</span>
      </div>
      <p className="pf-mu" style={{ margin: 0, maxWidth: 820 }}>
        Six proposed templates from the design. Words in [brackets] are filled per member at send time. Tender rows are real open tenders, read just now. The emails PMRFP sends today are in <Link href="/admin/lifecycle" style={{ fontWeight: 700 }}>Admin, Lifecycle</Link>; this page changes none of them.
      </p>
      <div className="pf-steps" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(340px, 100%), 1fr))", gap: 28, alignItems: "start" }}>
        {mails.map((m) => (
          <article key={m.when} className="pf-stack" style={{ gap: 10 }}>
            <div className="pf-mo">{m.when}</div>
            <div style={{ background: "var(--pf-navy)", color: "#fff", borderRadius: 12, padding: "10px 14px", fontSize: 13 }}>
              <span className="pf-mo" style={{ fontSize: 11, color: "var(--pf-mint)" }}>Proposed send rules</span><br />
              <strong>Trigger:</strong> {m.trigger}<br />
              <strong>Stops when:</strong> {m.stop}
            </div>
            <div className="pf-card" style={{ borderRadius: 12, padding: "10px 14px" }}>
              <strong>{m.subject}</strong><br />
              <span className="pf-mu" style={{ fontSize: 13 }}>PMRFP &lt;{LIFECYCLE_REPLY_TO}&gt;</span>
            </div>
            <div className="pf-mail">
              <div className={`hd${m.mint ? " mint" : ""}`}>
                <div style={{ fontFamily: "var(--pf-fp)", fontWeight: 700, fontSize: 18 }}>pmrfp.com</div>
                {m.eyebrow && <div className="pf-mo" style={{ color: "var(--pf-mint)", marginTop: 8 }}>{m.eyebrow}</div>}
                <div style={{ fontFamily: "var(--pf-fp)", fontWeight: 700, fontSize: 30, lineHeight: 1.08, letterSpacing: -1, marginTop: 8 }}>{m.head}</div>
              </div>
              <div className="bd">
                {m.body}
                <span className="fake">{m.cta}</span>
                {m.note && <span className="pf-mu" style={{ fontSize: 13 }}>{m.note}</span>}
              </div>
              <div className="ft">{m.footer}</div>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
