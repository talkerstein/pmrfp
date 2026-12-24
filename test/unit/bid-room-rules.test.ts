import { describe, expect, it } from "vitest";
import { ITEM_IDS, checklistFor, onProfile, signsFor, type SignInput } from "@/lib/bid-room/build";
import { closingCalendar } from "@/lib/bid-room/calendar";
import {
  LIMITS, MAX_SAVE_BYTES, emptyRoom, groupOf, mergeRooms, parseRoom, pricePosition, progressOf, readPrice, readRoom, writeRoom,
  type OwnItem, type Room,
} from "@/lib/bid-room/model";
import type { BidCheck } from "@/lib/bid-check/schema";
import { prepareFor } from "@/lib/rfp-detail/prepare";
import bidRoom from "@/i18n/messages/bidRoom";

const room = (over: Partial<Room> = {}): Room => ({ ...emptyRoom(), ...over });
const own = (id: string, over: Partial<OwnItem> = {}): OwnItem => ({ id, text: `Line ${id}`, done: false, ...over });
const silent = { status: "unknown" as const, detail: "" };
const check = (over: Partial<BidCheck> = {}): BidCheck => ({
  plainSummary: "", siteVisit: silent, bonding: silent, insurance: silent, securityClearance: silent,
  licences: [], experience: "", setAside: "", submission: "", watchOuts: [], ...over,
});

describe("a room as the browser sends it", () => {
  const full = room({
    stage: "pricing", decision: "go", ticks: ["insurance", "bonding"], own: [own("a", { done: true }), own("b")], price: 188_500, notes: "Called Dave.\nRoof is soft.", done: 3, total: 9,
  });

  it("is kept as it is", () => {
    expect(parseRoom(JSON.parse(JSON.stringify(full)))).toEqual(full);
    expect(parseRoom(room())).toEqual(room());
  });

  it.each([
    ["no room", null], ["a list", []], ["an unknown stage", { ...full, stage: "maybe" }], ["an unknown decision", { ...full, decision: "later" }],
    ["ticks that aren't a list", { ...full, ticks: "insurance" }], ["a tick that isn't an id", { ...full, ticks: ["<b>"] }],
    ["too many ticks", { ...full, ticks: Array.from({ length: LIMITS.ticks + 1 }, (_, i) => `t${"x".repeat(i % 30)}`) }],
    ["two lines with one id", { ...full, own: [own("a"), own("a")] }], ["an empty line", { ...full, own: [own("a", { text: "  " })] }],
    ["a line that is too long", { ...full, own: [own("a", { text: "x".repeat(LIMITS.ownText + 1) })] }],
    ["too many lines", { ...full, own: Array.from({ length: LIMITS.own + 1 }, (_, i) => own(`a${i}`)) }],
    ["notes that are too long", { ...full, notes: "x".repeat(LIMITS.notes + 1) }], ["notes that aren't text", { ...full, notes: 5 }],
    ["a price of nothing", { ...full, price: 0 }], ["a negative price", { ...full, price: -1 }], ["a price as text", { ...full, price: "100" }],
    ["a price past the limit", { ...full, price: LIMITS.price + 1 }],
  ])("is refused with %s, never half kept", (_, sent) => {
    expect(parseRoom(sent)).toBeNull();
  });

  it("is cleaned of what can't be seen", () => {
    const got = parseRoom({ ...full, notes: "a\r\nb\u0000c\tc", own: [own("a", { text: " two \n  words " })], price: 12.345, ticks: ["insurance", "insurance"], done: 99, total: 4 });
    expect(got).toMatchObject({ notes: "a\nbc\tc", price: 12.35, ticks: ["insurance"], done: 4, total: 4 });
    expect(got?.own[0].text).toBe("two words");
  });

  it("fits in one save, however full it is", () => {
    // Half of an emoji is the widest thing JSON can hold: six bytes for one character.
    const worst = room({
      notes: "\ud800".repeat(LIMITS.notes), own: Array.from({ length: LIMITS.own }, (_, i) => own(`${"a".repeat(36)}${i}`, { text: "\ud800".repeat(LIMITS.ownText) })),
      ticks: [...ITEM_IDS], price: LIMITS.price, done: 80, total: 80,
    });
    expect(parseRoom(worst)).not.toBeNull();
    const id = "00000000-0000-4000-8000-000000000000";
    const body = JSON.stringify({ owner: id, slug: "a".repeat(201), rev: 1_000_000_000, by: id, seq: 1_000_000_000, room: worst });
    expect(new TextEncoder().encode(body).length).toBeLessThan(MAX_SAVE_BYTES);
  });

  it("comes back from the database as it went in, and a broken row is no room at all", () => {
    const stamp = { rev: 7, by: "page-1", seq: 3 };
    expect(readRoom(writeRoom(full, stamp))).toEqual({ room: full, rev: 7 });
    expect(JSON.parse(writeRoom(full, stamp))).toMatchObject({ v: 1, rev: 7, by: "page-1", seq: 3, stage: "pricing" });
    for (const bad of [null, undefined, "", "not json", "[]", "{}", writeRoom(full, { ...stamp, rev: 0 }), JSON.stringify({ ...full, rev: 2, stage: "?" })]) expect(readRoom(bad)).toBeNull();
  });
});

