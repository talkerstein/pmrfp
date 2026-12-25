"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { BOARD_SCOPE, type QuoteComparison, type QuoteReading } from "@/lib/condo-board/quote-math";
import { BASIS, COVERAGE_WORD, money } from "@/lib/condo-board/report-text";

export type ReportData =
  | { mode: "check"; reading: QuoteReading; questions: string[]; scope: string }
  | {
      mode: "compare";
      comparison: QuoteComparison;
      names: Record<string, string>;
      incumbentIds: string[];
      statement: string;
      clarify: string;
      recommendation: string | null;
      reason: string;
    };

const cell = "border border-black/30 px-1.5 py-1 text-left align-top";
// `!`: the site shell resets h1-h3 to `font: inherit; margin: 0` outside any CSS layer.
const h2 = "mt-4! text-[12pt]! font-bold!";

function CostRow({ r, name, incumbent }: { r: QuoteReading; name: string; incumbent?: boolean }) {
  return (
    <tr>
      <td className={cell}>{name}{incumbent ? " (current vendor)" : ""}</td>
      <td className={cell}>{r.annual != null ? `${money(r.annual)} ${BASIS[r.taxBasis]}` : r.price != null ? `${money(r.price)}, period not stated` : "no price"}</td>
      <td className={cell}>{r.oneTime ? money(r.oneTime) : "none stated"}</td>
      <td className={cell}>{BASIS[r.taxBasis]}</td>
      <td className={cell}>{r.termMonths != null ? `${r.termMonths} months${r.partialTerm ? " (under a year)" : ""}` : "not stated"}</td>
      <td className={cell}>{r.visitsPerWeek != null ? `${r.visitsPerWeek} a week` : "not stated"}</td>
      <td className={cell}>{r.gaps.length} of {BOARD_SCOPE.length}</td>
    </tr>
  );
}

function CostHead() {
  return (
    <thead>
      <tr>
        {["Quote", "Recurring, per year", "First-year extras (one-time)", "Tax", "Term", "Visits", "Scope gaps"].map((h) => (
          <th key={h} className={`${cell} font-semibold`}>{h}</th>
        ))}
      </tr>
    </thead>
  );
}

function NoteLines({ n = 4 }: { n?: number }) {
  return (
    <div>
      {Array.from({ length: n }, (_, i) => <div key={i} className="h-7 border-b border-black/30" />)}
    </div>
  );
}

/** The report itself: letter paper, black on white. */
function Report({ data }: { data: ReportData }) {
  const date = new Date().toLocaleDateString("en-CA", { year: "numeric", month: "long", day: "numeric" });
  const detailOnNewPage = data.mode === "compare" && data.comparison.quotes.length > 3;
  return (
    <div className="text-[10.5pt] leading-snug text-black">
      <h1 className="text-[16pt]! font-bold!">
        Common-area cleaning: {data.mode === "check" ? "quote check" : `comparison of ${data.comparison.quotes.length} quotes`}
      </h1>
      <p className="mt-1 text-[9pt]">
        Prepared {date} with PMRFP&apos;s free condo board check (pmrfp.com/for/condo-boards). Figures as the board entered them; PMRFP has not checked them. Recurring costs are shown per year and kept apart from one-time charges and tax.
      </p>

      <h2 className={h2}>Costs</h2>
      <table className="mt-1 w-full border-collapse text-[9.5pt]">
        <CostHead />
        <tbody>
          {data.mode === "check" ? (
            <CostRow r={data.reading} name="This quote" />
          ) : (
            data.comparison.quotes.map((r) => <CostRow key={r.id} r={r} name={data.names[r.id]} incumbent={data.incumbentIds.includes(r.id)} />)
          )}
        </tbody>
      </table>

      {data.mode === "compare" && <p className="mt-2 font-semibold">{data.statement}</p>}

      {data.mode === "compare" && (
        <>
          <h2 className={h2}>Board decision</h2>
          {data.recommendation ? (
            <p className="mt-1">Recommended: <strong>{data.names[data.recommendation]}</strong>{data.incumbentIds.includes(data.recommendation) ? " (keep the current vendor)" : ""}{data.reason.trim() ? `. Reason: ${data.reason.trim()}` : ""}</p>
          ) : (
            <p className="mt-1">No recommendation recorded yet.</p>
          )}
          <NoteLines n={3} />
        </>
      )}

      <div className={detailOnNewPage ? "break-before-page pt-2" : ""}>
        <h2 className={h2}>Scope</h2>
        <table className="mt-1 w-full border-collapse text-[9pt]">
          <thead>
            <tr>
              <th className={`${cell} font-semibold`}>Item</th>
              {data.mode === "check" ? (
                <th className={`${cell} font-semibold`}>This quote</th>
              ) : (
                data.comparison.quotes.map((r) => <th key={r.id} className={`${cell} font-semibold`}>{data.names[r.id]}</th>)
              )}
            </tr>
          </thead>
          <tbody>
            {BOARD_SCOPE.map((s) => (
              <tr key={s.key}>
                <td className={cell}>{s.label}</td>
                {data.mode === "check" ? (
                  <td className={cell}>{COVERAGE_WORD[data.reading.coverage[s.key]]}</td>
                ) : (
                  data.comparison.quotes.map((r) => <td key={r.id} className={cell}>{COVERAGE_WORD[r.coverage[s.key]]}</td>)
                )}
              </tr>
            ))}
          </tbody>
        </table>

        <h2 className={h2}>Next questions for the vendor{data.mode === "compare" ? "s" : ""}</h2>
        {data.mode === "check" ? (
          <ol className="mt-1 list-decimal pl-5">
            {data.questions.map((q) => <li key={q}>{q}</li>)}
          </ol>
        ) : (
          <p className="mt-1 whitespace-pre-line">{data.clarify}</p>
        )}

        {data.mode === "check" && (
          <>
            <h2 className={h2}>Decision notes</h2>
            <NoteLines n={4} />
          </>
        )}
      </div>
    </div>
  );
}

/**
 * Rendered at the end of <body> and only visible when printing: the print
 * rule hides everything else on the page, so "Print" gives just this report.
 * It sits outside the masked pilot block, so it carries its own
 * data-clarity-mask: Clarity records hidden text too, and this holds prices.
 */
export function PrintableReport({ data }: { data: ReportData | null }) {
  const [mounted, setMounted] = useState(false);
  // The portal target only exists in the browser.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setMounted(true), []);
  if (!mounted || !data) return null;
  return createPortal(
    <div className="board-print-root" data-clarity-mask="True">
      <style>{`
        .board-print-root { display: none; }
        @media print {
          @page { size: letter; margin: 0.55in; }
          body > *:not(.board-print-root) { display: none !important; }
          .board-print-root { display: block !important; }
        }
      `}</style>
      <Report data={data} />
    </div>,
    document.body,
  );
}
