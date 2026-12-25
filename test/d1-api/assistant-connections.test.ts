import { createHmac } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ACCESS_LIVES, accountState, assistantUse, connectionIn, connectionOf, disconnect, dropConnection, listConnections, noteUse, openConnection, redeemCode, refreshKeys, weekOf, type Keys,
} from "@/lib/assistant/connections";
import type { D1Binding } from "@/lib/d1/contracts";
import { vpsDatabase } from "@/lib/d1/http-binding";
import { handleVpsD1Transport } from "../../workers/d1-api/vps-d1-transport";
import { binding, CHATGPT, CLAUDE, FREE, GOOGLE, newWorld, NEXT, PRO, proof, RIVAL, type World } from "./assistant-world";

/** The keys of the plugin for Claude and ChatGPT, against the live database's own tables. */
const MINUTE = 60_000, HOUR = 60 * MINUTE, DAY = 24 * HOUR;
const SECRET = "fixture-only sign-in secret, 32 characters and more";
/** Christmas Eve 2026, a Thursday, 11:00 in Toronto. */
const T0 = Date.parse("2026-12-24T16:00:00Z");

let w: World;
let db: D1Binding;
let auth: D1Binding;
let trips: string[];
let before: ((sql: string) => void) | null;

beforeAll(() => vi.stubEnv("PMRFP_CUSTOMER_AUTH_SESSION_SECRET", SECRET));
afterAll(() => vi.unstubAllEnvs());
beforeEach(() => {
  w = newWorld();
  trips = [];
  before = null;
  db = binding(w.app, (sql) => { trips.push(sql); before?.(sql); });
  auth = binding(w.auth);
});
afterEach(() => { w.app.close(); w.auth.close(); });

const rows = (user: string) => w.app.prepare("SELECT id,message FROM notifications WHERE user_id=? AND type='assistant_link' ORDER BY created_at").all(user) as { id: string; message: string }[];
const link = (user: string) => JSON.parse(rows(user)[0].message) as Record<string, unknown>;
const passwordOf = (user: string) => String(w.auth.prepare("SELECT max(updatedAt) AS at FROM account WHERE userId=? AND providerId='credential'").get(user)?.at ?? "none");

/** A member pressed Allow: the code, and what only the app knows. */
async function allow(user: string, app = CLAUDE, now = T0) {
  const { verifier, challenge } = proof();
  const code = await openConnection(db, { userId: user, app: app === CLAUDE ? "claude" : "chatgpt", ...app, challenge, stamp: passwordOf(user) }, now);
  return { code: code!, client: app.client, returnTo: app.returnTo, verifier };
}
async function connect(user: string, app = CLAUDE, now = T0): Promise<Keys> {
  return (await redeemCode(db, await allow(user, app, now), now))!;
}
const works = async (keys: Keys, now = T0) => (await connectionOf(db, keys.access, now))?.userId ?? null;
const refresh = (keys: Keys, now: number, client = CLAUDE.client) => refreshKeys(db, { refresh: keys.refresh, client }, now);
/** The member asked it something: a call with its keys, as every call through the gate does. */
async function ask(keys: Keys, now: number) {
  const c = await connectionOf(db, keys.access, now);
  if (c) await noteUse(db, c, true, now);
  return c;
}

