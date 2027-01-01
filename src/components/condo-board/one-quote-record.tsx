"use client";

import { useEffect, useState } from "react";
import {
  ANSWERS,
  CHECKS,
  MAX_ASKED,
  REASONS,
  askedSummary,
  blankAsked,
  gaps,
  quoteCount,
  reasonHeading,
  recordText,
  usedRows,
  type Answer,
  type Asked,
  type OneQuoteRecord,
} from "@/lib/condo-board/one-quote";
import { PrintRoot } from "./print-root";

const input =
  "mt-1 block w-full rounded-lg border border-[#D5D7E6] bg-white px-3 py-2 text-[15px] font-normal text-[#1B1D3A] focus:border-[#282B59] focus:outline-none focus:ring-2 focus:ring-[#91F2CF]";
const lbl = "block text-sm font-semibold text-[#1B1D3A]";
const hint = "font-normal text-[#4B4F6B]";
const focusRing = "focus:outline-none focus-visible:ring-2 focus-visible:ring-[#91F2CF] focus-visible:ring-offset-2";
const primary = `inline-flex items-center justify-center rounded-full bg-[#282B59] px-5 py-2.5 text-sm font-bold text-white hover:opacity-90 ${focusRing}`;
const secondary = `inline-flex items-center justify-center rounded-full border-2 border-[#282B59] bg-white px-5 py-2 text-sm font-bold text-[#282B59] hover:bg-[#F5F5FA] ${focusRing}`;
const box = "size-4 shrink-0 mt-0.5 accent-[#282B59]";

const cell = "border border-black/30 px-1.5 py-1 text-left align-top";
const h2 = "mt-4! text-[12pt]! font-bold!";