describe("two screens, one bid", () => {
  const base = room({ stage: "looking", ticks: ["insurance"], own: [own("a"), own("b")], notes: "Monday: called." });
  const both = (mine: Partial<Room>, theirs: Partial<Room>, prefer: "mine" | "theirs" = "mine") => mergeRooms(base, { ...base, ...mine }, { ...base, ...theirs }, prefer);

  it("keeps what only one of them touched, from whichever it was", () => {
    const { room: r, clash } = both({ stage: "pricing", price: 900 }, { decision: "go", notes: "Monday: called. No answer." });
    expect(clash).toBe(false);
    expect(r).toMatchObject({ stage: "pricing", price: 900, decision: "go", notes: "Monday: called. No answer." });
  });

  it("adds up the ticks, and an untick stays off", () => {
    expect(both({ ticks: ["insurance", "bonding"] }, { ticks: ["insurance", "safety"] }).room.ticks.sort()).toEqual(["bonding", "insurance", "safety"]);
    expect(both({ ticks: [] }, { ticks: ["insurance", "safety"] }).room.ticks).toEqual(["safety"]);
    expect(both({ ticks: ["insurance", "safety"] }, { ticks: [] }).room.ticks).toEqual(["safety"]);
  });

  it("keeps lines from both, a tick from either, and a removed line removed", () => {
    const { room: r, clash } = both({ own: [own("a", { done: true }), own("b"), own("m")] }, { own: [own("a"), own("t")] });
    expect(clash).toBe(false);
    expect(r.own.map((o) => [o.id, o.done])).toEqual([["a", true], ["m", false], ["t", false]]);
    expect(both({}, { own: [own("a", { done: true }), own("b")] }).room.own[0].done).toBe(true);
  });

  it("puts one set of notes under the other when both added a line", () => {
    const { room: r, clash } = both({ notes: "Monday: called.\nMine." }, { notes: "Monday: called.\nTheirs." });
    expect(clash).toBe(false);
    expect(r.notes).toBe("Monday: called.\nTheirs.\nMine.");
  });

  it.each([
    ["a line carried on here, a new line there", "Ace: $500", "Ace: $5000, no tax", "Ace: $500\nCall Bob", "Call Bob\nAce: $5000, no tax"],
    ["the same, further down", "Roof\nAce: $500", "Roof\nAce: $5000", "Roof\nAce: $500\n\nCall Bob\n", "Roof\nCall Bob\nAce: $5000"],
    ["a new line here, a line carried on there", "Ace: $500", "Ace: $500\nCall Bob", "Ace: $5000", "Ace: $5000\nCall Bob"],
    ["both from nothing", "", "Mine", "Theirs", "Theirs\nMine"],
    ["both on an empty line", "Roof\n", "Roof\nMine", "Roof\nTheirs", "Roof\nTheirs\nMine"],
    ["a fresh line just begun here", "Roof", "Roof\n", "Roof\nCall Bob", "Roof\nCall Bob\n"],
    ["only a space there", "Ace", "Ace: $500", "Ace ", "Ace: $500"],
    ["theirs, and then more", "Roof", "Roof\nCall Bob\nMine", "Roof\nCall Bob", "Roof\nCall Bob\nMine"],
    ["the same on both", "Roof", "Roof\nCall Bob", "Roof\nCall Bob", "Roof\nCall Bob"],
  ])("never cuts a line of the notes in two: %s", (_, was, mine, theirs, want) => {
    const { room: r, clash } = mergeRooms(room({ notes: was }), room({ notes: mine }), room({ notes: theirs }), "mine");
    expect([clash, r.notes]).toEqual([false, want]);
  });

  it("asks when both carried on the same line", () => {
    for (const [mine, theirs] of [["Ace: $500", "Ace: $550"], ["Ace: $50", "Ace: $500"], ["Ace: $500", "Ace: $50"], ["Ace: $5 ", "Ace: $50"]]) {
      expect(mergeRooms(room({ notes: "Ace: $5" }), room({ notes: mine }), room({ notes: theirs }), "mine").clash).toBe(true);
    }
  });

  it("whatever both add, every line is somebody's whole line and none is missing", () => {
    // The same made-up notes on every run.
    let seed = 7;
    const n = (max: number) => (seed = (seed * 48271) % 2147483647) % max;
    let word = 0;
    const some = () => ["", " ", "\n", `w${++word}`, `\nw${++word}`, `\n\nw${++word} x\nw${++word}`, ` w${++word}\nw${++word}\n`][n(7)];
    const lines = (s: string) => s.split("\n").map((l) => l.trim()).filter(Boolean);
    let joined = 0;
    for (let i = 0; i < 5_000; i++) {
      const was = some() + some();
      const [mine, theirs] = [was + some() + some(), was + some() + some()];
      const { room: r, clash } = mergeRooms(room({ notes: was }), room({ notes: mine }), room({ notes: theirs }), "mine");
      if (clash) continue;
      const [got, m, t] = [lines(r.notes), lines(mine), lines(theirs)];
      if (mine !== was && theirs !== was) joined++;
      // The line the old notes end in may have been carried on: then only the longer one stays.
      const carriedOn = lines(was).at(-1);
      expect(got.filter((l) => !m.includes(l) && !t.includes(l)), JSON.stringify([was, mine, theirs, r.notes])).toEqual([]);
      expect([...m, ...t].filter((l) => l !== carriedOn && !got.includes(l)), JSON.stringify([was, mine, theirs, r.notes])).toEqual([]);
      // And what they type next goes on their own last line.
      if (m.length && mine !== was) expect(r.notes.slice(r.notes.lastIndexOf("\n") + 1).trim(), JSON.stringify([was, mine, theirs, r.notes])).toBe(mine.slice(mine.lastIndexOf("\n") + 1).trim());
    }
    expect(joined).toBeGreaterThan(1_000);
  });

  it("asks when both changed the same thing, and then only that thing follows the answer", () => {
    const mine = { price: 100, ticks: ["insurance", "bonding"] };
    const theirs = { price: 200, stage: "sent" as const };
    const kept = both(mine, theirs, "mine");
    const taken = both(mine, theirs, "theirs");
    expect([kept.clash, taken.clash]).toEqual([true, true]);
    expect(kept.room).toMatchObject({ price: 100, stage: "sent" });
    expect(taken.room).toMatchObject({ price: 200, stage: "sent" });
    expect(taken.room.ticks).toContain("bonding");
    expect(both({ price: 100 }, { price: 100 }).clash).toBe(false);
  });

  it("asks rather than undo a line the other one deleted from the notes", () => {
    expect(both({ notes: "Monday: called. Tuesday: went." }, { notes: "Monday" }).clash).toBe(true);
    expect(both({ notes: "Rewritten" }, { notes: "Monday: called. More." }).clash).toBe(true);
  });

  it("asks when the two together don't fit", () => {
    const half = (c: string, less = 0) => `${base.notes}\n${c.repeat(LIMITS.notes / 2 - less)}`;
    expect(both({ notes: half("a", 10) }, { notes: half("b", 10) })).toMatchObject({ clash: false, room: { notes: `${half("b", 10)}\n${"a".repeat(LIMITS.notes / 2 - 10)}` } });
    expect(both({ notes: half("a") }, { notes: half("b") }).clash).toBe(true);
    const many = (p: string) => [own("a"), own("b"), ...Array.from({ length: LIMITS.own - 3 }, (_, i) => own(`${p}${i}`))];
    const full = both({ own: many("m") }, { own: many("t") });
    expect(full.clash).toBe(true);
    expect(full.room.own.length).toBeLessThanOrEqual(LIMITS.own);
  });
});