describe("Allow, then the first keys", () => {
  it("a code becomes keys once, for the app that asked, at its own address, with its proof", async () => {
    const a = await allow(PRO);
    for (const wrong of [{ verifier: proof().verifier }, { client: CHATGPT.client }, { returnTo: "https://claude.ai/api/mcp/auth_callback2" }, { verifier: "short" }]) {
      expect(await redeemCode(db, { ...a, ...wrong }, T0 + 1000), JSON.stringify(wrong)).toBeNull();
    }
    // Somebody who only saw the code didn't burn it for the member.
    const keys = await redeemCode(db, a, T0 + 2000);
    expect(await works(keys!)).toBe(PRO);
  });

  it("a code brought twice, with everything right, ends the connection for both", async () => {
    const a = await allow(PRO);
    const keys = await redeemCode(db, a, T0);
    expect(await redeemCode(db, a, T0 + 1000)).toBeNull();
    expect(await works(keys!, T0 + 1000)).toBeNull();
    expect(rows(PRO)).toEqual([]);
  });

  it("a code lives a minute", async () => {
    const a = await allow(PRO);
    expect(await redeemCode(db, a, T0 + 59_000)).not.toBeNull();
    const b = await allow(PRO);
    expect(await redeemCode(db, b, T0 + 61_000)).toBeNull();
  });

  it("keeps no key and nothing made from one", async () => {
    const keys = await connect(PRO);
    const kept = JSON.stringify(w.app.prepare("SELECT * FROM notifications WHERE type='assistant_link'").all());
    for (const key of [keys.access, keys.refresh]) expect(kept).not.toContain(key.split(".").at(-1));
  });

  it("five at most, and the oldest makes room", async () => {
    // Their Bid Rooms and notices are in the same table. Those never make room.
    w.run("INSERT INTO notifications(id,user_id,type,title,message,created_at) VALUES('bid_room:1',?,'bid_room','A bid','{}','2026-01-01'),('notice',?,'application','A notice','Hello','2026-01-01')", PRO, PRO);
    const all: Keys[] = [];
    for (let n = 0; n < 6; n++) all.push(await connect(PRO, n % 2 ? CHATGPT : CLAUDE, T0 + n * MINUTE));
    expect(rows(PRO)).toHaveLength(5);
    expect(w.app.prepare("SELECT count(*) AS n FROM notifications WHERE user_id=? AND type<>'assistant_link'").get(PRO)?.n).toBe(2);
    expect(await Promise.all(all.map((k) => works(k, T0 + 6 * MINUTE)))).toEqual([null, PRO, PRO, PRO, PRO, PRO]);
  });

  it("the ones that are over make room before a working one does", async () => {
    const keys = await connect(PRO);
    // Allowed five times, and the app never came for its keys.
    for (let n = 1; n <= 5; n++) await allow(PRO, CLAUDE, T0 + n * 2 * MINUTE);
    expect(await works(keys, T0 + 12 * MINUTE)).toBe(PRO);
  });

  it("only for an active account", async () => {
    w.run("UPDATE users_profile SET status='suspended' WHERE id=?", PRO);
    expect((await allow(PRO)).code).toBeNull();
  });
});

describe("a key that isn't ours, or isn't for this", () => {
  it("is refused without asking the database", async () => {
    const { code, ...rest } = await allow(PRO);
    const keys = (await redeemCode(db, { code, ...rest }, T0))!;
    const other = await connect(RIVAL);
    const [head, id, turn, until, signed] = keys.access.split(".");
    const forged = [head, id, turn, until].join(".");
    trips = [];
    const bad = [
      "", "pmrfp_access", "Bearer x", keys.refresh, code, `${keys.access}x`, keys.access.slice(0, -1),
      // Another member's connection, a later turn, a longer life: all with the real signature.
      [head, other.access.split(".")[1], turn, until, signed].join("."),
      [head, id, "2", until, signed].join("."),
      [head, id, turn, String(Number(until) + 99_999), signed].join("."),
      ["pmrfp_access", id, turn, until, keys.refresh.split(".")[4]].join("."),
      // Signed with a guess, and with the sign-in secret itself.
      `${forged}.${createHmac("sha256", "secret").update(forged).digest("base64url")}`,
      `${forged}.${createHmac("sha256", SECRET).update(forged).digest("base64url")}`,
    ];
    for (const key of bad) expect(await connectionOf(db, key, T0), key).toBeNull();
    // An access key is no refresh key and no code, and the other way round.
    expect(await refreshKeys(db, { refresh: keys.access, client: CLAUDE.client }, T0)).toBeNull();
    expect(await refreshKeys(db, { refresh: code, client: CLAUDE.client }, T0)).toBeNull();
    expect(await redeemCode(db, { code: keys.access, ...rest }, T0)).toBeNull();
    expect(await redeemCode(db, { code: keys.refresh, ...rest }, T0)).toBeNull();
    expect(trips).toEqual([]);
    expect(await works(keys)).toBe(PRO);
  });

  it("which connection a code or a refresh key is about is known before the database is asked, for our own keys only", async () => {
    const waiting = await allow(PRO);
    const keys = await connect(PRO);
    trips = [];
    const [code, key] = [connectionIn("code", waiting.code, T0), connectionIn("refresh", keys.refresh, T0)];
    expect([code, key]).toEqual([waiting.code.split(".")[1], keys.refresh.split(".")[1]]);
    for (const made of [`${keys.refresh}x`, keys.access, "", "pmrfp_refresh.x"]) expect(connectionIn("refresh", made, T0), made).toBeNull();
    expect(connectionIn("code", waiting.code, T0 + 2 * MINUTE)).toBeNull();
    expect(trips).toEqual([]);
  });

  it("works nowhere when the server has no sign-in secret, and that is an outage", async () => {
    const keys = await connect(PRO);
    vi.stubEnv("PMRFP_CUSTOMER_AUTH_SESSION_SECRET", "");
    await expect(connectionOf(db, keys.access, T0)).rejects.toMatchObject({ status: 503 });
    vi.stubEnv("PMRFP_CUSTOMER_AUTH_SESSION_SECRET", SECRET);
    expect(await works(keys)).toBe(PRO);
  });

  it("never opens another kind of row", async () => {
    const keys = await connect(PRO);
    w.run("UPDATE notifications SET type='bid_room' WHERE type='assistant_link'");
    expect(await works(keys)).toBeNull();
    expect(await refresh(keys, T0)).toBeNull();
  });
});

