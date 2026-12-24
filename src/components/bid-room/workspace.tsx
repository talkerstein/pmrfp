"use client";

import { useCallback, useEffect, useEffectEvent, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import { Check, Plus, RefreshCw, TriangleAlert, X } from "lucide-react";
import Link from "@/i18n/link";
import type { Locale } from "@/i18n/config";
import type { Messages } from "@/i18n/dictionaries";
import { fmt, formatNumber } from "@/i18n/format";
import { LIMITS, STAGES, oneLine, pricePosition, progressOf, readPrice, sameRoom, type Decision, type OwnItem, type PricePosition, type Room, type Stage, type StoredRoom } from "@/lib/bid-room/model";
import { TYPE_MS, newId, openSaver, sendRoom, type SaveState, type Saver } from "@/lib/bid-room/saver";
import { NotesBox } from "./notes-box";

/** One line of "what to hand in", worded by the page. */
export interface HandInItem {
  id: string;
  from: "notice" | "usual";
  label: string;
  /** What the notice says about it, and the language it is in when that isn't the page's. */
  stated?: string;
  statedLang?: string;
  /** The longer explanation behind "What this is". */
  explain?: string;
}

/** The range of similar past contracts the member's price is held against. */
export interface PriceBand {
  low: number;
  high: number;
  /** The finished sentence for each side of the range. */
  lines: Record<PricePosition, string>;
}

export type WorkspaceCopy = Pick<Messages["bidRoom"], "stage" | "decide" | "handIn" | "price" | "notes" | "save"> & {
  /** "This notice asks for", and where the lines under it come from. */
  noticeTitle: string;
  noticeNote: string | null;
  /** "Usually asked for in Ontario" */
  usualTitle: string;
};

type Part = "stage" | "decide" | "handIn" | "price" | "notes";

/**
 * On a slow phone the page is there before this script is, and they may be
 * working in it already. React would put every box back the way the server
 * sent it at the next change, so what they did first is taken over now.
 *
 * What the browser itself fills back in after "Back" or a reload would look
 * the same and may be older than what is saved. Hence autoComplete="off" on
 * every box here.
 */
function useTakeOver(take: () => void) {
  const now = useEffectEvent(take);
  useLayoutEffect(() => now(), []);
}

/** The room as the boxes on the page have it. `early`: the notes as they stood just before React took the page over. */
function onScreen(page: HTMLElement, room: Room, early: string | null): Room {
  const boxes = (attr: string) => new Map([...page.querySelectorAll(`li[${attr}]`)].map((li) => [li.getAttribute(attr) ?? "", li.querySelector("input")?.checked]));
  const items = boxes("data-item");
  const own = boxes("data-own");
  const notes = page.querySelector<HTMLTextAreaElement>(".br-notes")?.value ?? room.notes;
  return {
    ...room,
    stage: (page.querySelector<HTMLInputElement>(".br-pill input:checked")?.value as Stage | undefined) ?? room.stage,
    ticks: [...room.ticks.filter((t) => items.get(t) !== false), ...[...items.keys()].filter((id) => items.get(id) && !room.ticks.includes(id))],
    own: room.own.map((o) => ({ ...o, done: own.get(o.id) ?? o.done })),
    notes: notes === room.notes ? (early ?? notes) : notes,
  };
}

/**
 * The part of a Bid Room the member works in: where they are with it, their
 * own call, the list to hand in, their price and their notes. It saves by
 * itself (lib/bid-room/saver). The parts that only show facts come in ready
 * made from the page: `signs`, `prices`, `earlier` and `side`.
 */
export function BidWorkspace({
  owner,
  slug,
  lang,
  initial,
  items,
  asks,
  band,
  copy,
  signs,
  prices,
  earlier,
  side,
}: {
  owner: string;
  slug: string;
  lang: Locale;
  initial: StoredRoom | null;
  items: HandInItem[];
  /** What the listing itself says the bidder needs, in its own words. */
  asks: string | null;
  band: PriceBand | null;
  copy: WorkspaceCopy;
  /** What speaks for and against bidding. Null once the job is over: there is nothing left to decide. */
  signs: ReactNode;
  /** What similar work sold for, right above their own price. */
  prices: ReactNode;
  /** An earlier contract that looks like this one. */
  earlier: ReactNode;
  side: ReactNode;
}) {
  const ids = items.map((i) => i.id);
  const [saver] = useState(() => openSaver({ owner, slug, start: initial, items: ids, send: sendRoom }));
  const { room, state, theirs } = useSyncExternalStore(saver.subscribe, saver.view, saver.view);
  /** The part worked in last: "Saved" shows beside what was just changed, not somewhere else on the page. */
  const [part, setPart] = useState<Part | null>(null);
  /** What stands in the price box isn't a number, so it isn't saved: nothing may say "Saved" beside it. */
  const [badPrice, setBadPrice] = useState(false);
  const uid = useId();

  const idList = ids.join(",");
  useEffect(() => {
    saver.setItems(idList ? idList.split(",") : []);
    saver.offer(initial);
  }, [saver, initial, idList]);

  // Another page of the site: the tab stays open, so the save finishes by itself. Closing the tab is the saver's own business.
  useEffect(() => () => saver.flush(), [saver]);

  const page = useRef<HTMLDivElement>(null);
  // React puts a textarea that came with text in it back at once, before any effect runs: read it while it still says
  // what they typed. Only the page the server sent has one with this id by now.
  const [early] = useState(() => (typeof document === "undefined" ? null : (document.getElementById(`${uid}-text`) as HTMLTextAreaElement | null)?.value ?? null));
  useTakeOver(() => {
    const seen = page.current && onScreen(page.current, room, early);
    if (seen && !sameRoom(seen, room)) saver.change({ stage: seen.stage, ticks: seen.ticks, own: seen.own, notes: seen.notes });
  });

  const edit = (where: Part, patch: Parameters<typeof saver.change>[0], wait?: number) => {
    setPart(where);
    saver.change(patch, wait);
  };
  /** Also runs on the way out of the page, so it reads the list as it is by then. */
  const addOwn = useCallback((text: string) => {
    const { own } = saver.view().room;
    const line = oneLine(text).slice(0, LIMITS.ownText);
    if (!line || own.length >= LIMITS.own) return;
    setPart("handIn");
    saver.change({ own: [...own, { id: newId(), text: line, done: false }] });
  }, [saver]);
  const quiet = part === "price" && badPrice;
  const mark = (where: Part) => (part === where && !quiet ? <SaveMark state={state} copy={copy.save} /> : null);

  const { done, total } = progressOf(ids, room);
  const ticked = new Set(room.ticks);
  const tick = (id: string, on: boolean) => edit("handIn", { ticks: on ? [...room.ticks.filter((t) => t !== id), id] : room.ticks.filter((t) => t !== id) });
  const list = (from: HandInItem["from"]) => items.filter((i) => i.from === from);
  const decide = (d: Decision) => edit("decide", { decision: room.decision === d ? null : d });

  return (
    <>
      <div className="br" ref={page}>
        <div className="br-col">
          <section className="br-card" aria-labelledby={`${uid}-stage`}>
            <Head id={`${uid}-stage`} title={copy.stage.title} mark={mark("stage")} />
            <div role="radiogroup" aria-labelledby={`${uid}-stage`} className="br-pills">
              {STAGES.map((s) => (
                <label key={s} className="br-pill">
                  <input type="radio" name={`${uid}-stage`} value={s} autoComplete="off" checked={room.stage === s} onChange={() => edit("stage", { stage: s })} />
                  <span>{copy.stage.names[s]}</span>
                </label>
              ))}
            </div>
            {room.stage === "won" && (
              <p className="br-won">
                {copy.stage.wonBody}{" "}
                <Link href="/dashboard/projects/new" className="br-link">{copy.stage.wonCta}</Link>
              </p>
            )}
          </section>

          {signs && (
            <section className="br-card" aria-labelledby={`${uid}-decide`}>
              <Head id={`${uid}-decide`} title={copy.decide.title} sub={copy.decide.sub} mark={mark("decide")} />
              {signs}
              <div role="group" aria-label={copy.decide.question} className="br-call">
                <span className="br-call-q" aria-hidden>{copy.decide.question}</span>
                <button type="button" className="br-choice go" aria-pressed={room.decision === "go"} onClick={() => decide("go")}>
                  {room.decision === "go" && <Check aria-hidden />}
                  {copy.decide.go}
                </button>
                <button type="button" className="br-choice" aria-pressed={room.decision === "pass"} onClick={() => decide("pass")}>
                  {room.decision === "pass" && <Check aria-hidden />}
                  {copy.decide.pass}
                </button>
              </div>
            </section>
          )}

          <section className="br-card" aria-labelledby={`${uid}-list`}>
            <Head id={`${uid}-list`} title={copy.handIn.title} mark={mark("handIn")} />
            <p className="br-progress">
              <span className="br-bar" aria-hidden><i style={{ width: `${total ? Math.round((done / total) * 100) : 0}%` }} /></span>
              <b>{fmt(copy.handIn.progress, { done: formatNumber(done, lang), total: formatNumber(total, lang) })}</b>
            </p>
            {(list("notice").length > 0 || asks) && (
              <Group title={copy.noticeTitle} note={copy.noticeNote} text={asks}>
                {list("notice").map((i) => <Row key={i.id} item={i} on={ticked.has(i.id)} onTick={tick} more={copy.handIn.more} />)}
              </Group>
            )}
            {list("usual").length > 0 && (
              <Group title={copy.usualTitle} note={copy.handIn.usualNote}>
                {list("usual").map((i) => <Row key={i.id} item={i} on={ticked.has(i.id)} onTick={tick} more={copy.handIn.more} />)}
              </Group>
            )}
            <OwnList copy={copy.handIn} lang={lang} saver={saver} own={room.own} onAdd={addOwn} onChange={(own) => edit("handIn", { own })} />
          </section>
        </div>

        <div className="br-col">
          {prices}
          <section className="br-card" aria-labelledby={`${uid}-price`}>
            <Head id={`${uid}-price`} title={copy.price.title} mark={mark("price")} />
            <PriceField
              copy={copy.price}
              lang={lang}
              price={room.price}
              band={band}
              onPrice={(price, bad) => {
                setBadPrice(bad);
                edit("price", { price }, TYPE_MS);
              }}
              onLeave={() => saver.flush()}
            />
          </section>
          {earlier}
          <section className="br-card" aria-labelledby={`${uid}-notes`}>
            <Head id={`${uid}-notes`} title={copy.notes.title} mark={mark("notes")} />
            {/* The form is only there for its autoComplete: Chrome doesn't look for it on a textarea. */}
            <form autoComplete="off">
              <NotesBox
                id={`${uid}-text`}
                className="br-notes"
                aria-labelledby={`${uid}-notes`}
                placeholder={copy.notes.placeholder}
                maxLength={LIMITS.notes}
                rows={8}
                autoComplete="off"
                value={room.notes}
                onChange={(e) => edit("notes", { notes: e.target.value }, TYPE_MS)}
                onBlur={() => saver.flush()}
              />
            </form>
            {LIMITS.notes - room.notes.length < 500 && (
              <p className="br-note">{fmt(copy.notes.left, { n: formatNumber(LIMITS.notes - room.notes.length, lang) })}</p>
            )}
          </section>
          {side}
        </div>
      </div>

      {/* For screen readers: one quiet word when a save lands. Trouble has its own bar below. */}
      <p role="status" className="sr-only">{state === "saved" && !quiet ? copy.save.saved : ""}</p>
      <Trouble
        state={state}
        copy={copy.save}
        hasTheirs={Boolean(theirs)}
        onRetry={() => saver.retry()}
        onTheirs={() => saver.useTheirs()}
        onMine={() => saver.keepMine()}
      />
    </>
  );
}

function Head({ id, title, sub, mark }: { id: string; title: string; sub?: string; mark: ReactNode }) {
  return (
    <div className="br-head">
      <div>
        <h2 id={id}>{title}</h2>
        {sub && <p className="br-note">{sub}</p>}
      </div>
      {mark}
    </div>
  );
}

function SaveMark({ state, copy }: { state: SaveState; copy: WorkspaceCopy["save"] }) {
  if (state !== "saving" && state !== "saved") return null;
  return (
    <span className={`br-mark ${state}`} aria-hidden data-save={state}>
      {state === "saved" ? <Check /> : <RefreshCw />}
      {state === "saved" ? copy.saved : copy.saving}
    </span>
  );
}

/** Stays in sight until it is dealt with: what they wrote is not on the server. */
function Trouble({ state, copy, hasTheirs, onRetry, onTheirs, onMine }: { state: SaveState; copy: WorkspaceCopy["save"]; hasTheirs: boolean; onRetry: () => void; onTheirs: () => void; onMine: () => void }) {
  if (state !== "failed" && state !== "signedOut" && state !== "plan" && state !== "changed") return null;
  return (
    <div className="br-trouble" role="alert" data-save={state}>
      <TriangleAlert aria-hidden />
      <p>{copy[state]}</p>
      <div>
        {state === "changed" && hasTheirs ? (
          <>
            <button type="button" onClick={onTheirs}>{copy.theirs}</button>
            <button type="button" className="strong" onClick={onMine}>{copy.mine}</button>
          </>
        ) : (
          <>
            {/* In a new tab: this one still holds what isn't saved. */}
            {state === "signedOut" && <Link href="/sign-in" target="_blank" rel="noopener">{copy.signIn}</Link>}
            {state === "plan" && <Link href="/dashboard/billing" target="_blank" rel="noopener">{copy.plans}</Link>}
            <button type="button" className="strong" onClick={onRetry}>{copy.retry}</button>
          </>
        )}
      </div>
    </div>
  );
}

function Group({ title, note, text, children }: { title: string; note?: string | null; text?: string | null; children: ReactNode[] }) {
  return (
    <div className="br-group">
      <h3>{title}</h3>
      {note && <p className="br-note">{note}</p>}
      {text && <p className="br-text">{text}</p>}
      {children.length > 0 && <ul>{children}</ul>}
    </div>
  );
}

function Row({ item, on, onTick, more }: { item: HandInItem; on: boolean; onTick: (id: string, on: boolean) => void; more: string }) {
  return (
    <li data-item={item.id}>
      <label className="br-row">
        <input type="checkbox" autoComplete="off" checked={on} onChange={(e) => onTick(item.id, e.target.checked)} />
        <span>
          <b>{item.label}</b>
          {item.stated && <span className="br-stated" lang={item.statedLang}>{item.stated}</span>}
        </span>
      </label>
      {item.explain && (
        <details className="br-more">
          <summary>{more}<span className="sr-only">: {item.label}</span></summary>
          <p>{item.explain}</p>
        </details>
      )}
    </li>
  );
}

function OwnList({ copy, lang, saver, own, onAdd, onChange }: { copy: WorkspaceCopy["handIn"]; lang: Locale; saver: Saver; own: OwnItem[]; onAdd: (text: string) => void; onChange: (own: OwnItem[]) => void }) {
  const [text, setText] = useState("");
  /** The same words, for the way out of the page: there is no next render then. */
  const draft = useRef("");
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  const full = own.length >= LIMITS.own;

  const take = useCallback(() => {
    const line = draft.current;
    draft.current = "";
    setText("");
    onAdd(line);
  }, [onAdd]);

  const type = (next: string) => {
    draft.current = next;
    setText(next);
  };
  useTakeOver(() => {
    if (input.current?.value) type(input.current.value);
  });

  // A line they typed but didn't add is theirs all the same: it goes along when they leave.
  useEffect(() => {
    const undo = saver.beforeLeaving(take);
    return () => {
      undo();
      take();
    };
  }, [saver, take]);

  function add(e: FormEvent) {
    e.preventDefault();
    take();
    input.current?.focus();
  }

  return (
    <div className="br-group">
      <h3>{copy.own}</h3>
      {own.length > 0 && (
        <ul>
          {own.map((o) => (
            <li key={o.id} className="br-own" data-own={o.id}>
              <label className="br-row">
                <input type="checkbox" autoComplete="off" checked={o.done} onChange={(e) => onChange(own.map((x) => (x.id === o.id ? { ...x, done: e.target.checked } : x)))} />
                <span><b>{o.text}</b></span>
              </label>
              <button
                type="button"
                className="br-x"
                onClick={() => {
                  onChange(own.filter((x) => x.id !== o.id));
                  input.current?.focus();
                }}
              >
                <X aria-hidden />
                {/* Words, not an aria-label: a screen recording blanks out words, never labels (data-clarity-mask on the page). */}
                <span className="sr-only">{copy.remove}: {o.text}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {full ? (
        <p className="br-note">{fmt(copy.full, { n: formatNumber(LIMITS.own, lang) })}</p>
      ) : (
        <form className="br-add" onSubmit={add}>
          <label htmlFor={id} className="sr-only">{copy.addLabel}</label>
          <input
            ref={input}
            id={id}
            type="text"
            value={text}
            maxLength={LIMITS.ownText}
            placeholder={copy.placeholder}
            autoComplete="off"
            enterKeyHint="done"
            onChange={(e) => type(e.target.value)}
            onBlur={(e) => {
              // Looking something up in another window or app: they're still typing it. The Add button adds it by itself.
              if (document.activeElement === e.currentTarget || e.currentTarget.form?.contains(e.relatedTarget)) return;
              take();
            }}
          />
          <button type="submit" disabled={!oneLine(text)}><Plus aria-hidden />{copy.add}</button>
        </form>
      )}
    </div>
  );
}

function PriceField({ copy, lang, price, band, onPrice, onLeave }: { copy: WorkspaceCopy["price"]; lang: Locale; price: number | null; band: PriceBand | null; /** `bad`: what they typed isn't a number, and `price` is the one from before. */ onPrice: (price: number | null, bad: boolean) => void; onLeave: () => void }) {
  const show = (n: number | null) => (n === null ? "" : formatNumber(n, lang, Number.isInteger(n) ? undefined : { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  const [typed, setTyped] = useState<string | null>(null);
  /** Their price when they started typing. */
  const before = useRef<number | null>(null);
  const id = useId();
  // While they type, the box holds exactly what they typed. Otherwise it shows the saved price.
  const text = typed ?? show(price);
  const bad = typed !== null && typed.trim() !== "" && readPrice(typed) === null;
  const where = bad ? null : pricePosition(price, band);

  const type = (next: string) => {
    if (typed === null) before.current = price;
    setTyped(next);
    const n = readPrice(next);
    // Not a number: the price from before stands, not whatever the first few digits happened to say.
    const wrong = n === null && next.trim() !== "";
    onPrice(wrong ? before.current : n, wrong);
  };
  const input = useRef<HTMLInputElement>(null);
  useTakeOver(() => {
    if (input.current && input.current.value !== text) type(input.current.value);
  });

  return (
    <div className="br-price">
      <label htmlFor={id}>{copy.label}</label>
      <div className={`br-money${lang === "fr" ? " after" : ""}`}>
        <span aria-hidden>$</span>
        <input
          ref={input}
          id={id}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          value={text}
          aria-invalid={bad || undefined}
          aria-describedby={`${id}-say`}
          onChange={(e) => type(e.target.value)}
          onBlur={() => {
            // A number is tidied up; something that isn't one stays, with the message, until they fix it.
            if (!bad) setTyped(null);
            onLeave();
          }}
        />
      </div>
      <p id={`${id}-say`} className={`br-say${bad ? " bad" : where ? ` ${where}` : ""}`} data-price={bad ? "bad" : (where ?? "none")}>
        {bad ? copy.bad : where && band ? band.lines[where] : band ? copy.hint : `${copy.none} ${copy.hint}`}
      </p>
      {where && <p className="br-note">{copy.note}</p>}
    </div>
  );
}