/** The sheet itself: blanks print as empty lines, so it also works by hand. */
function Sheet({ r }: { r: OneQuoteRecord }) {
  const rows = usedRows(r.asked);
  const filler = Math.max(0, 5 - rows.length);
  return (
    <div className="text-[10.5pt] leading-snug text-black">
      <h1 className="text-[16pt]! font-bold!">Record of quotes requested</h1>
      <div className="mt-1 text-[9pt]">Filled in by the board with the free sheet at pmrfp.com/resources/only-one-quote. PMRFP has not checked it.</div>
      <table className="mt-3 w-full border-collapse">
        <tbody>
          <tr><th className={`${cell} w-[22%] font-semibold`}>Building</th><td className={cell}>{r.building.trim() || "\u00a0"}</td></tr>
          <tr><th className={`${cell} font-semibold`}>Job</th><td className={`${cell} whitespace-pre-line`}>{r.job.trim() || "\u00a0"}</td></tr>
        </tbody>
      </table>
      <h2 className={h2}>Who we asked</h2>
      {rows.length > 0 && <div className="mt-1">{askedSummary(r.asked)}</div>}
      <table className="mt-1 w-full border-collapse text-[9.5pt]">
        <thead>
          <tr>{["Company", "Date asked", "Answer", "Price or note"].map((h) => <th key={h} className={`${cell} font-semibold`}>{h}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((a) => (
            <tr key={a.id}>
              <td className={cell}>{a.company.trim()}</td>
              <td className={cell}>{a.date}</td>
              <td className={cell}>{ANSWERS.find((x) => x.v === a.answer)?.t ?? ""}</td>
              <td className={cell}>{a.note.trim()}</td>
            </tr>
          ))}
          {Array.from({ length: filler }, (_, i) => (
            <tr key={`f${i}`}>{[0, 1, 2, 3].map((c) => <td key={c} className={cell}>&nbsp;</td>)}</tr>
          ))}
        </tbody>
      </table>
      <h2 className={h2}>{reasonHeading(r.asked)}</h2>
      <div className="mt-1 space-y-0.5">
        {REASONS.map((x) => <div key={x.v}>{r.reasons.includes(x.v) ? "[x]" : "[  ]"} {x.t}</div>)}
        <div className="min-h-7 whitespace-pre-line border-b border-black/30 pt-1">{r.reasonNote.trim()}</div>
      </div>
      <h2 className={h2}>Checked before deciding</h2>
      <div className="mt-1 space-y-0.5">
        {CHECKS.map((x) => <div key={x.v}>{r.checks.includes(x.v) ? "[x]" : "[  ]"} {x.t}</div>)}
      </div>
      <h2 className={h2}>Decision</h2>
      <div className="h-7 border-b border-black/30" />
      <div className="mt-10 grid grid-cols-3 gap-6 text-[9pt]">
        {["Date", "Moved by", "Seconded by"].map((t) => <div key={t} className="border-t border-black/50 pt-1">{t}</div>)}
      </div>
    </div>
  );
}

function CheckList<T extends string>({ legend, options, value, onChange }: { legend: string; options: readonly { v: T; t: string }[]; value: T[]; onChange: (v: T[]) => void }) {
  return (
    <fieldset>
      <legend className={lbl}>{legend}</legend>
      <div className="mt-2 space-y-2">
        {options.map((o) => (
          <label key={o.v} className="flex items-start gap-2 text-[15px] leading-snug text-[#1B1D3A]">
            <input
              type="checkbox"
              className={box}
              checked={value.includes(o.v)}
              onChange={(e) => onChange(e.target.checked ? [...value, o.v] : value.filter((x) => x !== o.v))}
            />
            {o.t}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/**
 * The board's record of who it asked. Everything stays in this browser tab:
 * no request, no storage. data-clarity-mask keeps names and prices out of
 * Microsoft Clarity recordings.
 */
export function OneQuoteRecordTool({ compareHref }: { compareHref: string }) {
  const [r, setR] = useState<OneQuoteRecord>({
    building: "",
    job: "",
    asked: [blankAsked(1), blankAsked(2), blankAsked(3)],
    reasons: [],
    reasonNote: "",
    checks: [],
  });
  /** Counts presses, so every press prints again; 0 means no sheet on the page. */
  const [printNo, setPrintNo] = useState(0);
  const [printFailed, setPrintFailed] = useState(false);
  /** True once the current answers were printed or copied. */
  const [kept, setKept] = useState(false);
  const [copied, setCopied] = useState<"" | "yes" | "no">("");
  const set = <K extends keyof OneQuoteRecord>(k: K, v: OneQuoteRecord[K]) => {
    setCopied("");
    setKept(false);
    setR((x) => ({ ...x, [k]: v }));
  };
  const setRow = (id: number, patch: Partial<Asked>) => set("asked", r.asked.map((a) => (a.id === id ? { ...a, ...patch } : a)));

  // The sheet is only on the page while printing, so the browser's own Print still prints the article.
  // Phones can fire afterprint while their preview is still open, so it goes on the next tap or key after that.
  useEffect(() => {
    if (!printNo) return;
    const remove = () => setPrintNo(0);
    const after = () => {
      window.addEventListener("pointerdown", remove);
      window.addEventListener("keydown", remove);
    };
    window.addEventListener("afterprint", after);
    // Let React put the sheet in the page before the print dialog opens.
    const t = setTimeout(() => {
      try {
        window.print();
        setKept(true);
      } catch {
        setPrintFailed(true);
        setPrintNo(0);
      }
    }, 60);
    return () => {
      clearTimeout(t);
      window.removeEventListener("afterprint", after);
      window.removeEventListener("pointerdown", remove);
      window.removeEventListener("keydown", remove);
    };
  }, [printNo]);

  async function copy() {
    setCopied("");
    setPrintFailed(false);
    try {
      await navigator.clipboard.writeText(recordText(r));
      setCopied("yes");
      setKept(true);
    } catch {
      setCopied("no");
    }
  }

  const missing = gaps(r);
  const started = !!(r.building.trim() || r.job.trim() || usedRows(r.asked).length || r.reasons.length || r.reasonNote.trim() || r.checks.length);

  // Nothing is saved, so ask before the page closes on answers that were never printed or copied.
  const atRisk = started && !kept;
  useEffect(() => {
    if (!atRisk) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [atRisk]);

  return (
    <div data-clarity-mask="True" className="mt-6 space-y-6 rounded-2xl border border-[#D5D7E6] bg-white p-4 leading-normal sm:p-6">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className={lbl}>
          Building <span className={hint}>(optional)</span>
          <input className={input} maxLength={120} autoComplete="off" value={r.building} onChange={(e) => set("building", e.target.value)} />
        </label>
        <label className={lbl}>
          The job
          <input className={input} maxLength={300} autoComplete="off" placeholder="Garage door: replace broken spring" value={r.job} onChange={(e) => set("job", e.target.value)} />
        </label>
      </div>

      <fieldset>
        <legend className={lbl}>Who you asked <span className={hint}>(include the company that quoted)</span></legend>
        <div className="mt-2 space-y-3">
          {r.asked.map((a, i) => (
            <div key={a.id} role="group" aria-label={`Company ${i + 1}`} className="grid gap-3 rounded-xl bg-[#F5F5FA] p-3 sm:grid-cols-2">
              <label className={lbl}>
                Company {i + 1}
                <input className={input} maxLength={120} autoComplete="off" value={a.company} onChange={(e) => setRow(a.id, { company: e.target.value })} />
              </label>
              <label className={lbl}>
                Date asked
                <input type="date" className={input} value={a.date} onChange={(e) => setRow(a.id, { date: e.target.value })} />
              </label>
              <label className={lbl}>
                Answer
                <select className={input} value={a.answer} onChange={(e) => setRow(a.id, { answer: e.target.value as Answer | "" })}>
                  <option value="">Choose one</option>
                  {ANSWERS.map((o) => <option key={o.v} value={o.v}>{o.t}</option>)}
                </select>
              </label>
              <label className={lbl}>
                {a.answer === "quoted" ? "Price quoted" : "Note"} {a.answer !== "quoted" && <span className={hint}>(such as why they said no)</span>}
                <input className={input} maxLength={200} autoComplete="off" value={a.note} onChange={(e) => setRow(a.id, { note: e.target.value })} />
              </label>
            </div>
          ))}
        </div>
        {r.asked.length < MAX_ASKED && (
          <button type="button" className={`${secondary} mt-3`} onClick={() => set("asked", [...r.asked, blankAsked(Math.max(...r.asked.map((a) => a.id)) + 1)])}>
            Add a company
          </button>
        )}
      </fieldset>

      <div role="status">
        {quoteCount(r.asked) > 1 && (
          <div className="rounded-xl bg-[#DDFBF0] p-3 text-[15px] text-[#1B1D3A]">
            You have more than one quote. <a className="font-bold! underline!" href={compareHref} target="_blank" rel="noopener">Compare them side by side (opens in a new tab)</a>.
          </div>
        )}
      </div>

      <CheckList legend="Why one quote" options={REASONS} value={r.reasons} onChange={(v) => set("reasons", v)} />
      <label className={lbl}>
        Anything to add <span className={hint}>(optional)</span>
        <textarea className={input} rows={2} maxLength={600} value={r.reasonNote} onChange={(e) => set("reasonNote", e.target.value)} />
      </label>
      <CheckList legend="What you have checked" options={CHECKS} value={r.checks} onChange={(v) => set("checks", v)} />

      {started && missing.length > 0 && (
        <div className="rounded-xl bg-[#F5F5FA] p-3 text-[15px] text-[#1B1D3A]">
          <div className="font-bold">Still to do</div>
          <ul className="mt-1 list-disc space-y-1 pl-5">{missing.map((m) => <li key={m}>{m}</li>)}</ul>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={primary} onClick={() => { setPrintFailed(false); setPrintNo((n) => n + 1); }}>{started ? "Print or save as PDF" : "Print a blank sheet"}</button>
        {started && <button type="button" className={secondary} onClick={copy}>Copy as text</button>}
        <span role="status" className={`text-sm ${copied === "no" || printFailed ? "text-red-700" : "text-[#1B1D3A]"}`}>
          {printFailed
            ? "This browser cannot print. Use Copy as text, or open the page in Safari or Chrome."
            : copied === "yes"
              ? "Copied. Paste it into your minutes."
              : copied === "no"
                ? "Your browser blocked the copy. Use Print instead."
                : ""}
        </span>
      </div>
      <div className="text-sm text-[#4B4F6B]">What you type stays in this browser tab. It is not saved or sent to PMRFP, and it clears when you reload or close the page.</div>

      {printNo > 0 && <PrintRoot><Sheet r={r} /></PrintRoot>}
    </div>
  );
}
