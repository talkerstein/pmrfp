/**
 * The Bid Room: one member's private workspace for one tender
 * (/dashboard/saved-rfps/[slug]). Pure rules, shared by the page, the
 * browser form, the save route, the store and the tests. No server imports:
 * the browser loads this file.
 */

/** Where the member is with this bid. */
export const STAGES = ["looking", "pricing", "sent", "won", "lost"] as const;
export type Stage = (typeof STAGES)[number];

/** The member's own call. Null until they make one. PMRFP never makes it for them. */
export const DECISIONS = ["go", "pass"] as const;
export type Decision = (typeof DECISIONS)[number];

export const LIMITS = {
  /** Lines the member adds to the "what to hand in" list. */
  own: 20,
  ownText: 140,
  notes: 4000,
  ticks: 60,
  price: 999_999_999,
} as const;

/** The largest save the route accepts: full notes and a full list in accented French still fit. */
export const MAX_SAVE_BYTES = 48 * 1024;

export interface OwnItem {
  id: string;
  text: string;
  done: boolean;
}

/** Everything a member writes in a room. Saved as one JSON document. */
export interface Room {
  stage: Stage;
  decision: Decision | null;
  /** Ids of the ready items on PMRFP's list (build.ts ItemId). */
  ticks: string[];
  own: OwnItem[];
  /** The member's own number for the job. Shown to nobody else. */
  price: number | null;
  notes: string;
  /** How many list items were ready, out of how many, at the last save (the "3 of 8 ready" on My bids). */
  done: number;
  total: number;
}

export interface StoredRoom {
  room: Room;
  /** Goes up by one with every save, so two open tabs can't overwrite each other unseen. 0 = never saved. */
  rev: number;
}

/** What a save says about itself: the version it was written on, and which page wrote it. */
export interface SaveStamp {
  rev: number;
  /** A random id for one open page. A page may always write over its own last save, so a lost answer costs nothing. */
  by: string;
  /** 1, 2, 3… on that page. The highest wins, in whatever order the saves arrive. */
  seq: number;
}

export const emptyRoom = (): Room => ({ stage: "looking", decision: null, ticks: [], own: [], price: null, notes: "", done: 0, total: 0 });

const TICK_ID = /^[a-zA-Z]{1,32}$/;
/** An id the browser made up: a line on the member's own list, or a page. */
export const OWN_ID = /^[a-z0-9-]{1,40}$/i;
// Control characters, except tab and line breaks (the notes keep those).
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const count = (v: unknown, max: number): number => (typeof v === "number" && Number.isInteger(v) && v >= 0 ? Math.min(v, max) : 0);

/** One line of text: no line breaks, single spaces. */
export function oneLine(s: string): string {
  return s.replace(CONTROL, "").replace(/\s+/g, " ").trim();
}

/** A price in whole cents, or null when it isn't a price we keep. */
export function cleanPrice(v: unknown): number | null {
  if (typeof v !== "number" || !Number.isFinite(v) || v <= 0 || v > LIMITS.price) return null;
  return Math.round(v * 100) / 100;
}

/**
 * A room as the browser sent it, or null when any part is not one the page
 * can produce. Strict on purpose: a bad save is refused, never half kept.
 */