describe("where a bid sits, and how far along it is", () => {
  it.each([
    [null, false, "working"], [null, true, "finished"],
    [{ stage: "pricing", decision: "go" }, false, "working"], [{ stage: "pricing", decision: "go" }, true, "finished"],
    [{ stage: "looking", decision: "pass" }, false, "finished"],
    [{ stage: "sent", decision: "go" }, false, "waiting"], [{ stage: "sent", decision: null }, true, "waiting"],
    [{ stage: "won", decision: null }, true, "finished"], [{ stage: "lost", decision: null }, false, "finished"],
  ] as const)("%j, closed %s: %s", (r, closed, group) => {
    expect(groupOf(r, closed)).toBe(group);
  });

  it("counts what the page lists now", () => {
    expect(progressOf(["insurance", "forms"], { ticks: ["insurance", "bonding"], own: [own("a", { done: true }), own("b")] })).toEqual({ done: 2, total: 4 });
  });
});

describe("a price", () => {
  it.each([
    ["12500", 12500], ["$12,500.50", 12500.5], [" 12 500 ", 12500], ["12.5", 12.5], ["1,234,567 CAD", 1234567], ["12,500", 12500], ["12500.50", 12500.5],
  ])("typed the English way: %j", (text, value) => {
    expect(readPrice(text)).toBe(value);
  });

  // The page's language says little about the keyboard: the same rule reads both.
  it.each([
    ["12 500,50 $", 12500.5], ["12\u202f500,5", 12500.5], ["12.500,75", 12500.75], ["12.500", 12500], ["12500,50", 12500.5], ["1 234 567", 1234567], ["1.234.567,89", 1234567.89], ["188 500", 188500],
  ])("typed the French or Spanish way: %j", (text, value) => {
    expect(readPrice(text)).toBe(value);
  });

  // While they are still typing: never a price a hundred times too big or too small.
  it.each([
    ["12500.", 12500], ["12,500.", 12500], ["12,500.5", 12500.5], ["12,5", 12.5], ["12,50", 12.5],
  ])("half typed: %j", (text, value) => {
    expect(readPrice(text)).toBe(value);
  });

  it.each([
    "", "abc", "12k", "0", "-5", "9999999999", "douze", "1,250,50", "1.250.50", "12,5000", "12,,500", "1,2345,678", "1e6", "12 to 15", "0x10",
  ])("isn't a price: %j", (text) => {
    expect(readPrice(text)).toBeNull();
  });

  it("is held against the range, edges included", () => {
    const band = { low: 100, high: 200 };
    expect([99, 100, 150, 200, 201].map((p) => pricePosition(p, band))).toEqual(["below", "inside", "inside", "inside", "above"]);
    expect(pricePosition(null, band)).toBeNull();
    expect(pricePosition(150, null)).toBeNull();
  });
});