describe("staying connected", () => {
  it("an access key ends after an hour, and a refresh key gives the next ones", async () => {
    const keys = await connect(PRO);
    expect(await works(keys, T0 + ACCESS_LIVES - 1000)).toBe(PRO);
    expect(await works(keys, T0 + ACCESS_LIVES + 1000)).toBeNull();
    const next = (await refresh(keys, T0 + 2 * HOUR))!;
    expect(await works(next, T0 + 2 * HOUR)).toBe(PRO);
    expect(next.refresh).not.toBe(keys.refresh);
  });

  it("only for the app it was given to", async () => {
    const keys = await connect(PRO);
    expect(await refresh(keys, T0 + HOUR, CHATGPT.client)).toBeNull();
    expect(await refresh(keys, T0 + HOUR)).not.toBeNull();
  });

  it("two refreshes at the same moment both get working keys", async () => {
    const keys = await connect(PRO);
    await ask(keys, T0);
    const [a, b] = await Promise.all([refresh(keys, T0 + HOUR), refresh(keys, T0 + HOUR)]);
    expect([await works(a!, T0 + HOUR), await works(b!, T0 + HOUR)]).toEqual([PRO, PRO]);
    expect(a!.refresh).toBe(b!.refresh);
  });

  it("an answer that never arrived disconnects nobody: the same key works again the next day", async () => {
    const keys = await connect(PRO);
    await ask(keys, T0);
    await refresh(keys, T0 + HOUR); // lost on its way
    const again = (await refresh(keys, T0 + DAY))!;
    expect(await works(again, T0 + DAY)).toBe(PRO);
    // And the ones after that still turn over.
    await ask(again, T0 + DAY);
    expect(await works((await refresh(again, T0 + 2 * DAY))!, T0 + 2 * DAY)).toBe(PRO);
  });

  it("a slow call that ends during a refresh doesn't count as the first use of the new keys", async () => {
    const keys = await connect(PRO);
    const slow = (await connectionOf(db, keys.access, T0))!;
    await refresh(keys, T0 + 1000); // its answer got lost
    await noteUse(db, slow, true, T0 + 2000);
    expect(await refresh(keys, T0 + DAY)).not.toBeNull();
  });

  it("nor does another conversation that still has the old key: the lost answer can be asked for again", async () => {
    const keys = await connect(PRO);
    await ask(keys, T0);
    await refresh(keys, T0 + 30 * MINUTE); // its answer got lost
    expect((await ask(keys, T0 + 31 * MINUTE))?.firstUse).toBe(false);
    expect(await works((await refresh(keys, T0 + 40 * MINUTE))!, T0 + 40 * MINUTE)).toBe(PRO);
  });

  it("an old refresh key, tried after the new ones are in use, ends the connection for whoever holds it", async () => {
    const stolen = await connect(PRO);
    await ask(stolen, T0);
    const theirs = (await refresh(stolen, T0 + HOUR))!;
    await ask(theirs, T0 + HOUR);
    expect(await refresh(stolen, T0 + HOUR + 2 * MINUTE)).toBeNull();
    expect(await works(theirs, T0 + HOUR + 2 * MINUTE)).toBeNull();
    expect(await refresh(theirs, T0 + HOUR + 2 * MINUTE)).toBeNull();
    expect(rows(PRO)).toEqual([]);
  });

  it("an access key works its whole hour, also when another conversation renewed the keys meanwhile, and not a second longer", async () => {
    const keys = [await connect(PRO)];
    for (const n of [1, 2]) {
      await ask(keys[n - 1], T0 + (n - 1) * 10 * MINUTE);
      keys.push((await refresh(keys[n - 1], T0 + n * 10 * MINUTE))!);
    }
    await ask(keys[2], T0 + 20 * MINUTE);
    const at = (minutes: number) => Promise.all(keys.map((k) => works(k, T0 + minutes * MINUTE)));
    expect([await at(59), await at(61), await at(71), await at(81)]).toEqual([[PRO, PRO, PRO], [null, PRO, PRO], [null, null, PRO], [null, null, null]]);
  });

  it("sixty days unused is over", async () => {
    const keys = await connect(PRO);
    expect(await refresh(keys, T0 + 59 * DAY)).not.toBeNull();
    const unused = await connect(RIVAL);
    expect(await refresh(unused, T0 + 61 * DAY)).toBeNull();
  });

  it("a year after Allow it is over, however much it is used", async () => {
    let keys = await connect(PRO);
    let at = T0;
    for (; at + 50 * DAY < T0 + 365 * DAY; ) {
      at += 50 * DAY;
      keys = (await refresh(keys, at))!;
      await ask(keys, at);
    }
    // The last refresh was less than sixty days ago, and still.
    expect(await refresh(keys, T0 + 365 * DAY + MINUTE)).toBeNull();
    const late = (await refresh(keys, T0 + 365 * DAY - MINUTE))!;
    expect(await works(late, T0 + 365 * DAY - 1000)).toBe(PRO);
    expect(await works(late, T0 + 365 * DAY + 1000)).toBeNull();
  });
});

