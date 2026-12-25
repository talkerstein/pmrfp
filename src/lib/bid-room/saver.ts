/**
 * Saves a Bid Room as the member works. Browser only, no React: the page
 * subscribes to it. One saver per member and tender lives as long as the tab,
 * so a save still in the air finishes after they move to another page, and
 * the browser's Back button (which redraws a page as it was first loaded)
 * finds what they last wrote.
 *
 * What it promises:
 *  - one save at a time, except on the way out of the page: then the last
 *    words go at once, beside the save still in the air. The server keeps the
 *    newer of the two in whatever order they arrive (model.ts SaveStamp);
 *  - what the member typed stays on the screen whatever the server answers,
 *    and closing the tab asks first when something would be lost;
 *  - a save whose answer was lost (a phone with no signal) is sent again
 *    until one is answered, and is never shown as somebody else's change;
 *  - a change from another tab or phone is kept too, and their notes are put
 *    together (notes.ts). The member is asked only when both changed the same
 *    stage, answer or price;
 *  - a room is only ever saved for the member it was opened by.
 */
import { emptyRoom, mergeRooms, parseRoom, progressOf, sameRoom, type Room, type SaveStamp, type StoredRoom } from "./model";

export type SaveState =
  /** Nothing changed since the page opened. */
  | "idle"
  | "saving"
  | "saved"
  /** Not saved, still trying by itself. */
  | "failed"
  /** Not saved, and waiting for the member. */
  | "signedOut"
  | "plan"
  | "changed";

export interface SaverView {
  room: Room;
  state: SaveState;
  /** The other version, while the member chooses between the two. */
  theirs: StoredRoom | null;
}

/** What the server said, or that it said nothing. */
export type SaveAnswer =
  | { kind: "saved"; rev: number }
  /** `seen`: the last save of this page that is in the other version, 0 for none. */
  | { kind: "changed"; stored: StoredRoom; seen: number }
  | { kind: "signedOut" }
  | { kind: "plan" }
  /** No answer, too many saves, or the server is having trouble. `after`: seconds it asked us to wait. */
  | { kind: "later"; after?: number }
  /** The server won't take it as it is. */
  | { kind: "refused" };

export interface RoomSave extends SaveStamp {
  /** Whose room this is. The server refuses it when someone else is signed in by now. */
  owner: string;
  slug: string;
  room: Room;
}

export type SendRoom = (save: RoomSave) => Promise<SaveAnswer>;

/** Wait after a tap, and after a keystroke. */
export const TAP_MS = 500;
export const TYPE_MS = 1200;
/** Someone who never stops typing is still saved this often. */
export const LONGEST_MS = 8000;
/** Waits between tries when a save doesn't get through; the last one repeats. */
export const RETRY_MS = [3_000, 8_000, 20_000, 60_000] as const;

export interface Saver {
  view(): SaverView;
  subscribe(listener: () => void): () => void;
  /** Change part of the room and save it soon. */
  change(patch: Partial<Room>, wait?: number): void;
  /** Save now if anything is waiting (leaving a field, moving to another page). */
  flush(): void;
  /** There may be no later: send everything now. `closing`: the page itself goes, not only out of sight. */
  leave(closing: boolean): void;
  /** Something to do first when the page closes, like taking a half-typed line along. Returns the way to undo it. */
  beforeLeaving(first: () => void): () => void;
  /** Closing the tab right now would lose something. */
  atRisk(): boolean;
  /** Try again now: the member asked, or the phone is back online. */
  retry(): void;
  /** Two versions of the same thing: take the other one's, or keep this one's. */
  useTheirs(): void;
  keepMine(): void;
  /** The version the server just sent with the page. Taken only when it is newer and nothing here is unsaved. */
  offer(stored: StoredRoom | null): void;
  /** The ids on PMRFP's own list, for "3 of 8 ready". */
  setItems(ids: readonly string[]): void;
  /** The server may not have what is on the screen. */
  unsaved(): boolean;
}