describe("what to hand in", () => {
  const ontario = prepareFor({ province: "Ontario", federal: false, workType: "construction", publicBuyer: true }).items;
  const quebec = prepareFor({ province: "Quebec", federal: false, workType: "construction", publicBuyer: true }).items;
  const ids = (list: { id: string }[]) => list.map((i) => i.id);

  it("starts with what the notice says, and says each thing once", () => {
    const list = checklistFor(check({
      siteVisit: { status: "mandatory", detail: " Jan 5, 10 am " }, insurance: { status: "required", detail: "$5M" }, bonding: { status: "required", detail: "" },
      licences: ["COR", "Working at Heights"], experience: "Three similar jobs",
    }), ontario, true);
    expect(list.filter((i) => i.from === "notice")).toEqual([
      { id: "siteVisit", from: "notice", stated: "Jan 5, 10 am" }, { id: "insurance", from: "notice", stated: "$5M" }, { id: "bonding", from: "notice" },
      { id: "licences", from: "notice", stated: "COR, Working at Heights" }, { id: "experience", from: "notice", stated: "Three similar jobs" },
    ]);
    expect(new Set(ids(list)).size).toBe(list.length);
    expect(list.findIndex((i) => i.from === "usual")).toBe(5);
    expect(list.at(-1)?.id).toBe("addenda");
  });

  it("leaves out what the notice says isn't needed", () => {
    expect(ids(checklistFor(null, ontario, true))).toContain("bonding");
    expect(ids(checklistFor(check({ bonding: { status: "not_required", detail: "No bond" } }), ontario, true))).not.toContain("bonding");
  });

  it("asks for the Quebec licence once, whoever names it", () => {
    expect(ids(checklistFor(check({ licences: ["ESA"] }), quebec, true))).toContain("rbq");
    expect(ids(checklistFor(check({ licences: ["Licence RBQ 15.1"] }), quebec, true))).not.toContain("rbq");
    expect(ids(checklistFor(null, ontario, true))).not.toContain("rbq");
  });

  it("is still a list when nobody has read the notice", () => {
    const list = checklistFor(null, [], true);
    expect(ids(list)).toEqual(["experience", "addenda"]);
    expect(list.every((i) => i.from === "usual")).toBe(true);
    expect(ids(checklistFor(check({ siteVisit: { status: "optional", detail: "Any day" }, setAside: "  " }), [], true))).toEqual(["experience", "addenda"]);
  });

  it("sends nobody looking for addenda on a job that lives only on PMRFP", () => {
    expect(ids(checklistFor(null, ontario, false))).not.toContain("addenda");
    expect(ids(checklistFor(null, [], false))).toEqual(["experience"]);
  });
});

