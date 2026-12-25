"use client";

import { useCallback, useId, useMemo, useRef, useState } from "react";
import {
  EXAMPLE_QUOTES,
  ITEM_STATES,
  JOBS,
  JOB_KEYS,
  MAX_QUOTES,
  blankHomeQuote,
  compareHomeQuotes,
  contractorMessage,
  itemLabel,
  jobBrief,
  type HomeQuoteError,
  type HomeQuoteInput,
  type ItemState,
  type Job,
  type JobKey,
  type Need,
  type TaxBasis,
} from "@/lib/home-quotes/quote-math";
import { STATE_WORD, homeStatement } from "@/lib/home-quotes/report-text";
import { BASIS, money } from "@/lib/condo-board/report-text";
import { stepPath, type QuoteStep } from "@/lib/home-quotes/steps";
import { trackPageView } from "@/lib/tracking/client";

type Mode = "quotes" | "brief";
type OnStep = (step: QuoteStep) => void;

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
// `!`: the site shell resets h1-h3 to `font: inherit; margin: 0` outside any CSS layer.
const h3 = "text-base! font-bold! text-[#282B59]";

const LETTERS = "ABCDEF";
const STATE_OPTIONS = ITEM_STATES.map((s) => ({ v: s, t: STATE_WORD[s] }));
const TAX_OPTIONS: { v: TaxBasis; t: string }[] = [
  { v: "before_tax", t: "Before HST" },
  { v: "includes_tax", t: "Includes HST" },
  { v: "unknown", t: "Not stated" },
];
const AMOUNT_LABEL: Partial<Record<ItemState, string>> = {
  allowance: "Allowance amount",
  owner: "What you expect to pay for it, if you know",
  excluded: "What it would cost to add, if you know",
};

