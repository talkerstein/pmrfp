import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { emptyRoom, sameRoom, type Room, type StoredRoom } from "@/lib/bid-room/model";
import {
  LONGEST_MS, RETRY_MS, TAP_MS, TYPE_MS, createSaver, forgetSavers, onRoomSaved, openSaver, sendRoom, takeListIsOld,
  type SaveAnswer, type SaveState, type Saver, type SendRoom,
} from "@/lib/bid-room/saver";

/**
 * What a member types on a roof with one bar of signal must never be lost or
 * overwritten unseen. These tests play the bad days: no signal, an answer that
 * never arrives, two phones, signed out, a trial that ends mid-sentence.
 */
type Save = Parameters<SendRoom>[0];
/** ok · kept, but the answer is lost · never arrives · the server's other answers */
type Mood = "ok" | "lost" | "down" | "signedOut" | "plan" | "refused";

/** Keeps one room by the rules of the real store (lib/bid-room/store saveRoom, tested against the database in test/d1-api). */
function server(start: StoredRoom | null = null) {
  const s = {
    stored: start,
    /** The page that wrote it last, and which of its saves that was. */
    by: "",
    seq: 0,
    mood: [] as Mood[],
    got: [] as Save[],
    delay: 10,
    /** How long each save is on its way, one by one; then `delay`. */
    delays: [] as number[],
    most: 0,
    elsewhere(patch: Partial<Room>) {
      s.stored = { room: { ...(s.stored?.room ?? emptyRoom()), ...patch }, rev: (s.stored?.rev ?? 0) + 1 };
      s.by = "another-phone";
      s.seq = 1;
    },
    send: (async (save) => {
      s.got.push(structuredClone(save));
      air++;
      s.most = Math.max(s.most, air);
      const mood = s.mood.shift() ?? "ok";
      await new Promise((r) => setTimeout(r, s.delays.shift() ?? s.delay));
      air--;
      if (mood === "down") return { kind: "later" };
      if (mood === "signedOut" || mood === "plan" || mood === "refused") return { kind: mood };
      const answer = keep(save);
      return mood === "lost" ? { kind: "later" } : answer;
    }) as SendRoom,
  };
  let air = 0;
  const keep = (save: Save): SaveAnswer => {
    const rev = s.stored?.rev ?? 0;
    if (save.rev === rev || (s.by === save.by && s.seq < save.seq)) {
      s.stored = { room: save.room, rev: rev + 1 };
      s.by = save.by;
      s.seq = save.seq;
      return { kind: "saved", rev: rev + 1 };
    }
    if (!s.stored) return { kind: "refused" };
    return sameRoom(s.stored.room, save.room) ? { kind: "saved", rev } : { kind: "changed", stored: structuredClone(s.stored) };
  };
  return s;
}

const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const open = (srv: ReturnType<typeof server>, items: string[] = ["insurance", "bonding"]) => {
  const saver = createSaver({ owner: "u1", slug: "roof", start: srv.stored, items, send: srv.send });
  const seen: SaveState[] = [];
  saver.subscribe(() => seen.push(saver.view().state));
  return { saver, seen };
};
const at = (over: Partial<Room>, rev = 3): StoredRoom => ({ room: { ...emptyRoom(), ...over }, rev });

/** One browser tab for the whole file: the saver listens to it once. */
const tab = new EventTarget();
const page = Object.assign(new EventTarget(), { visibilityState: "visible" });
const inBrowser = () => {
  vi.stubGlobal("window", tab);
  vi.stubGlobal("document", page);
};