describe("what they typed about insurance and workers' compensation", () => {
  it.each([
    "Active", "Insured", "Insured, up to $5M", "Yes", "WSIB 1234567", "No. 1234567", "no 445-221", "No #88", "Certificate on request", "Intact policy", "Couverture active", "Notre police est active", "Pasadena Mutual", "Sincerus", "Vigente", "2M liability",
  ])("%j counts", (answer) => {
    expect(onProfile(answer)).toBe(true);
  });

  it.each([
    null, undefined, "", "   ", "No", "no", "None", "Nope", "N/A", "n/a yet", "NA", "Not yet", "not applicable", "Never", "Expired", "Expired in June", "Lapsed", "Inactive", "Pending", "Cancelled", "Canceled",
    "Non", "Aucun", "Aucune assurance", "Pas encore", "Expirée", "Expiré", "Inactif", "En attente", "Ninguno", "Ninguna", "Sin seguro", "Vencido", "Vencida", "Expirado", "Pendiente",
  ])("%j is a no", (answer) => {
    expect(onProfile(answer)).toBe(false);
  });
});

describe("should you bid?", () => {
  const input = (over: Partial<SignInput> = {}): SignInput => ({ days: 7, trade: "unknown", area: "unknown", check: null, insurance: true, workersComp: null, projects: 1, references: 0, frenchDocuments: false, ...over });
  const keys = (over: Partial<SignInput> = {}) => {
    const s = signsFor(input(over));
    return { good: s.good.map((x) => x.key), check: s.check.map((x) => x.key) };
  };

  it("says nothing about what it doesn't know", () => {
    expect(keys()).toEqual({ good: ["insurance", "projects"], check: [] });
  });

  it("puts trade and area on the right side", () => {
    expect(keys({ trade: "yes", area: "yes" }).good.slice(0, 2)).toEqual(["trade", "area"]);
    expect(keys({ trade: "no", area: "no" }).check).toEqual(["notTrade", "notArea"]);
    expect(keys({ trade: "unset", area: "unset" }).check).toEqual(["noTrades", "noAreas"]);
  });

  it("calls ten days enough, five days short, and leaves the middle alone", () => {
    expect(keys({ days: 10 }).good).toContain("time");
    for (const days of [0, 1, 5]) expect(keys({ days }).check).toContain("shortTime");
    for (const days of [6, 9, null]) expect([...keys({ days }).good, ...keys({ days }).check].filter((k) => k === "time" || k === "shortTime")).toEqual([]);
  });

  it("repeats what the notice says, in its own words", () => {
    const s = signsFor(input({ check: check({ siteVisit: { status: "mandatory", detail: "Jan 5" }, bonding: { status: "required", detail: "10%" }, setAside: "Indigenous firms", watchOuts: ["Night work", " "] }) }));
    expect(s.check).toEqual([{ key: "setAside", detail: "Indigenous firms" }, { key: "siteVisit", detail: "Jan 5" }, { key: "bonding", detail: "10%" }, { key: "watch", detail: "Night work" }]);
  });

  it("points at the gaps on the profile", () => {
    expect(keys({ insurance: false, workersComp: false, projects: 0, frenchDocuments: true })).toEqual({ good: [], check: ["noInsurance", "noWorkersComp", "noProjects", "french"] });
    expect(keys({ workersComp: true, references: 2 }).good).toEqual(["insurance", "workersComp", "projects", "references"]);
  });
});

