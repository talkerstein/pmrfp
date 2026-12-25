"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  BOARD_SCOPE,
  COVERAGE,
  MAX_QUOTES,
  boardQuestions,
  compareQuotes,
  draftScope,
  readQuote,
  scopeLabel,
  type Coverage,
  type QuoteError,
  type QuoteInput,
  type ScopeKey,
} from "@/lib/condo-board/quote-math";
import { BASIS, COVERAGE_WORD, checkSummary, clarifyText, comparisonStatement, money } from "@/lib/condo-board/report-text";
import { GTA_MUNICIPALITIES, OUTSIDE_GTA } from "@/lib/condo-board/pilot";
import { makeHandoff, saveHandoff } from "@/lib/condo-board/handoff";
import { track } from "@/lib/tracking/client";
import { PrintableReport, type ReportData } from "./board-report";

type Path = "check" | "compare" | "need";
type Seed = { scope: string; coverage: Partial<Record<ScopeKey, Coverage>> };

const input =
  "mt-1 block w-full rounded-lg border border-[#D5D7E6] bg-white px-3 py-2 text-[15px] font-normal text-[#1B1D3A] focus:border-[#282B59] focus:outline-none focus:ring-2 focus:ring-[#91F2CF]";
const lbl = "block text-sm font-semibold text-[#1B1D3A]";
const hint = "font-normal text-[#4B4F6B]";
const primary =
  "inline-flex items-center justify-center rounded-full bg-[#282B59] px-5 py-2.5 text-sm font-bold text-white hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#91F2CF] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50";
const secondary =
  "inline-flex items-center justify-center rounded-full border-2 border-[#282B59] bg-white px-5 py-2 text-sm font-bold text-[#282B59] hover:bg-[#F5F5FA] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#91F2CF] focus-visible:ring-offset-2";
const card = "rounded-2xl border border-[#D5D7E6] bg-white p-4 sm:p-5";
const pill = (on: boolean) =>
  `cursor-pointer rounded-full border px-3 py-1.5 text-sm has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[#91F2CF] ${
    on ? "border-[#282B59] bg-[#282B59] text-white" : "border-[#D5D7E6] bg-white text-[#1B1D3A] hover:border-[#282B59]"
  }`;

const LETTERS = "ABCDEF";

function blankQuote(id: string): QuoteInput {
  return { id, label: "", price: "", period: "", taxBasis: "unknown", termMonths: "", visitsPerWeek: "", oneTime: "", coverage: {} };
}

