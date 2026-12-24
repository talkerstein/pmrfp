import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { emptyRoom, sameRoom, type Room, type StoredRoom } from "@/lib/bid-room/model";
import {
  LONGEST_MS, RETRY_MS, TAP_MS, TYPE_MS, createSaver, forgetSavers, openSaver, sendRoom, takeListIsOld,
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

/** Keeps one room by the rules of the real store (lib/bid-room/store saveRoom). */
function server(start: StoredRoom | null = null) {
  const s = {
    stored: start,
    mood: [] as Mood[],
    got: [] as Save[],
    delay: 10,
    most: 0,
    elsewhere(patch: Partial<Room>) {
      s.stored = { room: { ...(s.stored?.room ?? emptyRoom()), ...patch }, rev: (s.stored?.rev ?? 0) + 1 };
    },
    send: (async (save) => {
      s.got.push(structuredClone(save));
      air++;
      s.most = Math.max(s.most, air);
      await new Promise((r) => setTimeout(r, s.delay));
      air--;
      const mood = s.mood.shift() ?? "ok";
      if (mood === "down") return { kind: "later" };
      if (mood === "signedOut" || mood === "plan" || mood === "refused") return { kind: mood };
      const answer = keep(save);
      return mood === "lost" ? { kind: "later" } : answer;
    }) as SendRoom,
  };
  let air = 0;
  const keep = (save: Save): SaveAnswer => {
    const rev = s.stored?.rev ?? 0;
    if (save.rev === rev) {
      s.stored = { room: save.room, rev: rev + 1 };
      return { kind: "saved", rev: rev + 1 };
    }
    if (!s.stored) return { kind: "refused" };
    return sameRoom(s.stored.room, save.room) ? { kind: "saved", rev } : { kind: "changed", stored: structuredClone(s.stored) };
  };
  return s;
}

const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const open = (srv: ReturnType<typeof server>, items: string[] = ["insurance", "bonding"]) => {
  const saver = createSaver({ slug: "roof", start: srv.stored, items, send: srv.send });
  const seen: SaveState[] = [];
  saver.subscribe(() => seen.push(saver.view().state));
  return { saver, seen };
};
const at = (over: Partial<Room>, rev = 3): StoredRoom => ({ room: { ...emptyRoom(), ...over }, rev });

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
    expect(srv.got[0]).toMatchObject({ slug: "roof", rev: 0, room: { ticks: ["insurance"], done: 1, total: 2 } });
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
    expect(srv.got.map((g) => g.rev)).toEqual([0, 1]);
    expect(srv.stored?.room).toMatchObject({ stage: "pricing", price: 500, decision: "go" });
    expect(saver.view().state).toBe("saved");
  });

  it("sends what is waiting at once when the member leaves the page", async () => {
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
    const saver = createSaver({ slug: "roof", start: null, items: [], send: async (save) => {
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
    expect(srv.stored?.rev).toBe(1);
    expect(seen).not.toContain("changed");
    expect(saver.view().state).toBe("saved");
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
    await wait(120_000);
    expect(srv.got).toHaveLength(1);
    expect(srv.stored?.room.price).toBe(200);
    saver.keepMine();
    await wait(1_000);
    expect(srv.stored?.room).toMatchObject({ price: 300, stage: "sent", notes: "Still typing" });
    expect(saver.view()).toMatchObject({ state: "saved", theirs: null });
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
  it.each(["signedOut", "plan"] as const)("%s: says so, keeps the words, and saves once it is sorted out", async (mood) => {
    const srv = server();
    srv.mood = [mood];
    const { saver } = open(srv);
    saver.change({ notes: "First" });
    await wait(1_000);
    expect(saver.view().state).toBe(mood);
    saver.change({ notes: "First, then more" }, TYPE_MS);
    await wait(120_000);
    expect(srv.got).toHaveLength(1);
    expect(saver.view()).toMatchObject({ state: mood, room: { notes: "First, then more" } });
    expect(saver.unsaved()).toBe(true);
    saver.retry();
    await wait(1_000);
    expect(srv.stored?.room.notes).toBe("First, then more");
    expect(saver.view().state).toBe("saved");
  });

  it("sends nothing more after a no, not even what was typed while the save was in the air", async () => {
    const srv = server();
    srv.delay = 2_000;
    srv.mood = ["signedOut"];
    const { saver } = open(srv);
    saver.change({ stage: "pricing" });
    await wait(TAP_MS + 10);
    saver.change({ notes: "Typed meanwhile" }, 5_000);
    await wait(60_000);
    expect(srv.got).toHaveLength(1);
    expect(saver.view()).toMatchObject({ state: "signedOut", room: { stage: "pricing", notes: "Typed meanwhile" } });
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
    vi.stubGlobal("window", {});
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

  it("another member or another tender never sees it", () => {
    vi.stubGlobal("window", {});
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
});

describe("the request", () => {
  const save = { slug: "roof", rev: 4, room: emptyRoom() };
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