beforeEach(() => {
  vi.useFakeTimers();
  forgetSavers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("saving by itself", () => {
  it("saves a tap once, half a second later, with how much of the list is ready", async () => {
    const srv = server();
    const { saver } = open(srv);
    saver.change({ ticks: ["insurance"] });
    expect(saver.view().state).toBe("saving");
    await wait(TAP_MS - 1);
    expect(srv.got).toHaveLength(0);
    await wait(50);
    expect(srv.got).toHaveLength(1);
    expect(srv.got[0]).toMatchObject({ owner: "u1", slug: "roof", rev: 0, seq: 1, room: { ticks: ["insurance"], done: 1, total: 2 } });
    expect([saver.view().state, saver.unsaved()]).toEqual(["saved", false]);
    await wait(60_000);
    expect(srv.got).toHaveLength(1);
  });

  it("waits for a pause in the typing, but never longer than eight seconds", async () => {
    const srv = server();
    const { saver } = open(srv);
    for (const notes of ["C", "Ca", "Cal", "Call"]) {
      saver.change({ notes }, TYPE_MS);
      await wait(300);
    }
    expect(srv.got).toHaveLength(0);
    await wait(TYPE_MS);
    expect(srv.got.map((g) => g.room.notes)).toEqual(["Call"]);
    const from = srv.got.length;
    for (let i = 1; i <= 100; i++) {
      saver.change({ notes: `Call${"x".repeat(i)}` }, TYPE_MS);
      await wait(200);
      if (i * 200 === LONGEST_MS + 400) expect(srv.got.length).toBe(from + 1);
    }
    expect(srv.got.length).toBe(from + 2);
  });

  it("sends one save at a time, each on top of the last", async () => {
    const srv = server();
    srv.delay = 2_000;
    const { saver } = open(srv);
    saver.change({ stage: "pricing" });
    await wait(TAP_MS + 10);
    saver.change({ price: 500 });
    await wait(TAP_MS + 10);
    saver.change({ decision: "go" });
    await wait(10_000);
    expect(srv.most).toBe(1);
    expect(srv.got.map((g) => [g.rev, g.seq])).toEqual([[0, 1], [1, 2]]);
    expect(new Set(srv.got.map((g) => g.by)).size).toBe(1);
    expect(srv.stored?.room).toMatchObject({ stage: "pricing", price: 500, decision: "go" });
    expect(saver.view().state).toBe("saved");
  });

  it("sends what is waiting at once when the member goes to another page", async () => {
    const srv = server();
    const { saver } = open(srv);
    saver.flush();
    expect(srv.got).toHaveLength(0);
    saver.change({ notes: "Bye" }, TYPE_MS);
    saver.flush();
    expect(srv.got).toHaveLength(1);
    await wait(5_000);
    saver.flush();
    expect(srv.got).toHaveLength(1);
  });

  it("sends nothing for a change that was taken back", async () => {
    const srv = server();
    const { saver } = open(srv);
    saver.change({ decision: "go" });
    saver.change({ decision: null });
    await wait(5_000);
    expect(srv.got).toHaveLength(0);
    expect(saver.view().state).toBe("idle");
  });

  it("is done after saving notes with a stray character in them", async () => {
    const srv = server();
    const { saver } = open(srv);
    saver.change({ notes: "pasted\u0000 text\r\nhere" });
    await wait(30_000);
    expect(srv.got).toHaveLength(1);
    expect([saver.view().state, saver.unsaved()]).toEqual(["saved", false]);
  });

  it("two pages never call themselves the same", async () => {
    const [a, b] = [server(), server()];
    open(a).saver.change({ stage: "sent" });
    open(b).saver.change({ stage: "sent" });
    await wait(1_000);
    expect(a.got[0].by).toMatch(/^[a-z0-9-]{1,40}$/i);
    expect(a.got[0].by).not.toBe(b.got[0].by);
  });
});

describe("bad signal", () => {
  it("stays quiet about one blip, then says so, and keeps trying until it lands", async () => {
    const srv = server();
    srv.mood = ["down", "down", "down"];
    const { saver } = open(srv);
    saver.change({ stage: "pricing" });
    await wait(TAP_MS + 20);
    expect(saver.view().state).toBe("saving");
    await wait(RETRY_MS[0] + 20);
    expect(saver.view().state).toBe("failed");
    expect(saver.view().room.stage).toBe("pricing");
    await wait(RETRY_MS[1] + 20);
    expect(srv.got).toHaveLength(3);
    await wait(RETRY_MS[2] + 20);
    expect(srv.got).toHaveLength(4);
    expect(srv.stored?.room.stage).toBe("pricing");
    expect(saver.view().state).toBe("saved");
  });

  it("never hammers a server that is down, however much is typed", async () => {
    const srv = server();
    srv.mood = Array<Mood>(50).fill("down");
    const { saver } = open(srv);
    for (let i = 0; i < 300; i++) {
      saver.change({ notes: "x".repeat(i + 1) }, TYPE_MS);
      await wait(200);
    }
    // One minute of typing: the first save and the retries at 3, 11 and 31 seconds after it, no more.
    expect(srv.got.length).toBeLessThanOrEqual(5);
    expect(saver.view()).toMatchObject({ state: "failed", room: { notes: "x".repeat(300) } });
    srv.mood = [];
    saver.retry();
    await wait(50);
    expect(srv.stored?.room.notes).toHaveLength(300);
    expect(saver.view().state).toBe("saved");
  });

  it("waits as long as the server asks", async () => {
    const got: number[] = [];
    const from = Date.now();
    const saver = createSaver({ owner: "u1", slug: "roof", start: null, items: [], send: async (save) => {
      got.push(Date.now() - from);
      return got.length === 1 ? { kind: "later", after: 30 } : { kind: "saved", rev: save.rev + 1 };
    } });
    saver.change({ stage: "sent" });
    await wait(60_000);
    expect(got).toHaveLength(2);
    expect(got[1] - got[0]).toBeGreaterThanOrEqual(30_000);
  });

  it("knows its own save when only the answer was lost", async () => {
    const srv = server();
    srv.mood = ["lost"];
    const { saver, seen } = open(srv);
    saver.change({ stage: "pricing" });
    await wait(TAP_MS + 20);
    expect(srv.stored?.rev).toBe(1);
    // They kept working before the retry: the server now holds an older version of their own work.
    saver.change({ notes: "Second thought" }, TYPE_MS);
    await wait(10_000);
    expect(seen).not.toContain("changed");
    expect(srv.stored?.room).toMatchObject({ stage: "pricing", notes: "Second thought" });
    expect([saver.view().state, saver.unsaved()]).toEqual(["saved", false]);
  });

  it("knows it even when the very same thing was changed again since", async () => {
    const srv = server();
    srv.mood = ["lost"];
    const { saver, seen } = open(srv);
    saver.change({ price: 100 });
    await wait(TAP_MS + 20);
    saver.change({ price: 200 });
    await wait(10_000);
    expect(seen).not.toContain("changed");
    expect(srv.stored?.room.price).toBe(200);
  });

  it("knows it too when nothing was added since", async () => {
    const srv = server();
    srv.mood = ["lost"];
    const { saver, seen } = open(srv);
    saver.change({ stage: "won" });
    await wait(10_000);
    expect(srv.stored?.room.stage).toBe("won");
    expect(seen).not.toContain("changed");
    expect([saver.view().state, saver.unsaved()]).toEqual(["saved", false]);
  });

  it("a change taken back after a lost answer is taken back on the server too", async () => {
    const srv = server(at({ price: 100 }));
    srv.mood = ["lost"];
    const { saver } = open(srv);
    saver.change({ price: 200 });
    await wait(TAP_MS + 20);
    expect(srv.stored?.room.price).toBe(200);
    // Back to what the page was opened with: nothing looks changed here, but the server has the 200.
    saver.change({ price: 100 });
    expect(saver.unsaved()).toBe(true);
    await wait(10_000);
    expect(srv.stored?.room.price).toBe(100);
    expect([saver.view().state, saver.unsaved()]).toEqual(["saved", false]);
  });

  it("a long bad stretch, every answer lost, is still one person's work", async () => {
    const srv = server(at({ notes: "Start." }));
    srv.mood = Array<Mood>(8).fill("lost");
    const { saver, seen } = open(srv);
    for (let i = 1; i <= 40; i++) {
      saver.change({ notes: `Start. ${"word ".repeat(i)}`, price: i, stage: i % 2 ? "pricing" : "looking" }, TYPE_MS);
      await wait(7_000);
    }
    await wait(120_000);
    expect(srv.got.length).toBeGreaterThan(5);
    expect(seen).not.toContain("changed");
    expect(srv.stored?.room).toMatchObject({ notes: `Start. ${"word ".repeat(40)}`, price: 40, stage: "looking" });
    expect(saver.view().state).toBe("saved");
  });
});

describe("on the way out", () => {
  it("sends the last words at once, beside a save that is still in the air", async () => {
    const srv = server();
    srv.delays = [4_000];
    const { saver } = open(srv);
    saver.change({ stage: "pricing" });
    await wait(TAP_MS + 10);
    saver.change({ notes: "Last words" }, TYPE_MS);
    saver.leave(true);
    expect(srv.got).toHaveLength(2);
    await wait(100);
    expect(srv.stored?.room).toMatchObject({ stage: "pricing", notes: "Last words" });
    expect(saver.view().state).toBe("saved");
    // The older one arrives after it: it must not undo the newer one, nor look like another person's.
    await wait(10_000);
    expect(srv.stored?.room.notes).toBe("Last words");
    expect([saver.view().state, saver.unsaved()]).toEqual(["saved", false]);
  });

  it("keeps the last words too when they arrive second", async () => {
    const srv = server();
    srv.delays = [1_000, 3_000];
    const { saver, seen } = open(srv);
    saver.change({ stage: "pricing" });
    await wait(TAP_MS + 10);
    saver.change({ notes: "Last words" }, TYPE_MS);
    saver.leave(false);
    await wait(1_500);
    expect(srv.stored?.room).toMatchObject({ stage: "pricing", notes: "" });
    // The first answer says nothing about the words still on their way.
    expect(saver.unsaved()).toBe(true);
    await wait(5_000);
    expect(srv.stored?.room.notes).toBe("Last words");
    expect(seen).not.toContain("changed");
    expect([saver.view().state, saver.unsaved()]).toEqual(["saved", false]);
  });

  it("remembers the one it overtook, also when the last words are turned away", async () => {
    const srv = server(at({ price: 100 }));
    srv.delays = [2_000, 100];
    srv.mood = ["ok", "refused"];
    const { saver } = open(srv);
    saver.change({ price: 200 });
    await wait(TAP_MS + 10);
    saver.change({ notes: "Last words" });
    saver.leave(false);
    await wait(5_000);
    expect(srv.stored?.room.price).toBe(200);
    // Everything taken back: nothing looks changed here, but the server has the 200.
    saver.change({ price: 100, notes: "" });
    expect(saver.unsaved()).toBe(true);
    await wait(5_000);
    expect(srv.stored?.room.price).toBe(100);
    expect([saver.view().state, saver.unsaved()]).toEqual(["saved", false]);
  });

  it("doesn't send the same thing twice, nor anything when all is saved", async () => {
    const srv = server();
    srv.delay = 1_000;
    const { saver } = open(srv);
    saver.leave(true);
    saver.change({ stage: "pricing" });
    saver.leave(false);
    saver.leave(true);
    saver.leave(true);
    expect(srv.got).toHaveLength(1);
    await wait(5_000);
    saver.leave(true);
    expect(srv.got).toHaveLength(1);
  });

  it("takes a half-typed line along when the page closes, not when it only goes out of sight", async () => {
    const srv = server();
    const { saver } = open(srv);
    const undo = saver.beforeLeaving(() => saver.change({ notes: "Half a line" }));
    saver.leave(false);
    expect(srv.got).toHaveLength(0);
    saver.leave(true);
    expect(srv.got.map((g) => g.room.notes)).toEqual(["Half a line"]);
    await wait(1_000);
    undo();
    saver.change({ notes: "" });
    saver.leave(true);
    await wait(1_000);
    expect(srv.stored?.room.notes).toBe("");
  });

  it("says something would be lost only when it would", async () => {
    const srv = server();
    const { saver } = open(srv);
    expect(saver.atRisk()).toBe(false);
    saver.change({ stage: "pricing" });
    saver.leave(true);
    // Just sent, and it finishes with the tab gone.
    expect(saver.atRisk()).toBe(false);
    await wait(1_000);
    srv.mood = ["down", "down"];
    saver.change({ stage: "sent" });
    await wait(TAP_MS + 20);
    // One try has failed already: this may well fail too.
    expect([saver.view().state, saver.atRisk()]).toEqual(["saving", true]);
    await wait(60_000);
    expect(saver.atRisk()).toBe(false);
    srv.mood = ["plan"];
    saver.change({ stage: "won" });
    await wait(1_000);
    expect([saver.view().state, saver.atRisk()]).toEqual(["plan", true]);
  });
});

describe("another phone saved too", () => {
  it("keeps both without asking when they touched different things", async () => {
    const srv = server(at({ notes: "Monday." }));
    const { saver, seen } = open(srv);
    srv.elsewhere({ notes: "Monday. Dave called back.", ticks: ["bonding"] });
    saver.change({ stage: "pricing", ticks: ["insurance"] });
    await wait(5_000);
    expect(seen).not.toContain("changed");
    expect(srv.stored?.room).toMatchObject({ stage: "pricing", notes: "Monday. Dave called back.", done: 2, total: 2 });
    expect(saver.view().room.notes).toBe("Monday. Dave called back.");
    expect(saver.view().state).toBe("saved");
  });

  it("asks when both changed the same thing, keeps what is typed meanwhile, and sends nothing until they choose", async () => {
    const srv = server(at({ price: 100 }));
    const { saver } = open(srv);
    srv.elsewhere({ price: 200, stage: "sent" });
    saver.change({ price: 300 });
    await wait(1_000);
    expect(saver.view()).toMatchObject({ state: "changed", room: { price: 300 }, theirs: { room: { price: 200 } } });
    saver.change({ notes: "Still typing" }, TYPE_MS);
    saver.flush();
    saver.retry();
    saver.leave(true);
    await wait(120_000);
    expect(srv.got).toHaveLength(1);
    expect(srv.stored?.room.price).toBe(200);
    expect(saver.atRisk()).toBe(true);
    saver.keepMine();
    await wait(1_000);
    expect(srv.stored?.room).toMatchObject({ price: 300, stage: "sent", notes: "Still typing" });
    expect(saver.view()).toMatchObject({ state: "saved", theirs: null });
  });

  it("asks also when the other phone wrote between a lost answer and the next try", async () => {
    const srv = server(at({ price: 100 }));
    srv.mood = ["lost"];
    const { saver } = open(srv);
    saver.change({ price: 300 });
    await wait(TAP_MS + 20);
    expect(srv.stored?.room.price).toBe(300);
    srv.elsewhere({ price: 200 });
    await wait(5_000);
    expect(saver.view()).toMatchObject({ state: "changed", room: { price: 300 }, theirs: { room: { price: 200 } } });
    expect(srv.stored?.room.price).toBe(200);
  });

  it("shows the other one when asked, and still keeps the rest of this one", async () => {
    const srv = server(at({ price: 100 }));
    const { saver } = open(srv);
    srv.elsewhere({ price: 200 });
    saver.change({ price: 300, notes: "Only here" });
    await wait(1_000);
    saver.useTheirs();
    await wait(1_000);
    expect(saver.view()).toMatchObject({ state: "saved", room: { price: 200, notes: "Only here" } });
    expect(srv.stored?.room).toMatchObject({ price: 200, notes: "Only here" });
  });

  it("takes a newer copy that came with the page, but never over something unsaved", async () => {
    const srv = server(at({ stage: "looking" }));
    const { saver } = open(srv);
    saver.offer(at({ stage: "won" }, 2));
    expect(saver.view().room.stage).toBe("looking");
    saver.offer(at({ stage: "sent" }, 4));
    expect(saver.view().room.stage).toBe("sent");
    saver.change({ price: 5 });
    saver.offer(at({ stage: "lost" }, 9));
    expect(saver.view().room).toMatchObject({ stage: "sent", price: 5 });
  });
});

describe("the server says no", () => {
  it("plan: says so, keeps the words, and saves once it is sorted out", async () => {
    const srv = server();
    srv.mood = ["plan"];
    const { saver } = open(srv);
    saver.change({ notes: "First" });
    await wait(1_000);
    expect(saver.view().state).toBe("plan");
    saver.change({ notes: "First, then more" }, TYPE_MS);
    await wait(120_000);
    expect(srv.got).toHaveLength(1);
    expect(saver.view()).toMatchObject({ state: "plan", room: { notes: "First, then more" } });
    expect(saver.unsaved()).toBe(true);
    saver.retry();
    await wait(1_000);
    expect(srv.stored?.room.notes).toBe("First, then more");
    expect(saver.view().state).toBe("saved");
  });

  it("signed out once is a hiccup: it asks again before it bothers anyone", async () => {
    const srv = server();
    srv.mood = ["signedOut"];
    const { saver, seen } = open(srv);
    saver.change({ notes: "First" });
    await wait(10_000);
    expect(seen).not.toContain("signedOut");
    expect(seen).not.toContain("failed");
    expect(srv.stored?.room.notes).toBe("First");
    // And the next hiccup, an hour later, is a first one again.
    await wait(3_600_000);
    srv.mood = ["signedOut"];
    saver.change({ notes: "First, more" });
    await wait(10_000);
    expect(seen).not.toContain("signedOut");
    expect(srv.stored?.room.notes).toBe("First, more");
  });

  it("signed out twice is signed out: it stops, keeps everything, and saves after they sign in", async () => {
    const srv = server();
    srv.delay = 2_000;
    srv.mood = ["signedOut", "signedOut", "signedOut"];
    const { saver } = open(srv);
    saver.change({ stage: "pricing" });
    await wait(TAP_MS + 10);
    saver.change({ notes: "Typed meanwhile" }, 5_000);
    await wait(120_000);
    expect(srv.got).toHaveLength(2);
    expect(saver.view()).toMatchObject({ state: "signedOut", room: { stage: "pricing", notes: "Typed meanwhile" } });
    // Pressed too early, still signed out: it says so at once.
    saver.retry();
    await wait(2_100);
    expect(srv.got).toHaveLength(3);
    expect(saver.view().state).toBe("signedOut");
    saver.retry();
    await wait(2_100);
    expect(srv.stored?.room).toMatchObject({ stage: "pricing", notes: "Typed meanwhile" });
    expect(saver.view().state).toBe("saved");
  });

  it("refused: says so and doesn't try again by itself", async () => {
    const srv = server();
    srv.mood = ["refused"];
    const { saver } = open(srv);
    saver.change({ stage: "sent" });
    await wait(120_000);
    expect(srv.got).toHaveLength(1);
    expect(saver.view().state).toBe("failed");
    saver.retry();
    await wait(1_000);
    expect(saver.view().state).toBe("saved");
  });
});

describe("one saver per member and tender", () => {
  const args = (owner: string, slug: string, srv: ReturnType<typeof server>, start: StoredRoom | null = null) => ({ owner, slug, start, items: ["insurance"], send: srv.send });

  it("in the browser, the Back button finds what was last written", async () => {
    inBrowser();
    const srv = server();
    const first = openSaver(args("u1", "roof", srv));
    first.change({ notes: "Written before leaving" });
    const back = openSaver(args("u1", "roof", srv));
    expect(back).toBe(first);
    expect(back.view().room.notes).toBe("Written before leaving");
    await wait(1_000);
    expect(takeListIsOld()).toBe(true);
    expect(takeListIsOld()).toBe(false);
  });

  it("tells the list when a room is saved, also after its page was left", async () => {
    inBrowser();
    const srv = server();
    const told = vi.fn(() => { takeListIsOld(); });
    const stop = onRoomSaved(told);
    openSaver(args("u1", "roof", srv)).change({ notes: "One" });
    await wait(1_000);
    expect(told).toHaveBeenCalledTimes(1);
    stop();
    openSaver(args("u1", "roof", srv)).change({ notes: "Two" });
    await wait(1_000);
    expect(told).toHaveBeenCalledTimes(1);
    expect(takeListIsOld()).toBe(true);
  });

  it("another member or another tender never sees it", () => {
    inBrowser();
    const srv = server();
    openSaver(args("u1", "roof", srv)).change({ notes: "Mine" });
    expect(openSaver(args("u2", "roof", srv)).view().room.notes).toBe("");
    expect(openSaver(args("u1", "paint", srv)).view().room.notes).toBe("");
  });

  it("on the server every request gets its own", () => {
    const srv = server();
    const savers: Saver[] = [openSaver(args("u1", "roof", srv)), openSaver(args("u1", "roof", srv))];
    expect(savers[0]).not.toBe(savers[1]);
  });

  it("looks after every room opened in the tab, also one whose page was left", async () => {
    inBrowser();
    const [roof, paint] = [server(), server()];
    paint.mood = Array<Mood>(20).fill("down");
    openSaver(args("u1", "roof", roof)).change({ notes: "Roof" }, 5_000);
    openSaver(args("u1", "paint", paint)).change({ notes: "Paint" }, 5_000);
    // Another app on the phone: everything goes out now.
    page.visibilityState = "hidden";
    page.dispatchEvent(new Event("visibilitychange"));
    page.visibilityState = "visible";
    page.dispatchEvent(new Event("visibilitychange"));
    await wait(100);
    expect([roof.stored?.room.notes, roof.got.length, paint.got.length]).toEqual(["Roof", 1, 1]);
    // Closing the tab asks first: the second room still isn't saved.
    const closing = () => {
      const e = new Event("beforeunload", { cancelable: true });
      tab.dispatchEvent(e);
      return e.defaultPrevented;
    };
    expect(closing()).toBe(true);
    await wait(100);
    paint.mood = [];
    tab.dispatchEvent(new Event("online"));
    await wait(100);
    expect(paint.stored?.room.notes).toBe("Paint");
    expect(closing()).toBe(false);
    openSaver(args("u1", "roof", roof)).change({ notes: "Roof, two" }, 5_000);
    tab.dispatchEvent(new Event("pagehide"));
    await wait(100);
    expect(roof.stored?.room.notes).toBe("Roof, two");
  });
});

describe("the request", () => {
  const save: Save = { owner: "u1", slug: "roof", rev: 4, by: "page-1", seq: 2, room: emptyRoom() };
  const answer = (status: number, body: unknown, headers: Record<string, string> = {}) => {
    const fetched = vi.fn(async () => new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers }));
    vi.stubGlobal("fetch", fetched);
    return fetched;
  };

  it("posts the room and outlives the page", async () => {
    const fetched = answer(200, { ok: true, rev: 5 });
    expect(await sendRoom(save)).toEqual({ kind: "saved", rev: 5 });
    const [url, init] = fetched.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/bid-room");
    expect(init).toMatchObject({ method: "POST", keepalive: true, headers: { "Content-Type": "application/json" } });
    expect(JSON.parse(init.body as string)).toEqual(save);
  });

  it.each([
    [409, { error: "changed", rev: 9, room: { ...emptyRoom(), stage: "sent" } }, { kind: "changed", stored: { rev: 9, room: { ...emptyRoom(), stage: "sent" } } }],
    [409, { error: "changed", rev: 9, room: "?" }, { kind: "later", after: undefined }],
    [401, { error: "sign_in_required" }, { kind: "signedOut" }], [403, { error: "plan_required" }, { kind: "plan" }], [403, { error: "forbidden" }, { kind: "refused" }],
    [400, {}, { kind: "refused" }], [404, {}, { kind: "refused" }], [413, {}, { kind: "refused" }],
    [503, { error: "try_again" }, { kind: "later", after: undefined }], [500, "<html>", { kind: "later", after: undefined }], [200, "<html>", { kind: "later", after: undefined }],
  ])("reads a %s", async (status, body, expected) => {
    answer(status, body);
    expect(await sendRoom(save)).toEqual(expected);
  });

  it("reads how long to wait, and no answer at all", async () => {
    answer(429, {}, { "Retry-After": "42" });
    expect(await sendRoom(save)).toEqual({ kind: "later", after: 42 });
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("offline"); }));
    expect(await sendRoom(save)).toEqual({ kind: "later" });
  });
});