export function parseRoom(v: unknown): Room | null {
  if (!isObject(v)) return null;
  const { stage, decision, ticks, own, price, notes } = v;
  if (!STAGES.includes(stage as Stage)) return null;
  if (decision !== null && !DECISIONS.includes(decision as Decision)) return null;
  if (!Array.isArray(ticks) || ticks.length > LIMITS.ticks || ticks.some((t) => typeof t !== "string" || !TICK_ID.test(t))) return null;
  if (!Array.isArray(own) || own.length > LIMITS.own) return null;
  const lines: OwnItem[] = [];
  for (const item of own) {
    if (!isObject(item) || typeof item.id !== "string" || !OWN_ID.test(item.id) || typeof item.text !== "string" || typeof item.done !== "boolean") return null;
    const text = oneLine(item.text);
    if (!text || text.length > LIMITS.ownText || lines.some((l) => l.id === item.id)) return null;
    lines.push({ id: item.id, text, done: item.done });
  }
  const money = price === null ? null : cleanPrice(price);
  if (price !== null && money === null) return null;
  if (typeof notes !== "string" || notes.length > LIMITS.notes) return null;
  const total = count(v.total, LIMITS.ticks + LIMITS.own);
  return {
    stage: stage as Stage,
    decision: decision as Decision | null,
    ticks: [...new Set(ticks as string[])],
    own: lines,
    price: money,
    notes: notes.replace(/\r\n?/g, "\n").replace(CONTROL, ""),
    done: Math.min(count(v.done, LIMITS.ticks + LIMITS.own), total),
    total,
  };
}

/**
 * The stored document, as text for the database. `seen` is every page whose
 * work is in the room, with its last save (the store carries it along).
 */
export function writeRoom(room: Room, stamp: SaveStamp): string {
  return JSON.stringify({ v: 1, ...stamp, seen: { [stamp.by]: stamp.seq }, ...room });
}

/** The last save of this page that is in a stored document: 0 when none of them landed. */
export function lastSaveIn(text: string | null, by: string): number {
  try {
    const { seen } = JSON.parse(text ?? "{}") as { seen?: Record<string, unknown> };
    return count(seen?.[by], Number.MAX_SAFE_INTEGER);
  } catch {
    return 0;
  }
}

/** A stored document back into a room. Null for a row that isn't one of ours (never throws). */
export function readRoom(text: string | null | undefined): StoredRoom | null {
  if (!text) return null;
  try {
    const raw: unknown = JSON.parse(text);
    if (!isObject(raw)) return null;
    const room = parseRoom(raw);
    const rev = count(raw.rev, Number.MAX_SAFE_INTEGER);
    return room && rev > 0 ? { room, rev } : null;
  } catch {
    return null;
  }
}

/** Same content? The counts for My bids don't matter, nor the order of the ticks. */
export function sameRoom(a: Room, b: Room): boolean {
  const key = (r: Room) => JSON.stringify([r.stage, r.decision, [...r.ticks].sort(), r.own.map((o) => [o.id, o.text, o.done]), r.price, r.notes]);
  return key(a) === key(b);
}

/** Where the last line of a text begins. */
const lastLine = (text: string): number => text.lastIndexOf("\n") + 1;
/** `to` is `from` with new lines under it, not its last line carried on. */
const addsLines = (from: string, to: string): boolean =>
  to.startsWith(from) && (!from.slice(lastLine(from)).trim() || /^\s*\n/.test(to.slice(from.length)));

/**
 * Notes that both sides added to. Both keep their new lines, and what the
 * member wrote here comes last, because that is where they are typing. No
 * line is ever cut, or put together from two halves ("$500" and "$5000").
 * Null, so the member chooses, when either side rewrote what was there or
 * both carried on the same line.
 */
function joinNotes(base: string, mine: string, theirs: string): string | null {
  if (!mine.startsWith(base) || !theirs.startsWith(base)) return null;
  const [m, t] = [mine.slice(base.length), theirs.slice(base.length)];
  if (m === t || !t.trim() || addsLines(theirs, mine)) return mine;
  const at = lastLine(base);
  const joined = addsLines(base, mine)
    ? `${theirs.trimEnd()}\n${m.trimStart()}`
    // They carried on the last line, so the other side's new lines go above it.
    : addsLines(base, theirs) ? `${base.slice(0, at)}${t.trim()}\n${mine.slice(at)}` : null;
  return joined !== null && joined.length <= LIMITS.notes ? joined : null;
}

/**
 * Two versions that grew from the same one: the page open at the office, the
 * phone on the roof. Whatever only one side touched is kept from that side.
 * `clash`: both changed the same thing, and the room holds `prefer`'s answer
 * for it; the member should choose.
 */