/** A group of one-tap choices (radio buttons drawn as pills). */
function Choice<T extends string>({ legend, name, value, options, onChange, small }: { legend: string; name: string; value: T | ""; options: { v: T; t: string }[]; onChange: (v: T) => void; small?: boolean }) {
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

function FieldError({ errors, code, children }: { errors: HomeQuoteError[]; code: HomeQuoteError; children: React.ReactNode }) {
  if (!errors.includes(code)) return null;
  return <span className="mt-1 block text-xs font-semibold text-red-700">{children}</span>;
}

function Note({ children }: { children: React.ReactNode }) {
  return <p className="text-xs leading-relaxed text-[#4B4F6B]">{children}</p>;
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** A read-only note with its own Copy button and a spoken result. */
function CopyBlock({ label, text, rows = 8, onCopied }: { label: string; text: string; rows?: number; onCopied?: () => void }) {
  const [state, setState] = useState<"" | "yes" | "no">("");
  return (
    <div>
      <label className={lbl}>
        {label}
        <textarea className={`${input} font-mono text-[13px]`} rows={rows} readOnly value={text} />
      </label>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <button
          type="button"
          className={secondary}
          onClick={async () => {
            const ok = await copyText(text);
            setState(ok ? "yes" : "no");
            if (ok) onCopied?.();
          }}
        >
          Copy
        </button>
        {state === "yes" && <p role="status" className="text-sm text-[#1B1D3A]">Copied. Send it from your own email or phone. Nothing was sent from PMRFP.</p>}
        {state === "no" && <p role="alert" className="text-sm text-red-700">Your browser blocked copying. Select the text and copy it.</p>}
      </div>
    </div>
  );
}

/** The fields of one quote. Everything stays in this browser tab. */
function QuoteFields({ job, q, errors, badAmountKeys, onChange }: { job: Job; q: HomeQuoteInput; errors: HomeQuoteError[]; badAmountKeys: string[]; onChange: (q: HomeQuoteInput) => void }) {
  const id = useId();
  const set = <K extends keyof HomeQuoteInput>(k: K, v: HomeQuoteInput[K]) => onChange({ ...q, [k]: v });
  const setItem = (key: string, patch: { state?: ItemState; amount?: string }) =>
    onChange({ ...q, items: { ...q.items, [key]: { state: q.items[key]?.state ?? "unclear", amount: q.items[key]?.amount ?? "", ...patch } } });
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={lbl}>
          Name for this quote <span className={hint}>(optional)</span>
          <input className={input} maxLength={80} value={q.label} onChange={(e) => set("label", e.target.value)} />
        </label>
        <label className={lbl}>
          Total price (CAD)
          <input className={input} inputMode="decimal" placeholder="12,400" value={q.price} onChange={(e) => set("price", e.target.value)} />
          <FieldError errors={errors} code="price_negative">A price can&apos;t be negative.</FieldError>
          <FieldError errors={errors} code="price_zero">Enter the price on the quote (more than $0).</FieldError>
          <FieldError errors={errors} code="price_invalid">Use numbers only, for example 12400 or 12,400.50.</FieldError>
        </label>
        <Choice legend="Tax" name={`${id}-tax`} value={q.taxBasis} options={TAX_OPTIONS} onChange={(v) => set("taxBasis", v)} />
        <label className={lbl}>
          Working days to finish <span className={hint}>(if stated)</span>
          <input className={input} inputMode="numeric" value={q.days} onChange={(e) => set("days", e.target.value)} />
          <FieldError errors={errors} code="days_invalid">Whole days, from 1 to 365.</FieldError>
        </label>
        <label className={lbl}>
          Labour warranty, in months <span className={hint}>(if stated)</span>
          <input className={input} inputMode="numeric" value={q.warrantyMonths} onChange={(e) => set("warrantyMonths", e.target.value)} />
          <FieldError errors={errors} code="warranty_invalid">Whole months, from 1 to 240.</FieldError>
        </label>
        <label className={lbl}>
          Deposit (CAD) <span className={hint}>(if stated)</span>
          <input className={input} inputMode="decimal" value={q.deposit} onChange={(e) => set("deposit", e.target.value)} />
          <FieldError errors={errors} code="deposit_invalid">Use numbers only.</FieldError>
        </label>
      </div>
      <fieldset className="rounded-xl bg-[#F5F5FA] p-3">
        <legend className="px-1 text-sm font-bold text-[#1B1D3A]">What the quote says about each item</legend>
        <p className="px-1 text-xs text-[#4B4F6B]">Anything you leave alone stays &quot;Unclear&quot;. An allowance is a set amount already inside the price.</p>
        <div className="mt-2 grid gap-4 md:grid-cols-2">
          {job.items.map((it) => {
            const state = q.items[it.key]?.state ?? "unclear";
            const amountLabel = AMOUNT_LABEL[state];
            return (
              <div key={it.key}>
                <Choice small legend={it.label} name={`${id}-${it.key}`} value={state} options={STATE_OPTIONS} onChange={(s) => setItem(it.key, { state: s })} />
                {amountLabel && (
                  <label className="mt-1.5 block text-xs font-semibold text-[#1B1D3A]">
                    {amountLabel} (CAD)
                    <input className={`${input} max-w-48`} inputMode="decimal" value={q.items[it.key]?.amount ?? ""} onChange={(e) => setItem(it.key, { amount: e.target.value })} />
                    {badAmountKeys.includes(it.key) && <span className="mt-1 block text-xs font-semibold text-red-700">Use numbers only.</span>}
                  </label>
                )}
              </div>
            );
          })}
        </div>
      </fieldset>
    </div>
  );
}

// ── One to six quotes ────────────────────────────────────────────────

function QuotesPath({ job, quotes, setQuotes, example, onStep }: { job: Job; quotes: HomeQuoteInput[]; setQuotes: (fn: (qs: HomeQuoteInput[]) => HomeQuoteInput[]) => void; example: boolean; onStep: OnStep }) {
  const nextId = useRef(10);
  const [shown, setShown] = useState(example);
  const c = useMemo(() => compareHomeQuotes(job, quotes), [job, quotes]);
  const names = useMemo(() => Object.fromEntries(quotes.map((q, i) => [q.id, q.label.trim() || `Quote ${LETTERS[i]}`])), [quotes]);
  const single = quotes.length === 1;
  const priced = c.usableIds.length;
  const ready = single ? priced === 1 : priced >= 2;
  const usable = c.quotes.filter((r) => c.usableIds.includes(r.id));

  return (
    <div className="space-y-4">
      {quotes.map((q, i) => (
        <div key={q.id} className={card}>
          <div className="mb-3 flex items-center justify-between">
            <h3 className={h3}>{names[q.id]}</h3>
            {quotes.length > 1 && (
              <button type="button" className="text-sm font-semibold text-[#4B4F6B] underline" onClick={() => setQuotes((qs) => qs.filter((x) => x.id !== q.id))}>
                Remove
              </button>
            )}
          </div>
          <QuoteFields job={job} q={q} errors={c.quotes[i].errors} badAmountKeys={c.quotes[i].badAmountKeys} onChange={(n) => setQuotes((qs) => qs.map((x) => (x.id === q.id ? n : x)))} />
          {c.duplicateIds.includes(q.id) && (
            <p className="mt-2 text-sm font-semibold text-amber-800">This name repeats an earlier quote. If it is a newer version from the same contractor, keep only the latest one.</p>
          )}
        </div>
      ))}

      <div className="flex flex-wrap items-center gap-3">
        {quotes.length < MAX_QUOTES && (
          <button type="button" className={secondary} onClick={() => setQuotes((qs) => [...qs, blankHomeQuote(`q${nextId.current++}`)])}>
            Add a quote ({quotes.length} of {MAX_QUOTES})
          </button>
        )}
        <button
          type="button"
          className={primary}
          disabled={!ready}
          onClick={() => {
            setShown(true);
            // The example's result is shown on load and is not somebody's own quotes.
            if (!example) onStep(single ? "result-check" : "result-compare");
          }}
        >
          {single ? "Show what's missing" : "Compare"}
        </button>
        {!ready && <Note>{single ? "Enter the price to see the result." : "Enter a valid price for at least two quotes."}</Note>}
      </div>

      {shown && ready && (
        <section aria-label="Result" className={`${card} space-y-5`}>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {usable.map((r) => {
              const scen = c.scenario?.totals.find((t) => t.id === r.id);
              return (
                <li key={r.id} className="rounded-xl bg-[#F5F5FA] p-3">
                  <div className="text-xs font-semibold uppercase tracking-wide text-[#4B4F6B]">{names[r.id]}</div>
                  <div className="mt-1 text-xl font-bold text-[#282B59]">{money(r.price as number)}</div>
                  <div className="text-xs text-[#4B4F6B]">as quoted, {BASIS[r.taxBasis]}</div>
                  {scen && (
                    <div className="mt-2 text-sm text-[#1B1D3A]">
                      <strong>{money(scen.total)}</strong> with your figures{scen.added > 0 ? ` (${money(scen.added)} added)` : " (nothing to add)"}
                    </div>
                  )}
                  <div className="mt-2 text-xs text-[#4B4F6B]">
                    {r.gaps.length ? `Not plainly in the price: ${r.gaps.map((k) => itemLabel(job, k)).join(", ")}` : "Every item is in the price"}
                  </div>
                </li>
              );
            })}
          </ul>

          {!single && (
            <p role="status" className={`rounded-xl p-3 text-sm font-semibold ${c.likeForLike ? "bg-[#E9FBF4] text-[#1B1D3A]" : "bg-amber-50 text-amber-900"}`}>
              {homeStatement(c, names)}
            </p>
          )}

          {c.itemDiffs.length > 0 && (
            <div>
              <h3 className={h3}>Where the quotes differ</h3>
              <ul className="mt-2 space-y-2">
                {c.itemDiffs.map((d) => (
                  <li key={d.key} className="rounded-xl border border-[#E3E4EE] p-3 text-sm text-[#1B1D3A]">
                    <strong>{itemLabel(job, d.key)}</strong>
                    <ul className="mt-1 space-y-0.5">
                      {usable.map((r) => {
                        const it = r.items[d.key];
                        return (
                          <li key={r.id}>
                            {names[r.id]}: {STATE_WORD[it.state]}
                            {it.amount != null ? ` (${money(it.amount)})` : ""}
                          </li>
                        );
                      })}
                    </ul>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="space-y-4">
            <h3 className={h3}>{single ? "Questions to send before you decide" : "One note for each contractor"}</h3>
            {!single && <Note>Each note is built only from that contractor&apos;s own quote. It never mentions another contractor, their price or the gap.</Note>}
            {usable.map((r) => (
              <CopyBlock key={r.id} label={single ? "Your note" : `To ${names[r.id]}`} text={contractorMessage(job, r)} rows={9} onCopied={example ? undefined : () => onStep("copied-note")} />
            ))}
          </div>

          <Note>When a contractor answers, change the item above and the numbers update. PMRFP doesn&apos;t pick a winner and has not checked these figures: they are what you typed.</Note>
        </section>
      )}
    </div>
  );
}

// ── No quote yet ─────────────────────────────────────────────────────

const NEED_OPTIONS: { v: Need; t: string }[] = [
  { v: "include", t: "In the price" },
  { v: "optional", t: "Price as an option" },
  { v: "owner", t: "I'll supply it" },
];
const TIMING = ["as soon as possible", "within 1 to 3 months", "within 3 to 6 months", "flexible"];

function BriefPath({ job, directoryHref, onStep }: { job: Job; directoryHref: string; onStep: OnStep }) {
  const [needs, setNeeds] = useState<Partial<Record<string, Need>>>({});
  const [area, setArea] = useState("");
  const [timing, setTiming] = useState(TIMING[1]);
  const [notes, setNotes] = useState("");
  const text = jobBrief(job, needs, { area, timing, notes });
  return (
    <div className={`${card} space-y-4`}>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={lbl}>
          City or town <span className={hint}>(no street address)</span>
          <input className={input} maxLength={60} placeholder="Vaughan" value={area} onChange={(e) => setArea(e.target.value)} />
        </label>
        <label className={lbl}>
          Timing
          <select className={input} value={timing} onChange={(e) => setTiming(e.target.value)}>
            {TIMING.map((t) => (
              <option key={t} value={t}>
                {t[0].toUpperCase() + t.slice(1)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <fieldset className="rounded-xl bg-[#F5F5FA] p-3">
        <legend className="px-1 text-sm font-bold text-[#1B1D3A]">What contractors should price</legend>
        <div className="mt-2 grid gap-3 md:grid-cols-2">
          {job.items.map((it) => (
            <Choice key={it.key} small legend={it.label} name={`brief-${it.key}`} value={needs[it.key] ?? "include"} options={NEED_OPTIONS} onChange={(v) => setNeeds((n) => ({ ...n, [it.key]: v }))} />
          ))}
        </div>
      </fieldset>
      <label className={lbl}>
        Anything else they should know <span className={hint}>(rooms, sizes, what stays; optional)</span>
        <textarea className={`${input} min-h-20`} maxLength={600} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </label>
      <CopyBlock label="Your request, ready to send to any contractor" text={text} rows={14} onCopied={() => onStep("copied-brief")} />
      <Note>
        Send the same request to every contractor so the quotes come back comparable. Need someone to send it to? Browse the{" "}
        <a className="font-semibold text-[#282B59] underline" href={directoryHref}>
          PMRFP trade directory
        </a>
        . Nothing is posted or sent from this page.
      </Note>
    </div>
  );
}

// ── The page block ───────────────────────────────────────────────────

/**
 * The homeowner quote check: one to six quotes for a bathroom or interior
 * painting job, or a request to send out when there is no quote yet. No
 * account; nothing typed here leaves the browser tab.
 */
export function HomeQuoteTools({ directoryHref }: { directoryHref: string }) {
  const [jobKey, setJobKey] = useState<JobKey>("bathroom");
  const [mode, setMode] = useState<Mode | null>(null);
  const [quotes, setQuotes] = useState<HomeQuoteInput[]>([]);
  const [example, setExample] = useState(false);
  // Remount the quotes path whenever a fresh set is loaded, so its "shown" state starts right.
  const [run, setRun] = useState(0);
  const toolsRef = useRef<HTMLDivElement>(null);
  const job = JOBS[jobKey];
  // Usage counting (lib/home-quotes/steps): each step once per page load, and only the step's name.
  const sent = useRef(new Set<QuoteStep>());
  const onStep = useCallback<OnStep>((step) => {
    if (sent.current.has(step)) return;
    sent.current.add(step);
    trackPageView(stepPath(step));
  }, []);

  function start(m: Mode, seed?: { quotes: HomeQuoteInput[]; example?: boolean; job?: JobKey }) {
    if (seed) {
      setQuotes(seed.quotes);
      setExample(!!seed.example);
      if (seed.job) setJobKey(seed.job);
      setRun((n) => n + 1);
    }
    setMode(m);
    requestAnimationFrame(() => toolsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }

  function changeJob(k: JobKey) {
    if (k === jobKey) return;
    setJobKey(k);
    // The items belong to the job, so quotes typed for the other job start over.
    setQuotes((qs) => qs.map((q) => blankHomeQuote(q.id)));
    setExample(false);
    setRun((n) => n + 1);
  }

  return (
    <div>
      {/* Inline style: the site shell resets h1-h3 to `font: inherit` outside any CSS layer, which beats Tailwind's size utilities. */}
      <h1
        className="max-w-3xl text-[#282B59]"
        style={{ fontFamily: "var(--font-poppins), system-ui, sans-serif", fontSize: "clamp(30px, 4.6vw, 50px)", fontWeight: 700, lineHeight: 1.08, letterSpacing: "-0.02em" }}
      >
        Do these quotes cover the same work?
      </h1>
      <p className="mt-3 max-w-2xl text-lg text-[#4B4F6B]">See what&apos;s included, spot the missing costs and get the exact questions to send each contractor.</p>
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <button type="button" className={`${primary} px-6 py-3 text-base`} onClick={() => (onStep("start-compare"), start("quotes", { quotes: [blankHomeQuote("q1"), blankHomeQuote("q2")] }))}>
          Compare my quotes
        </button>
        <button type="button" className={`${secondary} px-6 py-2.5 text-base`} onClick={() => (onStep("start-check"), start("quotes", { quotes: [blankHomeQuote("q1")] }))}>
          Check one quote
        </button>
        <button type="button" className="text-base font-semibold text-[#282B59] underline underline-offset-4" onClick={() => (onStep("start-brief"), start("brief"))}>
          Help me describe my project
        </button>
      </div>
      <p className="mt-3 max-w-2xl text-xs text-[#4B4F6B]">
        Free, no account, no address. What you type stays in this browser tab and is gone when you close or reload it; we only count which buttons get used. Bathroom and interior painting jobs for now.{" "}
        <button type="button" className="font-semibold text-[#282B59] underline" onClick={() => (onStep("example"), start("quotes", { quotes: EXAMPLE_QUOTES.map((q) => ({ ...q })), example: true, job: "bathroom" }))}>
          See an example with made-up numbers
        </button>
        .
      </p>

      <div ref={toolsRef} className="scroll-mt-24">
        {mode && (
          <div className="mt-6 space-y-4">
            <Choice legend="The job" name="home-job" value={jobKey} options={JOB_KEYS.map((k) => ({ v: k, t: JOBS[k].title }))} onChange={changeJob} />
            {mode === "quotes" && example && (
              <p className="rounded-xl bg-amber-50 p-3 text-sm font-semibold text-amber-900">
                Example only: two made-up bathroom quotes, $12,400 and $16,800. Change anything to see the result move. Try setting Quote A&apos;s shower glass to $1,400, its tile to $2,000 and its demolition to
                Included.
              </p>
            )}
            {mode === "quotes" && <QuotesPath key={run} job={job} quotes={quotes} setQuotes={setQuotes} example={example} onStep={onStep} />}
            {mode === "brief" && <BriefPath key={jobKey} job={job} directoryHref={directoryHref} onStep={onStep} />}
          </div>
        )}
      </div>
    </div>
  );
}