describe("the calendar file", () => {
  const file = (deadline: string | null, today = "2026-12-23", title = "Roof repair") =>
    closingCalendar({ slug: "roof-1", title, deadline, url: "https://pmrfp.com/rfps/roof-1", today, copy: bidRoom.en.calendar });
  const starts = (text: string | null) => [...(text ?? "").matchAll(/^DTSTART(?:;VALUE=DATE)?:(\S+)\r$/gm)].map((m) => m[1]);

  it("holds the closing day and three heads-ups before it", () => {
    expect(starts(file("2027-01-02"))).toEqual(["20261226T090000", "20261230T090000", "20270101T090000", "20270102"]);
    expect(file("2027-01-02")).toContain("DTEND;VALUE=DATE:20270103");
    expect(starts(file("2027-01-02T23:59:00Z"))).toHaveLength(4);
  });

  it("leaves out a heads-up that is already past", () => {
    expect(starts(file("2026-12-27"))).toEqual(["20261224T090000", "20261226T090000", "20261227"]);
    expect(starts(file("2026-12-24"))).toEqual(["20261224"]);
    expect(starts(file("2026-12-23"))).toEqual(["20261223"]);
  });

  it("is nothing at all without a closing date ahead", () => {
    for (const d of [null, "", "soon", "2026-12-22"]) expect(file(d)).toBeNull();
  });

  it("keeps every line short enough for old calendars, and the title whole", () => {
    const title = "Réfection de la toiture de l'école des Pins, phase 2; lot B à Sherbrooke et à Trois-Rivières";
    const text = file("2027-01-02", "2026-12-23", title)!;
    for (const line of text.split("\r\n")) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    expect(text.replace(/\r\n /g, "")).toContain(`SUMMARY:Bid closes: ${title.replace(",", "\\,").replace(";", "\\;")}`);
  });
});

describe("the words", () => {
  const leaves = (v: unknown, path = ""): [string, string][] =>
    typeof v === "string" ? [[path, v]] : Object.entries(v as object).flatMap(([k, x]) => leaves(x, path ? `${path}.${k}` : k));
  const holes = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
  const en = new Map(leaves(bidRoom.en));

  it.each(["fr", "es"] as const)("%s says every line, with the same blanks to fill", (lang) => {
    const other = new Map(leaves(bidRoom[lang]));
    expect([...other.keys()].sort()).toEqual([...en.keys()].sort());
    for (const [key, text] of en) {
      expect(other.get(key)?.trim(), key).toBeTruthy();
      expect(holes(other.get(key)!), key).toEqual(holes(text));
    }
  });

  it("promise no reminder email and no odds", () => {
    for (const [key, text] of en) expect(text, key).not.toMatch(/we('ll| will) (email|remind)|\bodds\b|chance of winning|guarantee/i);
  });
});
