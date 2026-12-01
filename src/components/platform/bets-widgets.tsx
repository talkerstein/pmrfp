"use client";

import { useState } from "react";
import { fmt } from "@/i18n/format";

/** Copies a public link to the clipboard. Nothing is sent anywhere. */
export function CopyLink({ url, label, done }: { url: string; label: string; done: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="pf-btn mint"
      style={{ minHeight: 48 }}
      onClick={() => {
        navigator.clipboard?.writeText(url).then(() => setCopied(true), () => setCopied(false));
      }}
    >
      <span aria-live="polite">{copied ? done : label}</span>
    </button>
  );
}

export const BID_GO = 5;
export const BID_MAYBE = 3;
export type BidVerdict = "go" | "maybe" | "pass";

/** Canvas board "Should I bid?": every question counts the same; 5 or 6 yes is go, 3 or 4 maybe, fewer is pass. */
export function bidVerdict(yes: number): BidVerdict {
  return yes >= BID_GO ? "go" : yes >= BID_MAYBE ? "maybe" : "pass";
}

interface Outcome { t: string; b: string; cta: string }
export interface ShouldBidCopy {
  yes: string;
  no: string;
  questions: string[];
  count: string;
  wait: { t: string; b: string };
  go: Outcome;
  maybe: Outcome;
  pass: Outcome;
  foot: string;
}

/**
 * Six yes/no taps and a verdict, all in the browser. Nothing is stored or
 * sent: the button only opens the tender (to save it) or the search.
 */
export function ShouldBid({ t, tenderHref, searchHref }: { t: ShouldBidCopy; tenderHref: string; searchHref: string }) {
  // null = not answered yet: no verdict until all six are tapped.
  const [a, setA] = useState<(boolean | null)[]>(() => t.questions.map(() => null));
  const yes = a.filter((x) => x === true).length;
  const done = a.every((x) => x !== null);
  const v = bidVerdict(yes);
  const out = done ? t[v] : null;
  const set = (i: number, val: boolean) => setA((cur) => cur.map((x, j) => (j === i ? val : x)));
  return (
    <div className="pf-wrap" style={{ gap: 24, alignItems: "flex-start" }}>
      <div className="pf-stack" style={{ flex: "999 1 520px", gap: 12 }}>
        {t.questions.map((q, i) => (
          <div key={q} className="pf-prow" role="group" aria-label={q}>
            <strong className="pf-grow" style={{ fontSize: 16 }}>{q}</strong>
            <span className="pf-row" style={{ gap: 8 }}>
              <button type="button" className={`pf-btn${a[i] === true ? "" : " out"}`} style={{ minWidth: 64 }} aria-pressed={a[i] === true} onClick={() => set(i, true)}>{t.yes}</button>
              <button type="button" className={`pf-btn${a[i] === false ? "" : " out"}`} style={{ minWidth: 64 }} aria-pressed={a[i] === false} onClick={() => set(i, false)}>{t.no}</button>
            </span>
          </div>
        ))}
      </div>
      <aside className={`pf-verdict pf-stack ${out ? v : "wait"}`} style={{ gap: 10 }} aria-live="polite">
        <span className="pf-mo" style={{ color: "inherit" }}>{fmt(t.count, { n: yes })}</span>
        <strong className="pf-h" style={{ fontSize: 44, letterSpacing: -1.6, lineHeight: 1, color: "inherit" }}>{(out ?? t.wait).t}</strong>
        <span>{(out ?? t.wait).b}</span>
        <div className="pf-bar6" aria-hidden>{a.map((x, i) => <i key={i} className={x ? "on" : undefined} />)}</div>
        {out && <a href={v === "pass" ? searchHref : tenderHref} className="pf-btn" style={{ minHeight: 52 }}>{out.cta}</a>}
        <span style={{ fontSize: 13 }}>{t.foot}</span>
      </aside>
    </div>
  );
}
