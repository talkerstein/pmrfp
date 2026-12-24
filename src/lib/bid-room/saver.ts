/**
 * Saves a Bid Room as the member works. Browser only, no React: the page
 * subscribes to it. One saver per member and tender lives as long as the tab,
 * so a save still in the air finishes after they move to another page, and
 * the browser's Back button (which redraws a page as it was first loaded)
 * finds what they last wrote.
 *
 * What it promises:
 *  - one save at a time, each on top of the version the last one made;
 *  - what the member typed stays on the screen whatever the server answers;
 *  - a save that landed although its answer was lost (a phone with no
 *    signal) is recognised, and is never shown as somebody else's change;
 *  - a change from another tab or phone is kept too. The member is asked only
 *    when both changed the same thing.
 */
import { emptyRoom, mergeRooms, parseRoom, progressOf, sameRoom, type Room, type StoredRoom } from "./model";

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
  | { kind: "changed"; stored: StoredRoom }
  | { kind: "signedOut" }
  | { kind: "plan" }
  /** No answer, too many saves, or the server is having trouble. `after`: seconds it asked us to wait. */
  | { kind: "later"; after?: number }
  /** The server won't take it as it is. */
  | { kind: "refused" };

export type SendRoom = (save: { slug: string; rev: number; room: Room }) => Promise<SaveAnswer>;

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
  /** Save now if anything is waiting (leaving the page, leaving a field). */
  flush(): void;
  /** Try again now: the member asked, or the phone is back online. */
  retry(): void;
  /** Two versions of the same thing: take the other one's, or keep this one's. */
  useTheirs(): void;
  keepMine(): void;
  /** The version the server just sent with the page. Taken only when it is newer and nothing here is unsaved. */
  offer(stored: StoredRoom | null): void;
  /** The ids on PMRFP's own list, for "3 of 8 ready". */
  setItems(ids: readonly string[]): void;
  /** Something the member wrote is not on the server. */
  unsaved(): boolean;
}

export function createSaver(a: { slug: string; start: StoredRoom | null; items: readonly string[]; send: SendRoom; onSaved?: () => void }): Saver {
  let items = a.items;
  let rev = a.start?.rev ?? 0;
  /** What the server has, as far as we know. */
  let stored: Room = a.start?.room ?? emptyRoom();
  let now: SaverView = { room: stored, state: "idle", theirs: null };
  /** Rooms sent on top of `rev` whose answer never came, to know our own work when it comes back. */
  let sent: Room[] = [];
  const listeners = new Set<() => void>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let waitingSince: number | null = null;
  let sending = false;
  let again = false;
  /** Saves in a row that got no answer. */
  let tries = 0;

  // Compared as the server keeps it: a stray control character in pasted notes must not look unsaved for ever.
  const clean = (room: Room): Room => parseRoom(room) ?? room;
  const unsaved = () => !sameRoom(clean(now.room), stored);
  /** The version the next save builds on. Nothing sent on top of an older one can land any more. */
  const carryOn = (from: StoredRoom) => {
    rev = from.rev;
    stored = from.room;
    sent = [];
    tries = 0;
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

  async function push(): Promise<void> {
    stop();
    if (asks()) return;
    if (sending) {
      again = true;
      return;
    }
    if (!unsaved()) {
      waitingSince = null;
      if (now.state === "saving" || now.state === "failed") show({ state: rev > 0 ? "saved" : "idle" });
      return;
    }
    const room = clean(now.room);
    const out: Room = { ...room, ...progressOf(items, room) };
    sending = true;
    again = false;
    waitingSince = null;
    sent = [...sent.slice(-4), out];
    if (now.state !== "failed") show({ state: "saving" });
    const answer = await a.send({ slug: a.slug, rev, room: out }).catch((): SaveAnswer => ({ kind: "later" }));
    sending = false;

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
      const newer = theirs.rev > rev;
      // Our own earlier save: it landed, only its answer was lost. Carry on from it.
      const ours = sent.some((s) => sameRoom(s, theirs.room));
      const merged = ours ? null : mergeRooms(stored, clean(now.room), theirs.room, "mine");
      if (newer && !merged?.clash) {
        // Saved from another screen, but nothing both touched: keep both, without asking.
        carryOn(theirs);
        if (merged) show({ room: merged.room });
        void push();
        return;
      }
      show({ state: "changed", theirs });
      return;
    }
    if (answer.kind === "signedOut" || answer.kind === "plan") {
      show({ state: answer.kind });
      return;
    }
    // One blip is quiet: say so only when the second try fails too.
    tries += 1;
    if (answer.kind === "refused" || tries > 1) show({ state: "failed" });
    if (answer.kind === "later") soon(Math.max(RETRY_MS[Math.min(tries, RETRY_MS.length) - 1], (answer.after ?? 0) * 1000));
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
    retry() {
      if (now.state === "changed") return;
      if (asks()) show({ state: "saving" });
      void push();
    },
    useTheirs: () => settle("theirs"),
    keepMine: () => settle("mine"),
    offer(fresh) {
      if (!fresh || fresh.rev <= rev || sending || unsaved()) return;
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
let listIsOld = false;

/**
 * The saver for one member and tender. In the browser it is the same one for
 * as long as the tab lives. On the server it is always a new one: a room must
 * never be shared between two people's requests.
 */
export function openSaver(a: { owner: string; slug: string; start: StoredRoom | null; items: readonly string[]; send: SendRoom }): Saver {
  const make = () => createSaver({ ...a, onSaved: () => { listIsOld = true; } });
  if (typeof window === "undefined") return make();
  const key = `${a.owner}:${a.slug}`;
  const had = open.get(key);
  if (had) {
    had.setItems(a.items);
    had.offer(a.start);
    return had;
  }
  const saver = make();
  open.set(key, saver);
  return saver;
}

/** True once after a room was saved: "My bids" may be showing an older list (the browser's Back button). */
export function takeListIsOld(): boolean {
  const was = listIsOld;
  listIsOld = false;
  return was;
}

/** Tests only. */
export function forgetSavers(): void {
  open.clear();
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
  const body = (await res.json().catch(() => null)) as { rev?: unknown; room?: unknown; error?: unknown } | null;
  const rev = typeof body?.rev === "number" ? body.rev : null;
  if (res.ok && rev !== null) return { kind: "saved", rev };
  if (res.status === 409 && rev !== null) {
    const room = parseRoom(body?.room);
    if (room) return { kind: "changed", stored: { room, rev } };
  }
  if (res.status === 401) return { kind: "signedOut" };
  if (res.status === 403 && body?.error === "plan_required") return { kind: "plan" };
  if ([400, 403, 404, 413, 415].includes(res.status)) return { kind: "refused" };
  return { kind: "later", after: Number(res.headers.get("Retry-After")) || undefined };
};