/** A random id for a line or a page (model.ts OWN_ID). Older phones have no randomUUID. */
export const newId = (): string =>
  typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `x-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;

export function createSaver(a: { owner: string; slug: string; start: StoredRoom | null; items: readonly string[]; send: SendRoom; onSaved?: () => void }): Saver {
  const by = newId();
  let seq = 0;
  let items = a.items;
  let rev = a.start?.rev ?? 0;
  /** What the server has, as far as we know. */
  let stored: Room = a.start?.room ?? emptyRoom();
  /** Saves that went out and nobody answered, by number. Each may have landed all the same, so `stored` may be out of date. */
  const lost = new Map<number, Room>();
  /** The newest save in the air. Only its answer counts. */
  let flying: { seq: number; room: Room } | null = null;
  let now: SaverView = { room: stored, state: "idle", theirs: null };
  const listeners = new Set<() => void>();
  const leavers = new Set<() => void>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let waitingSince: number | null = null;
  let again = false;
  /** Tries since the last save that got through, and how many of them the server called signed out. */
  let tries = 0;
  let denied = 0;

  // Compared as the server keeps it: a stray control character in pasted notes must not look unsaved for ever.
  const clean = (room: Room): Room => parseRoom(room) ?? room;
  const unsaved = () => lost.size > 0 || !sameRoom(clean(now.room), stored);
  /** The version the next save builds on. */
  const carryOn = (from: StoredRoom) => {
    rev = from.rev;
    stored = from.room;
    lost.clear();
    tries = 0;
    denied = 0;
  };
  const show = (next: Partial<SaverView>) => {
    now = { ...now, ...next };
    for (const l of [...listeners]) l();
  };
  const asks = () => now.state === "changed" || now.state === "signedOut" || now.state === "plan";
  const stop = () => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  };
  const soon = (ms: number) => {
    stop();
    timer = setTimeout(() => void push(), ms);
  };

  async function push(leaving = false): Promise<void> {
    stop();
    if (asks()) return;
    const room = clean(now.room);
    if (flying && !(leaving && !sameRoom(room, flying.room))) {
      again = true;
      return;
    }
    if (!flying && !unsaved()) {
      waitingSince = null;
      if (now.state === "saving" || now.state === "failed") show({ state: rev > 0 ? "saved" : "idle" });
      return;
    }
    // Nobody will wait for the answer of the one this overtakes.
    if (flying) lost.set(flying.seq, flying.room);
    const out: Room = { ...room, ...progressOf(items, room) };
    const mine = { seq: ++seq, room: out };
    flying = mine;
    again = false;
    waitingSince = null;
    if (now.state !== "failed") show({ state: "saving" });
    const answer = await a.send({ owner: a.owner, slug: a.slug, rev, by, ...mine }).catch((): SaveAnswer => ({ kind: "later" }));
    // A newer save went out on the way out of the page: its answer settles this one too.
    if (flying !== mine) return;
    flying = null;

    if (answer.kind === "saved") {
      carryOn({ rev: answer.rev, room: out });
      a.onSaved?.();
      if (!unsaved()) show({ state: "saved" });
      else if (again) void push();
      else if (timer === undefined) soon(TAP_MS);
      return;
    }
    if (answer.kind === "changed") {
      const theirs = answer.stored;
      // A save of ours did land, and the other screen built on it: compare with that one. It can be this very save, when the network sent it twice.
      stored = (answer.seen === mine.seq ? out : lost.get(answer.seen)) ?? stored;
      const merged = mergeRooms(stored, clean(now.room), theirs.room, "mine");
      if (merged.clash) {
        show({ state: "changed", theirs });
        return;
      }
      // Saved from another screen, but nothing both touched: keep both, without asking.
      carryOn(theirs);
      show({ room: merged.room });
      void push();
      return;
    }
    if (answer.kind === "plan") {
      show({ state: "plan" });
      return;
    }
    // The server says "signed out" for a moment when its own database hiccups. Believe it the second time.
    if (answer.kind === "signedOut" && ++denied > 1) {
      show({ state: "signedOut" });
      return;
    }
    if (answer.kind === "later") lost.set(mine.seq, out);
    // One blip is quiet: say so only when the second try fails too.
    tries += 1;
    if (answer.kind === "refused" || tries > 1) show({ state: "failed" });
    if (answer.kind === "refused") return;
    soon(Math.max(RETRY_MS[Math.min(tries, RETRY_MS.length) - 1], (answer.kind === "later" ? (answer.after ?? 0) : 0) * 1000));
  }

  /** The member chose. Only what both sides changed follows the choice; the rest of either version is kept. */
  function settle(prefer: "mine" | "theirs"): void {
    if (!now.theirs) return;
    const { room } = mergeRooms(stored, clean(now.room), now.theirs.room, prefer);
    carryOn(now.theirs);
    show({ room, state: "saving", theirs: null });
    void push();
  }

  return {
    view: () => now,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    change(patch, wait = TAP_MS) {
      const room = { ...now.room, ...patch };
      // Never "Saved" beside something that isn't: the word changes with the first keystroke.
      show(asks() || now.state === "failed" ? { room } : { room, state: "saving" });
      if (asks()) return;
      // A failed save keeps its own rhythm: typing on must not hammer a server that is down.
      if (now.state === "failed" && timer !== undefined) return;
      const at = Date.now();
      waitingSince ??= at;
      soon(Math.min(wait, Math.max(0, waitingSince + LONGEST_MS - at)));
    },
    flush() {
      if (timer !== undefined || again) void push();
    },
    leave(closing) {
      if (closing) for (const first of [...leavers]) first();
      if (unsaved()) void push(true);
    },
    beforeLeaving(first) {
      leavers.add(first);
      return () => leavers.delete(first);
    },
    // A save that just went out finishes by itself, even with the tab gone (sendRoom, keepalive).
    atRisk: () => unsaved() && (asks() || now.state === "failed" || tries > 0),
    retry() {
      if (now.state === "changed") return;
      if (asks()) show({ state: "saving" });
      void push();
    },
    useTheirs: () => settle("theirs"),
    keepMine: () => settle("mine"),
    offer(fresh) {
      if (!fresh || fresh.rev <= rev || flying || unsaved()) return;
      carryOn(fresh);
      show({ room: stored, state: "idle", theirs: null });
    },
    setItems(ids) {
      items = ids;
    },
    unsaved,
  };
}

/* ------------------------------------------------------------ this tab's savers */

const open = new Map<string, Saver>();
const listWatchers = new Set<() => void>();
let listIsOld = false;
let watching = false;

/**
 * One set of listeners for the tab, for every room opened in it: a member can
 * walk away from a room with something in it still not saved.
 */
function watchTab(): void {
  if (watching) return;
  watching = true;
  const leave = (closing: boolean) => {
    for (const s of open.values()) s.leave(closing);
  };
  // Out of sight: a phone may never bring this page back.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") leave(false);
  });
  window.addEventListener("pagehide", () => leave(true));
  window.addEventListener("online", () => {
    for (const s of open.values()) s.retry();
  });
  window.addEventListener("beforeunload", (e) => {
    leave(true);
    if ([...open.values()].some((s) => s.atRisk())) e.preventDefault();
  });
}

/**
 * The saver for one member and tender. In the browser it is the same one for
 * as long as the tab lives. On the server it is always a new one: a room must
 * never be shared between two people's requests.
 */
export function openSaver(a: { owner: string; slug: string; start: StoredRoom | null; items: readonly string[]; send: SendRoom }): Saver {
  const make = () => createSaver({
    ...a,
    onSaved: () => {
      listIsOld = true;
      for (const l of [...listWatchers]) l();
    },
  });
  if (typeof window === "undefined") return make();
  const key = `${a.owner}:${a.slug}`;
  const had = open.get(key);
  if (had) {
    had.setItems(a.items);
    had.offer(a.start);
    return had;
  }
  watchTab();
  const saver = make();
  open.set(key, saver);
  return saver;
}

/** True once after a room was saved: "My bids" may be showing an older list. */
export function takeListIsOld(): boolean {
  const was = listIsOld;
  listIsOld = false;
  return was;
}

/** Told each time a room is saved, also after its page was left. */
export function onRoomSaved(listener: () => void): () => void {
  listWatchers.add(listener);
  return () => listWatchers.delete(listener);
}

/** Tests only. */
export function forgetSavers(): void {
  open.clear();
  listWatchers.clear();
  listIsOld = false;
}

/* ------------------------------------------------------------ the request */

const TIMEOUT_MS = 20_000;

/** One save. `keepalive`: it finishes even when the member closes the tab or the phone switches apps. */
export const sendRoom: SendRoom = async (save) => {
  let res: Response;
  try {
    res = await fetch("/api/bid-room", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(save),
      keepalive: true,
      ...(typeof AbortSignal.timeout === "function" ? { signal: AbortSignal.timeout(TIMEOUT_MS) } : {}),
    });
  } catch {
    return { kind: "later" };
  }
  const body = (await res.json().catch(() => null)) as { rev?: unknown; room?: unknown; seen?: unknown; error?: unknown } | null;
  const rev = typeof body?.rev === "number" ? body.rev : null;
  if (res.ok && rev !== null) return { kind: "saved", rev };
  if (res.status === 409 && rev !== null) {
    const room = parseRoom(body?.room);
    if (room) return { kind: "changed", stored: { room, rev }, seen: typeof body?.seen === "number" ? body.seen : 0 };
  }
  if (res.status === 401) return { kind: "signedOut" };
  if (res.status === 403 && body?.error === "plan_required") return { kind: "plan" };
  if ([400, 403, 404, 413, 415].includes(res.status)) return { kind: "refused" };
  return { kind: "later", after: Number(res.headers.get("Retry-After")) || undefined };
};