describe("ending it", () => {
  it("Disconnect ends every key of a connection at once, the older ones too", async () => {
    const older = await connect(PRO);
    const newer = (await refresh(older, T0 + MINUTE))!;
    expect([await works(older, T0 + MINUTE), await works(newer, T0 + MINUTE)]).toEqual([PRO, PRO]);
    expect(await disconnect(db, PRO, newer.access.split(".")[1])).toBe(true);
    expect([await works(older, T0 + MINUTE), await works(newer, T0 + MINUTE), await refresh(older, T0 + MINUTE), await refresh(newer, T0 + MINUTE)]).toEqual([null, null, null, null]);
  });

  it("Disconnect ends the member's own at once, and nobody else's", async () => {
    const mine = await connect(PRO);
    const phone = await connect(PRO, CHATGPT);
    const waiting = await allow(PRO);
    const id = mine.access.split(".")[1];
    await disconnect(db, RIVAL, id);
    expect(await works(mine)).toBe(PRO);
    expect(await disconnect(db, PRO, id)).toBe(true);
    expect(await works(mine)).toBeNull();
    expect(await refresh(mine, T0)).toBeNull();
    expect(await works(phone)).toBe(PRO);
    // Also one that was allowed and hasn't fetched its keys.
    await disconnect(db, PRO, waiting.code.split(".")[1]);
    expect(await redeemCode(db, waiting, T0)).toBeNull();
  });

  it("goes with the account", async () => {
    const keys = await connect(PRO);
    w.run("DELETE FROM organization_members WHERE user_id=?", PRO);
    w.run("DELETE FROM users_profile WHERE id=?", PRO);
    expect(await works(keys)).toBeNull();
  });

  it("we can cut every connection of one app, by its date", async () => {
    // Allowed an hour before the date: both keys are a minute old, and dead.
    const at = Date.parse("2026-12-23T23:00:00Z");
    const old = await connect(PRO, CLAUDE, at);
    expect([await works(old, at + MINUTE), await refresh(old, at + MINUTE)]).toEqual([null, null]);
    expect(await works(await connect(PRO))).toBe(PRO);
  });
});