/** A group of one-tap choices (radio buttons drawn as pills). */
function Choice<T extends string>({
  legend,
  name,
  value,
  options,
  onChange,
  small,
}: {
  legend: string;
  name: string;
  value: T | "";
  options: { v: T; t: string }[];
  onChange: (v: T) => void;
  small?: boolean;
}) {
  return (
    <fieldset>
      <legend className={small ? "text-sm text-[#1B1D3A]" : lbl}>{legend}</legend>
      <div className="mt-1 flex flex-wrap gap-1.5">
        {options.map((o) => (
          <label key={o.v} className={pill(value === o.v)}>
            <input type="radio" className="sr-only" name={name} value={o.v} checked={value === o.v} onChange={() => onChange(o.v)} />
            {o.t}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

const COVERAGE_OPTIONS = COVERAGE.map((c) => ({ v: c, t: COVERAGE_WORD[c] }));

function FieldError({ errors, codes, children }: { errors: QuoteError[]; codes: QuoteError[]; children: React.ReactNode }) {
  if (!codes.some((c) => errors.includes(c))) return null;
  return <span className="mt-1 block text-xs font-semibold text-red-700">{children}</span>;
}

/** The fields of one quote. Everything stays in this browser tab. */
function QuoteFields({
  q,
  onChange,
  compact,
  incumbent,
  onIncumbent,
}: {
  q: QuoteInput;
  onChange: (q: QuoteInput) => void;
  compact?: boolean;
  incumbent?: boolean;
  onIncumbent?: (v: boolean) => void;
}) {
  const id = useId();
  const r = readQuote(q);
  const set = <K extends keyof QuoteInput>(k: K, v: QuoteInput[K]) => onChange({ ...q, [k]: v });
  const setCov = (k: ScopeKey, c: Coverage) => onChange({ ...q, coverage: { ...q.coverage, [k]: c } });
  return (
    <div className="space-y-4">
      {compact && (
        <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
          <label className={lbl}>
            Name for this quote <span className={hint}>(optional; &quot;Vendor A&quot; is fine)</span>
            <input className={input} maxLength={80} value={q.label} onChange={(e) => set("label", e.target.value)} />
          </label>
          {onIncumbent && (
            <label className="flex items-center gap-2 pb-2 text-sm text-[#1B1D3A]">
              <input type="checkbox" className="size-4 accent-[#282B59]" checked={!!incumbent} onChange={(e) => onIncumbent(e.target.checked)} />
              Current vendor
            </label>
          )}
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={lbl}>
          Price (CAD)
          <input className={input} inputMode="decimal" placeholder="2,400" value={q.price} onChange={(e) => set("price", e.target.value)} />
          <FieldError errors={r.errors} codes={["price_negative"]}>A price can&apos;t be negative.</FieldError>
          <FieldError errors={r.errors} codes={["price_zero"]}>Enter the price the vendor quoted (more than $0).</FieldError>
          <FieldError errors={r.errors} codes={["price_invalid"]}>Use numbers only, for example 2400 or 2,400.50.</FieldError>
        </label>
        <Choice legend="The price is" name={`${id}-period`} value={q.period} options={[{ v: "month", t: "Per month" }, { v: "year", t: "Per year" }]} onChange={(v) => set("period", v)} />
        <Choice
          legend="Tax"
          name={`${id}-tax`}
          value={q.taxBasis}
          options={[{ v: "before_tax", t: "Before HST" }, { v: "includes_tax", t: "Includes HST" }, { v: "unknown", t: "Not stated" }]}
          onChange={(v) => set("taxBasis", v)}
        />
        <label className={lbl}>
          One-time charges (CAD) <span className={hint}>(start-up, a first deep clean)</span>
          <input className={input} inputMode="decimal" placeholder="0" value={q.oneTime} onChange={(e) => set("oneTime", e.target.value)} />
          <FieldError errors={r.errors} codes={["one_time_negative"]}>A charge can&apos;t be negative.</FieldError>
          <FieldError errors={r.errors} codes={["one_time_invalid"]}>Use numbers only.</FieldError>
        </label>
        <label className={lbl}>
          Term (months)
          <input className={input} inputMode="numeric" placeholder="12" value={q.termMonths} onChange={(e) => set("termMonths", e.target.value)} />
          <FieldError errors={r.errors} codes={["term_invalid"]}>Whole months, from 1 to 120.</FieldError>
        </label>
        <label className={lbl}>
          Visits per week
          <input className={input} inputMode="decimal" placeholder="5" value={q.visitsPerWeek} onChange={(e) => set("visitsPerWeek", e.target.value)} />
          <FieldError errors={r.errors} codes={["visits_invalid"]}>A number from 1 to 21.</FieldError>
        </label>
      </div>
      <fieldset className="rounded-xl bg-[#F5F5FA] p-3">
        <legend className="px-1 text-sm font-bold text-[#1B1D3A]">What the quote says about each item</legend>
        <p className="px-1 text-xs text-[#4B4F6B]">Anything you leave alone stays &quot;Unclear&quot;.</p>
        <div className="mt-2 grid gap-3 md:grid-cols-2">
          {BOARD_SCOPE.map((s) => (
            <Choice key={s.key} small legend={s.label} name={`${id}-${s.key}`} value={r.coverage[s.key]} options={COVERAGE_OPTIONS} onChange={(c) => setCov(s.key, c)} />
          ))}
        </div>
      </fieldset>
    </div>
  );
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

function Note({ children }: { children: React.ReactNode }) {
  return <p className="text-xs leading-relaxed text-[#4B4F6B]">{children}</p>;
}

function CopyStatus({ state, ok, fail }: { state: "" | "yes" | "no"; ok: string; fail: string }) {
  if (state === "yes") return <p role="status" className="text-sm text-[#1B1D3A]">{ok}</p>;
  if (state === "no") return <p role="alert" className="text-sm text-red-700">{fail}</p>;
  return null;
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl bg-[#F5F5FA] p-3">
      <div className="text-xs font-semibold uppercase tracking-wide text-[#4B4F6B]">{label}</div>
      <div className="mt-1 text-xl font-bold text-[#282B59]">{value}</div>
      {sub && <div className="text-xs text-[#4B4F6B]">{sub}</div>}
    </div>
  );
}

function printReport(onReport: (d: ReportData) => void, data: ReportData) {
  onReport(data);
  // Let React put the report in the page before the print dialog opens.
  setTimeout(() => window.print(), 60);
}

// ── One quote ────────────────────────────────────────────────────────

function CheckPath({
  onDone,
  onReport,
  onRequestAnother,
  calendarHref,
}: {
  onDone: () => void;
  onReport: (d: ReportData | null) => void;
  onRequestAnother: (seed: Seed) => void;
  calendarHref: string;
}) {
  const [q, setQ] = useState<QuoteInput>(() => blankQuote("one"));
  const [shown, setShown] = useState(false);
  const [scope, setScope] = useState("");
  const [scopeEdited, setScopeEdited] = useState(false);
  const [copied, setCopied] = useState<"" | "yes" | "no">("");

  const r = useMemo(() => readQuote(q), [q]);
  const questions = useMemo(() => boardQuestions(r), [r]);
  const scopeText = scopeEdited ? scope : draftScope(r);
  const ready = r.price != null && r.errors.length === 0;
  const report = useMemo<ReportData>(() => ({ mode: "check", reading: r, questions, scope: scopeText }), [r, questions, scopeText]);

  // Keep the printable report in step with the screen (Ctrl+P prints it too).
  useEffect(() => {
    onReport(shown && ready ? report : null);
  }, [onReport, report, shown, ready]);

  return (
    <div className="space-y-4">
      <div className={card}>
        <QuoteFields q={q} onChange={setQ} />
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            className={primary}
            disabled={!ready}
            onClick={() => {
              setShown(true);
              onDone();
            }}
          >
            Show what&apos;s missing
          </button>
          {!ready && <Note>Enter the price to see the result.</Note>}
        </div>
      </div>

      {shown && ready && (
        <section aria-label="Result" className={`${card} space-y-4`}>
          <div className="grid gap-3 sm:grid-cols-3">
            <Stat label="Recurring, per year" value={r.annual != null ? money(r.annual) : "?"} sub={r.annual != null ? BASIS[r.taxBasis] : "Choose per month or per year"} />
            <Stat
              label="One-time, kept apart"
              value={r.oneTime ? money(r.oneTime) : "None stated"}
              sub={r.termValue != null && r.termMonths !== 12 ? `Recurring: ${money(r.termValue)} over the ${r.termMonths}-month term${r.partialTerm ? " (under a year)" : ""}` : undefined}
            />
            <Stat
              label="Not clearly included"
              value={`${r.gaps.length} of ${BOARD_SCOPE.length}`}
              sub={r.gaps.length ? r.gaps.map(scopeLabel).join(", ") : "Every item is included"}
            />
          </div>

          <div>
            <h3 className="text-base! font-bold! text-[#282B59]">Questions to ask before the board decides</h3>
            <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-[#1B1D3A]">
              {questions.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ol>
          </div>

          <label className={lbl}>
            Draft scope for other quotes <span className={hint}>(no price, no vendor name; edit freely)</span>
            <textarea
              className={`${input} min-h-48`}
              value={scopeText}
              onChange={(e) => {
                setScope(e.target.value);
                setScopeEdited(true);
              }}
            />
          </label>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              className={primary}
              onClick={() => {
                track("report_used", { path: "check", how: "print" });
                printReport(onReport, report);
              }}
            >
              Print for the board
            </button>
            <button
              type="button"
              className={secondary}
              onClick={async () => {
                const ok = await copyText(checkSummary(r, questions, scopeText));
                setCopied(ok ? "yes" : "no");
                if (ok) track("report_used", { path: "check", how: "copy" });
              }}
            >
              Send to my manager
            </button>
            <button type="button" className={secondary} onClick={() => onRequestAnother({ scope: scopeText, coverage: q.coverage })}>
              Request another quote
            </button>
          </div>
          <CopyStatus
            state={copied}
            ok="Copied. Paste it into an email to your property manager. Nothing was sent from PMRFP."
            fail="Your browser blocked copying. Use Print instead, or select the scope text above and copy it."
          />
          <Note>
            Contract ending soon? Keep the date in the free{" "}
            <a className="font-semibold text-[#282B59] underline" href={calendarHref}>
              contract renewal calendar
            </a>{" "}
            (free account). It reminds you before the notice deadline and never posts anything by itself.
          </Note>
        </section>
      )}
    </div>
  );
}

// ── Two to six quotes ────────────────────────────────────────────────

function ComparePath({ onDone, onReport }: { onDone: (n: number) => void; onReport: (d: ReportData | null) => void }) {
  const [quotes, setQuotes] = useState<QuoteInput[]>(() => [blankQuote("q1"), blankQuote("q2")]);
  const nextId = useRef(3);
  const [incumbent, setIncumbent] = useState<string[]>([]);
  const [shown, setShown] = useState(false);
  const [clarify, setClarify] = useState("");
  const [clarifyEdited, setClarifyEdited] = useState(false);
  const [recommendation, setRecommendation] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [copied, setCopied] = useState<"" | "yes" | "no">("");
  const id = useId();

  const c = useMemo(() => compareQuotes(quotes), [quotes]);
  const names = useMemo(() => Object.fromEntries(quotes.map((q, i) => [q.id, q.label.trim() || `Quote ${LETTERS[i]}`])), [quotes]);
  const statement = useMemo(() => comparisonStatement(c, names), [c, names]);
  const clarifyBody = clarifyEdited ? clarify : clarifyText(c);
  const priced = c.usableIds.length;
  const recIsIncumbent = recommendation != null && incumbent.includes(recommendation);
  const report = useMemo<ReportData>(
    () => ({ mode: "compare", comparison: c, names, incumbentIds: incumbent, statement, clarify: clarifyBody, recommendation, reason }),
    [c, names, incumbent, statement, clarifyBody, recommendation, reason],
  );

  useEffect(() => {
    onReport(shown ? report : null);
  }, [onReport, report, shown]);

  const update = (qid: string, q: QuoteInput) => setQuotes((qs) => qs.map((x) => (x.id === qid ? q : x)));
  const remove = (qid: string) => {
    setQuotes((qs) => qs.filter((x) => x.id !== qid));
    setIncumbent((ids) => ids.filter((x) => x !== qid));
    if (recommendation === qid) setRecommendation(null);
  };

  return (
    <div className="space-y-4">
      {quotes.map((q) => (
        <div key={q.id} className={card}>
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-base! font-bold! text-[#282B59]">{names[q.id]}</h3>
            {quotes.length > 2 && (
              <button type="button" className="text-sm font-semibold text-[#4B4F6B] underline" onClick={() => remove(q.id)}>
                Remove
              </button>
            )}
          </div>
          <QuoteFields
            compact
            q={q}
            onChange={(n) => update(q.id, n)}
            incumbent={incumbent.includes(q.id)}
            onIncumbent={(v) => setIncumbent((ids) => (v ? [...ids, q.id] : ids.filter((x) => x !== q.id)))}
          />
          {c.duplicateIds.includes(q.id) && <p className="mt-2 text-sm font-semibold text-amber-800">This name repeats an earlier quote. Is it the same vendor twice?</p>}
        </div>
      ))}
      <div className="flex flex-wrap items-center gap-3">
        {quotes.length < MAX_QUOTES && (
          <button
            type="button"
            className={secondary}
            onClick={() => {
              const qid = `q${nextId.current++}`;
              setQuotes((qs) => [...qs, blankQuote(qid)]);
            }}
          >
            Add a quote ({quotes.length} of {MAX_QUOTES})
          </button>
        )}
        <button
          type="button"
          className={primary}
          disabled={priced < 2}
          onClick={() => {
            if (!shown) onDone(quotes.length);
            setShown(true);
          }}
        >
          Compare
        </button>
        {priced < 2 && <Note>Enter a valid price for at least two quotes.</Note>}
      </div>

      {shown && (
        <section aria-label="Comparison" className={`${card} space-y-4`}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] border-collapse text-sm">
              <thead>
                <tr className="text-left text-[#4B4F6B]">
                  {["Quote", "Recurring, per year", "One-time", "Tax", "Term", "Scope gaps"].map((h) => (
                    <th key={h} scope="col" className="border-b border-[#D5D7E6] py-2 pr-3 font-semibold">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {c.quotes.map((r) => (
                  <tr key={r.id} className="text-[#1B1D3A]">
                    <th scope="row" className="border-b border-[#E3E4EE] py-2 pr-3 text-left font-semibold">
                      {names[r.id]}
                      {incumbent.includes(r.id) ? <span className="ml-1 text-xs font-normal text-[#4B4F6B]">(current)</span> : null}
                    </th>
                    <td className="border-b border-[#E3E4EE] py-2 pr-3">
                      {r.errors.length ? <span className="text-red-700">check the entries</span> : r.annual != null ? money(r.annual) : r.price != null ? "per month or year?" : "no price"}
                    </td>
                    <td className="border-b border-[#E3E4EE] py-2 pr-3">{r.oneTime ? money(r.oneTime) : "none"}</td>
                    <td className="border-b border-[#E3E4EE] py-2 pr-3">{BASIS[r.taxBasis]}</td>
                    <td className="border-b border-[#E3E4EE] py-2 pr-3">{r.termMonths != null ? `${r.termMonths} mo` : "?"}</td>
                    <td className="border-b border-[#E3E4EE] py-2 pr-3">{r.gaps.length}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p role="status" className={`rounded-xl p-3 text-sm font-semibold ${c.resolved ? "bg-[#E9FBF4] text-[#1B1D3A]" : "bg-amber-50 text-amber-900"}`}>
            {statement}
          </p>

          {c.coverageDiffs.length > 0 && (
            <div>
              <h3 className="text-base! font-bold! text-[#282B59]">Where the quotes differ</h3>
              <ul className="mt-1 space-y-1 text-sm text-[#1B1D3A]">
                {c.coverageDiffs.map((d) => (
                  <li key={d.key}>
                    <strong>{scopeLabel(d.key)}:</strong>{" "}
                    {Object.entries(d.values)
                      .map(([qid, v]) => `${names[qid]} ${COVERAGE_WORD[v].toLowerCase()}`)
                      .join(", ")}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <label className={lbl}>
            {quotes.length === 2 ? "Ask both vendors to clarify" : "Ask the vendors to clarify"}{" "}
            <span className={hint}>(the same note to each; no other vendor&apos;s name or price; edit freely)</span>
            <textarea
              className={`${input} min-h-40`}
              value={clarifyBody}
              onChange={(e) => {
                setClarify(e.target.value);
                setClarifyEdited(true);
              }}
            />
          </label>
          <div className="space-y-2">
            <button
              type="button"
              className={secondary}
              onClick={async () => {
                const ok = await copyText(clarifyBody);
                setCopied(ok ? "yes" : "no");
                if (ok) track("report_used", { path: "compare", how: "copy" });
              }}
            >
              Copy the note
            </button>
            <CopyStatus state={copied} ok="Copied. Send it from your own email. Nothing was sent from PMRFP." fail="Your browser blocked copying. Select the note and copy it." />
          </div>

          <fieldset>
            <legend className="text-base font-bold text-[#282B59]">The board&apos;s recommendation</legend>
            <Note>The board decides. PMRFP doesn&apos;t pick a winner.</Note>
            <div className="mt-2 flex flex-wrap gap-2">
              {[...quotes.map((q) => ({ v: q.id, t: names[q.id] })), { v: "", t: "Not decided yet" }].map((o) => (
                <label key={o.v || "none"} className={pill((recommendation ?? "") === o.v)}>
                  <input type="radio" className="sr-only" name={`${id}-rec`} checked={(recommendation ?? "") === o.v} onChange={() => setRecommendation(o.v || null)} />
                  {o.t}
                </label>
              ))}
            </div>
          </fieldset>
          <label className={lbl}>
            {recIsIncumbent ? "Reason for keeping the current vendor" : "Reason for the board's choice"} <span className={hint}>(prints on the report)</span>
            <textarea className={`${input} min-h-20`} maxLength={600} value={reason} onChange={(e) => setReason(e.target.value)} />
          </label>
          <button
            type="button"
            className={primary}
            onClick={() => {
              track("report_used", { path: "compare", how: "print", quotes: quotes.length });
              printReport(onReport, report);
            }}
          >
            Print for the board
          </button>
        </section>
      )}
    </div>
  );
}

// ── No quote yet ─────────────────────────────────────────────────────

type Need = "included" | "extra" | "excluded";

function initialNeeds(seed: Seed | null): Record<ScopeKey, Need> {
  const out = {} as Record<ScopeKey, Need>;
  for (const s of BOARD_SCOPE) {
    const c = seed?.coverage[s.key];
    out[s.key] = c === "excluded" ? "excluded" : c === "extra" || (!seed && s.key === "extraCalls") ? "extra" : "included";
  }
  return out;
}

function NeedPath({ seed, writerHref, onDone }: { seed: Seed | null; writerHref: string; onDone: () => void }) {
  const [city, setCity] = useState("Toronto");
  const [startWindow, setStartWindow] = useState("90");
  const [visits, setVisits] = useState("");
  const [term, setTerm] = useState("");
  const [needs, setNeeds] = useState<Record<ScopeKey, Need>>(() => initialNeeds(seed));
  const [scope, setScope] = useState(seed?.scope ?? "");
  const [edited, setEdited] = useState(Boolean(seed?.scope));
  const [failed, setFailed] = useState(false);

  const cityName = city === OUTSIDE_GTA ? "" : city;
  const reading = readQuote({ ...blankQuote("need"), termMonths: term, visitsPerWeek: visits, coverage: needs });
  const text = edited ? scope : draftScope(reading, { city: cityName });

  function open() {
    onDone();
    if (!saveHandoff(makeHandoff({ scope: text, city: cityName, window: startWindow }))) {
      setFailed(true);
      return;
    }
    window.location.href = writerHref;
  }

  return (
    <div className={`${card} space-y-4`}>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={lbl}>
          Building&apos;s municipality
          <select className={input} value={city} onChange={(e) => setCity(e.target.value)}>
            {GTA_MUNICIPALITIES.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
            <option value={OUTSIDE_GTA}>{OUTSIDE_GTA}</option>
          </select>
        </label>
        <label className={lbl}>
          The new contract should start
          <select className={input} value={startWindow} onChange={(e) => setStartWindow(e.target.value)}>
            <option value="30">Within 30 days</option>
            <option value="60">Within 60 days</option>
            <option value="90">Within 90 days</option>
            <option value="later">Later than that</option>
          </select>
        </label>
        <label className={lbl}>
          Visits per week <span className={hint}>(optional)</span>
          <input className={input} inputMode="decimal" value={visits} onChange={(e) => setVisits(e.target.value)} />
        </label>
        <label className={lbl}>
          Term in months <span className={hint}>(optional)</span>
          <input className={input} inputMode="numeric" value={term} onChange={(e) => setTerm(e.target.value)} />
        </label>
      </div>
      <fieldset className="rounded-xl bg-[#F5F5FA] p-3">
        <legend className="px-1 text-sm font-bold text-[#1B1D3A]">What vendors should price</legend>
        <div className="mt-2 grid gap-3 md:grid-cols-2">
          {BOARD_SCOPE.map((s) => (
            <Choice
              key={s.key}
              small
              legend={s.label}
              name={`need-${s.key}`}
              value={needs[s.key]}
              options={[{ v: "included", t: "In the price" }, { v: "extra", t: "Separate rate" }, { v: "excluded", t: "Optional" }]}
              onChange={(v) => {
                setNeeds((n) => ({ ...n, [s.key]: v }));
                setEdited(false);
              }}
            />
          ))}
        </div>
      </fieldset>
      <label className={lbl}>
        Your scope <span className={hint}>(edit it here or in the writer)</span>
        <textarea
          className={`${input} min-h-48`}
          value={text}
          onChange={(e) => {
            setScope(e.target.value);
            setEdited(true);
          }}
        />
      </label>
      {edited && (
        <button type="button" className="text-sm font-semibold text-[#282B59] underline" onClick={() => setEdited(false)}>
          Start again from the choices above
        </button>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={primary} disabled={text.trim().length < 15} onClick={open}>
          Open it in the RFP writer
        </button>
        <Note>Writing it is free and needs no account. Nothing goes to any vendor until you post it, and posting needs a free account.</Note>
      </div>
      {failed && (
        <p role="alert" className="text-sm text-red-700">
          Your browser blocked passing the scope along. Copy the scope above, then open the{" "}
          <a className="font-semibold underline" href={writerHref}>
            RFP writer
          </a>{" "}
          and paste it in.
        </p>
      )}
    </div>
  );
}

// ── The block ────────────────────────────────────────────────────────

/**
 * The condo board pilot's three paths, shown above the existing
 * /for/condo-boards page while the pilot switch is on. No account needed;
 * nothing typed here leaves the browser tab.
 */
export function BoardTools({ writerHref, calendarHref }: { writerHref: string; calendarHref: string }) {
  const [path, setPath] = useState<Path | null>(null);
  const [report, setReport] = useState<ReportData | null>(null);
  const [seed, setSeed] = useState<Seed | null>(null);
  const started = useRef(false);
  const completed = useRef(new Set<Path>());
  const toolsRef = useRef<HTMLDivElement>(null);

  function go(p: Path) {
    if (!started.current) {
      started.current = true;
      track("board_start", { path: p });
    }
    setPath(p);
    setReport(null);
    requestAnimationFrame(() => toolsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }
  function done(p: Path, quotes?: number) {
    if (completed.current.has(p)) return;
    completed.current.add(p);
    track("check_complete", quotes ? { path: p, quotes } : { path: p });
  }

  const choose = (p: Path, label: string) => (
    <button
      type="button"
      aria-pressed={path === p}
      className={`rounded-full px-4 py-2 text-sm font-bold focus:outline-none focus-visible:ring-2 focus-visible:ring-[#91F2CF] ${path === p ? "bg-[#282B59] text-white" : "text-[#282B59] hover:bg-[#F5F5FA]"}`}
      onClick={() => {
        if (p !== "need") setSeed(null);
        go(p);
      }}
    >
      {label}
    </button>
  );

  return (
    <div>
      {/* Inline style: the site shell resets h1-h3 to `font: inherit` outside any CSS layer, which beats Tailwind's size utilities. */}
      <h2
        className="max-w-3xl text-[#282B59]"
        style={{ fontFamily: "var(--font-poppins), system-ui, sans-serif", fontSize: "clamp(30px, 4.6vw, 50px)", fontWeight: 700, lineHeight: 1.08, letterSpacing: "-0.02em" }}
      >
        What&apos;s missing from your condo cleaning quote?
      </h2>
      <p className="mt-3 max-w-2xl text-lg text-[#4B4F6B]">Check the scope, compare annual costs and bring one clear page to your next board meeting.</p>
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <button type="button" className={`${primary} px-6 py-3 text-base`} onClick={() => go("check")}>
          Check my quote
        </button>
        <button type="button" className={`${secondary} px-6 py-2.5 text-base`} onClick={() => go("compare")}>
          Compare quotes
        </button>
        <button
          type="button"
          className="text-base font-semibold text-[#282B59] underline underline-offset-4"
          onClick={() => {
            setSeed(null);
            go("need");
          }}
        >
          I need quotes
        </button>
      </div>
      <p className="mt-3 max-w-2xl text-xs text-[#4B4F6B]">
        Free, no account. What you type stays in this browser tab and is gone when you close or reload it. Use &quot;Vendor A&quot; instead of names if you prefer.
        Saving, sharing or inviting vendors will need a free account.
      </p>

      <div ref={toolsRef} className="scroll-mt-24">
        {path && (
          <div className="mt-6">
            <div className="mb-4 inline-flex flex-wrap gap-1 rounded-full border border-[#D5D7E6] bg-white p-1" role="group" aria-label="Choose a path">
              {choose("check", "One quote")}
              {choose("compare", "Two to six quotes")}
              {choose("need", "No quote yet")}
            </div>
            {path === "check" && (
              <CheckPath
                calendarHref={calendarHref}
                onDone={() => done("check", 1)}
                onReport={setReport}
                onRequestAnother={(s) => {
                  setSeed(s);
                  go("need");
                }}
              />
            )}
            {path === "compare" && <ComparePath onDone={(n) => done("compare", n)} onReport={setReport} />}
            {path === "need" && <NeedPath key={seed ? "seeded" : "blank"} seed={seed} writerHref={writerHref} onDone={() => done("need")} />}
          </div>
        )}
      </div>
      <PrintableReport data={report} />
    </div>
  );
}