export function mergeRooms(base: Room, mine: Room, theirs: Room, prefer: "mine" | "theirs"): { room: Room; clash: boolean } {
  let clash = false;
  const pick = <T>(b: T, m: T, t: T): T => {
    if (m === t || t === b) return m;
    if (m === b) return t;
    clash = true;
    return prefer === "mine" ? m : t;
  };
  // A tick is on or off, so two sides can't disagree: whoever moved it from where it was decides.
  const had = new Set(base.ticks);
  const ticks = [...new Set([...mine.ticks, ...theirs.ticks])].filter((id) => !had.has(id) || (mine.ticks.includes(id) && theirs.ticks.includes(id)));

  const line = (r: Room, id: string) => r.own.find((o) => o.id === id);
  const added = (r: Room) => r.own.filter((o) => !line(base, o.id));
  let own = [
    ...base.own.flatMap((b) => {
      const [m, t] = [line(mine, b.id), line(theirs, b.id)];
      // Taken off on either side: it stays off.
      return m && t ? [{ ...m, done: m.done === b.done ? t.done : m.done }] : [];
    }),
    ...added(mine),
    ...added(theirs).filter((t) => !line(mine, t.id)),
  ];
  if (own.length > LIMITS.own) {
    clash = true;
    own = prefer === "mine" ? mine.own : theirs.own;
  }

  const notes = mine.notes !== base.notes && theirs.notes !== base.notes ? joinNotes(base.notes, mine.notes, theirs.notes) : null;
  const room: Room = {
    ...mine,
    stage: pick(base.stage, mine.stage, theirs.stage),
    decision: pick(base.decision, mine.decision, theirs.decision),
    ticks,
    own,
    price: pick(base.price, mine.price, theirs.price),
    notes: notes ?? pick(base.notes, mine.notes, theirs.notes),
  };
  return { room, clash };
}

/** Ready and total over the list the page shows now. A tick for an item that is no longer listed doesn't count. */
export function progressOf(itemIds: readonly string[], room: Pick<Room, "ticks" | "own">): { done: number; total: number } {
  const ticked = new Set(room.ticks);
  return {
    done: itemIds.filter((id) => ticked.has(id)).length + room.own.filter((o) => o.done).length,
    total: itemIds.length + room.own.length,
  };
}

export type BidGroup = "working" | "waiting" | "finished";

/**
 * Which part of "My bids" a tender sits in. Sent waits for an answer, also
 * after the closing date. Won, lost, passed on, or closed before it was sent
 * is finished.
 */
export function groupOf(room: Pick<Room, "stage" | "decision"> | null, closed: boolean): BidGroup {
  const stage = room?.stage ?? "looking";
  if (stage === "won" || stage === "lost") return "finished";
  if (stage === "sent") return "waiting";
  return closed || room?.decision === "pass" ? "finished" : "working";
}

export type PricePosition = "below" | "inside" | "above";

/** The member's price against the range of past contracts. Null with no price or no range. */
export function pricePosition(price: number | null, band: { low: number; high: number } | null): PricePosition | null {
  if (price === null || !band) return null;
  return price < band.low ? "below" : price > band.high ? "above" : "inside";
}

/**
 * What someone typed as a price: "12500", "$12,500.50", "12 500,50 $",
 * "12.500". Read the same way in every language, because a Quebec contractor
 * may well be on the English page: three digits after a comma or a dot are
 * thousands, one or two at the end are cents. Null when it isn't a number.
 */
export function readPrice(text: string): number | null {
  const bare = text.replace(/[\s\u00a0\u202f$]|CAD|USD/gi, "");
  const m = /^(\d{1,3}([.,])\d{3}(?:\2\d{3})*|\d+)(?:([.,])(\d{0,2}))?$/.exec(bare);
  // "12,500,50": thousands and cents can't share a mark.
  if (!m || (m[4] && m[2] === m[3])) return null;
  return cleanPrice(Number(`${m[1].replace(/[.,]/g, "")}.${m[4] || "0"}`));
}