describe("the account behind it", () => {
  const stamp = async (user: string, now = T0) => (await accountState(auth, user, now))?.stamp ?? null;

  it("a new password gives another stamp, and so does the first one of a Google member", async () => {
    const was = await stamp(PRO);
    expect(was).toBe(passwordOf(PRO));
    w.auth.prepare("UPDATE account SET password='other',updatedAt='2026-12-24T17:00:00.000Z' WHERE userId=?").run(PRO);
    expect(await stamp(PRO)).not.toBe(was);

    expect(await stamp(GOOGLE)).toBe("none");
    // Signing in with Google again changes that row, and must not end anything.
    w.auth.prepare("UPDATE account SET updatedAt='2026-12-24T17:00:00.000Z' WHERE userId=?").run(GOOGLE);
    expect(await stamp(GOOGLE)).toBe("none");
    w.auth.prepare("INSERT INTO account(id,accountId,providerId,userId,password,createdAt,updatedAt) VALUES('first',?,'credential',?,'hash','2026-12-24','2026-12-24T18:00:00.000Z')").run(GOOGLE, GOOGLE);
    expect(await stamp(GOOGLE)).not.toBe("none");
  });

  it("banned, unconfirmed or gone is nobody", async () => {
    w.auth.prepare("UPDATE user SET banned=1 WHERE id=?").run(PRO);
    expect(await stamp(PRO)).toBeNull();
    w.auth.prepare("UPDATE user SET banExpires='2026-12-24T17:00:00.000Z' WHERE id=?").run(PRO);
    expect([await stamp(PRO), await stamp(PRO, T0 + 2 * HOUR)]).toEqual([null, passwordOf(PRO)]);
    w.auth.prepare("UPDATE user SET emailVerified=0 WHERE id=?").run(RIVAL);
    expect(await stamp(RIVAL)).toBeNull();
    expect(await stamp("00000000-0000-4000-8000-000000009999")).toBeNull();
  });
});

describe("an outage is never a dead key", () => {
  it("says 503, changes nothing, and the keys work afterwards", async () => {
    const waiting = await allow(PRO);
    const keys = await connect(RIVAL);
    const kept = JSON.stringify(w.app.prepare("SELECT * FROM notifications ORDER BY id").all());
    w.run("DELETE FROM _customer_app_authority");
    w.auth.exec("DELETE FROM _auth_native_authority");
    await expect(connectionOf(db, keys.access, T0)).rejects.toMatchObject({ status: 503 });
    await expect(refresh(keys, T0)).rejects.toMatchObject({ status: 503 });
    await expect(redeemCode(db, waiting, T0)).rejects.toMatchObject({ status: 503 });
    await expect(accountState(auth, RIVAL, T0)).rejects.toMatchObject({ status: 503 });
    await dropConnection(db, keys.access.split(".")[1]);
    // Disconnect never says "done" over a connection that is still there.
    expect(await disconnect(db, RIVAL, keys.access.split(".")[1])).toBe(false);
    expect(JSON.stringify(w.app.prepare("SELECT * FROM notifications ORDER BY id").all())).toBe(kept);
    w.run("INSERT INTO _customer_app_authority VALUES(1,'native-v1')");
    w.auth.exec("INSERT INTO _auth_native_authority VALUES(1,'native-v1')");
    expect(await works(keys)).toBe(RIVAL);
    expect(await redeemCode(db, waiting, T0)).not.toBeNull();
  });
});

describe("what Settings and the count say", () => {
  it("lists the member's own working ones, newest first", async () => {
    await connect(PRO);
    const chat = await connect(PRO, CHATGPT, T0 + DAY);
    await ask((await refresh(chat, T0 + 2 * DAY, CHATGPT.client))!, T0 + 2 * DAY);
    await allow(PRO, CLAUDE, T0 + 2 * DAY); // never finished
    await connect(RIVAL);
    const mine = await listConnections(db, auth, PRO, T0 + 2 * DAY);
    expect(mine.map(({ app, since, lastUsed }) => [app, since, lastUsed])).toEqual([["chatgpt", "2026-12-25", "2026-12-26"], ["claude", "2026-12-24", null]]);
    expect(mine[0].id).toBe(chat.access.split(".")[1]);
    // Another password: none of them works, so none is listed.
    w.auth.prepare("UPDATE account SET updatedAt='2026-12-27T00:00:00.000Z' WHERE userId=?").run(PRO);
    expect(await listConnections(db, auth, PRO, T0 + 2 * DAY)).toEqual([]);
  });

  it("writes one small note a day, never one per call", async () => {
    const keys = await connect(PRO);
    trips = [];
    for (let n = 0; n < 5; n++) await ask(keys, T0 + n * 1000);
    expect(trips.filter((sql) => sql.startsWith("UPDATE"))).toHaveLength(1);
    expect(link(PRO)).toMatchObject({ lastDay: "2026-12-24", weeks: { "2026-12-21": 1 }, turnUsed: T0 });
    await ask(keys, T0 + 30 * MINUTE);
    expect(link(PRO).turnUsed).toBe(T0);
  });

  it("an app that only says hello, which it also does by itself, wasn't used by anybody", async () => {
    const keys = await connect(PRO);
    await noteUse(db, (await connectionOf(db, keys.access, T0))!, false, T0);
    expect(link(PRO)).toMatchObject({ lastDay: null, weeks: {}, turnUsed: T0 });
    expect((await listConnections(db, auth, PRO, T0))[0].lastUsed).toBeNull();
    await ask(keys, T0 + MINUTE);
    expect(link(PRO)).toMatchObject({ lastDay: "2026-12-24", weeks: { "2026-12-21": 1 }, turnUsed: T0 });
  });

  it("counts members by week, and who came back in three of four", async () => {
    let keys = await connect(PRO);
    const other = await connect(PRO, CHATGPT);
    const rival = await connect(RIVAL);
    await ask(rival, T0);
    await ask(other, T0);
    for (const week of [0, 1, 3]) {
      const at = T0 + week * 7 * DAY;
      if (week) keys = (await refresh(keys, at))!;
      await ask(keys, at);
    }
    await allow(FREE, CLAUDE, T0 + 21 * DAY);
    expect(await assistantUse(db, T0 + 21 * DAY)).toEqual({
      members: 2,
      weeks: [{ week: "2026-12-21", members: 2 }, { week: "2026-12-28", members: 1 }, { week: "2027-01-04", members: 0 }, { week: "2027-01-11", members: 1 }],
      regulars: 1,
    });
  });

  it("a week starts on Monday", () => {
    expect(["2026-12-20", "2026-12-21", "2026-12-24", "2026-12-27", "2026-12-28"].map(weekOf)).toEqual(["2026-12-14", "2026-12-21", "2026-12-21", "2026-12-21", "2026-12-28"]);
  });
});

/** Everything the plugin ever asks about connections, once. */
async function everything() {
  const keys = await connect(PRO);
  await ask(keys, T0);
  await refresh(keys, T0 + HOUR);
  await redeemCode(db, await allow(PRO), T0);
  await listConnections(db, auth, PRO, T0);
  const count = await assistantUse(db, T0);
  await disconnect(db, PRO, keys.access.split(".")[1]);
  await dropConnection(db, keys.access.split(".")[1]);
  return count;
}

it("the live database's own door takes every one of these statements", async () => {
  const key = "a".repeat(64), ip = "192.0.2.1";
  const env = { AUTH_DB: auth, APP_DB: binding(w.app, (sql) => void trips.push(sql)), VPS_D1_KEY: key, VPS_IP: ip, MODE: "serving" as const };
  const answers: number[] = [];
  const throughTheDoor = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    request.headers.set("cf-connecting-ip", ip);
    const answer = await handleVpsD1Transport(request, env);
    answers.push(answer.status);
    return answer;
  }) as typeof fetch;
  db = vpsDatabase("app", { PMRFP_VPS_D1_TRANSPORT_KEY: key }, throughTheDoor);
  auth = vpsDatabase("auth", { PMRFP_VPS_D1_TRANSPORT_KEY: key }, throughTheDoor);
  expect((await everything()).members).toBe(1);
  expect(answers.length).toBeGreaterThan(10);
  expect(new Set(answers)).toEqual(new Set([200]));
});

it("every read finds its rows by an index, never by reading the whole table", async () => {
  await everything();
  const statements = [...new Set(trips.flatMap((t) => t.split(NEXT)).filter((sql) => /notifications/.test(sql)))];
  expect(statements.length).toBeGreaterThan(8);
  for (const sql of statements) {
    const holes = (sql.match(/\?/g) ?? []).map(() => null);
    const plan = w.app.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...holes).map((r) => String(r.detail)).join(" | ");
    expect(plan, sql).not.toMatch(/SCAN (n|notifications)\b/);
  }
});
