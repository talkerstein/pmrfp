import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { agendaSubject, agendaTopic, foldAgenda, parseAgenda, type AgendaMeeting } from "@/lib/agendas/item";
import { agendaLink, BODY_SKIP, ESCRIBE_PORTALS, parseCalendar, type Fetcher, type Portal } from "@/lib/agendas/escribe";
import { DRY_AGENDAS_PER_PORTAL, runAgendaImport, shouldRead } from "@/lib/agendas/run";
import { countAgendaItems, pruneAgendas, readAgendaPage, writeAgenda } from "@/lib/agendas/store";
import { IMPORT_JOBS } from "@/lib/feeds/schedule";
import { sqliteD1 } from "./fixtures/sqlite-d1";

const AGENDA = readFileSync(new URL("./fixtures/escribe-agenda.html", import.meta.url), "utf8");
const SQL = readFileSync(new URL("../../deploy/vps/council-agendas.sql", import.meta.url), "utf8");
const FEED_SQL = readFileSync(new URL("../../deploy/vps/feed-health.sql", import.meta.url), "utf8");
const VERCEL = JSON.parse(readFileSync(new URL("../../vercel.json", import.meta.url), "utf8")) as { crons: { path: string; schedule: string }[] };
const TODAY = "2026-12-09";
// What every eScribe portal served on Dec 9, 2026.
const ROBOTS_OK = "User-agent: PetalBot\nDisallow: /";

const PORTAL: Portal = { key: "escribe:example", host: "https://pub-example.escribemeetings.com", city: "Example", province: "Ontario" };
const OTHER: Portal = { key: "escribe:sample", host: "https://pub-sample.escribemeetings.com", city: "Sample", province: "Alberta" };
const MEETING: AgendaMeeting = {
  portal: PORTAL.key, city: "Example", province: "Ontario", meeting_id: "11111111-1111-1111-1111-111111111111",
  meeting_date: "2026-12-07", meeting_name: "Infrastructure Committee",
  agenda_url: "https://pub-example.escribemeetings.com/Meeting.aspx?Id=11111111-1111-1111-1111-111111111111&Agenda=Agenda&lang=English",
};

const id = (n: number) => `${String(n).padStart(8, "0")}-1111-1111-1111-111111111111`;
const docs = (meetingId: string, extra: object[] = []) => [
  { Format: ".pdf", Type: "Agenda", Url: "/FileStream.ashx?DocumentId=1", LanguageId: 9 },
  { Format: "HTML", Type: "Agenda", Url: `/Meeting.aspx?Id=${meetingId}&Agenda=Agenda&lang=English`, LanguageId: 9 },
  { Format: "HTML", Type: "Agenda", Url: `/Meeting.aspx?Id=${meetingId}&Agenda=Agenda&lang=French`, LanguageId: 12 },
  ...extra,
];
const meeting = (n: number, name: string, date: string, withDocs = true) => ({
  ID: id(n), MeetingName: name, StartDate: `${date.replaceAll("-", "/")} 09:30:00`, MeetingDocumentLink: withDocs ? docs(id(n)) : [],
});
const CALENDAR = JSON.stringify({
  d: [
    meeting(1, "Infrastructure Committee", "2026-12-07"),
    meeting(2, "City Council", "2026-12-16"),
    meeting(3, "Committee of Adjustment - Panel 1", "2026-12-08"),
    meeting(4, "Police Service Board", "2026-12-10"),
    meeting(5, "Budget Committee", "2026-12-11", false),
    { ID: "not-a-guid", MeetingName: "City Council", StartDate: "2026/12/12 09:30:00", MeetingDocumentLink: docs(id(6)) },
  ],
});

/** A fake eScribe portal: robots.txt, the calendar (POST), and agendas by meeting id. */
function portal(opts: { robots?: string | null; calendar?: string; agendaStatus?: number } = {}) {
  const calls: { url: string; method: string }[] = [];
  const fetcher: Fetcher = async (url, init) => {
    calls.push({ url, method: init?.method ?? "GET" });
    const ok = (body: string, status = 200) => ({ ok: status < 400, status, text: async () => body });
    if (url.endsWith("/robots.txt")) return opts.robots === null ? ok("", 404) : ok(opts.robots ?? ROBOTS_OK);
    if (url.includes("GetCalendarMeetings")) return ok(opts.calendar ?? CALENDAR);
    if (url.includes("/Meeting.aspx")) return ok(AGENDA, opts.agendaStatus ?? 200);
    return ok("", 404);
  };
  return { fetcher, calls, agendaCalls: () => calls.filter((c) => c.url.includes("/Meeting.aspx")).length };
}

describe("eScribe agenda page", () => {
  it("reads every item: number, printed counter, title and description", () => {
    const items = parseAgenda(AGENDA);
    expect(items.map((i) => i.n)).toEqual(["1", "2", "3", "4", "5", "6", "7", "8", "9", "12", "13", "14"]);
    expect(items[2]).toEqual({ n: "3", label: "3.", title: "Roof Replacement at Example Memorial Arena", description: "File No. EX2026-INF-0041 - Ward 3" });
    expect(items[9]).toMatchObject({ n: "12", label: "9.1" });
    expect(items[11].title).toBe("Design & Construction of the New Westside Community Centre");
  });

  it("keeps building work only, with a topic, and counts why the rest was dropped", () => {
    const fold = foldAgenda(MEETING, parseAgenda(AGENDA), TODAY);
    expect(fold.read).toBe(12);
    expect(fold.items.map((i) => [i.item_no, i.topic, i.subject])).toEqual([
      ["3", "Roofing", "Roof Replacement at Example Memorial Arena"],
      ["4", "Tenders and contracts", "Capital Program Update and Advance Tenders (City Wide)"],
      ["6", "Facilities", "Funding and Delivery Options for Fire Stations"],
      ["12", "Tenders and contracts", "Award of Contract - Asphalt Resurfacing Program 2027"],
      ["13", "HVAC and mechanical", "Boiler and Chiller Replacement at City Hall (Ward 5)"],
      ["14", "Construction and renovation", "Design & Construction of the New Westside Community Centre"],
    ]);
    expect(fold.skipped).toEqual({ "not-building-work": 4, "not-work-business": 2 });
    expect(fold.items[0].item_url).toBe(`${MEETING.agenda_url}#AgendaItemAgendaItem3TitleHeader`);
    expect(fold.items[0].id).toBe(`escribe:example:${MEETING.meeting_id}:3`);
  });
});

describe("the row rule", () => {
  it("takes the subject from the description when the title is only a report number", () => {
    expect(agendaSubject({ title: "HSC26064", description: "Outdoor Pool Season Extension (City Wide) Outstanding Business List Item" })).toBe("Outdoor Pool Season Extension (City Wide)");
    expect(agendaSubject({ title: "HSC26064", description: null })).toBeNull();
    expect(agendaSubject({ title: "OCC-2026-10 - LRFP – Facilities for full replacement", description: null })).toBe("LRFP – Facilities for full replacement");
    expect(agendaSubject({ title: "Cowan Recreation Centre - Soccer Club Licence Agreement, CSD-2026-411", description: null })).toBe("Cowan Recreation Centre - Soccer Club Licence Agreement");
  });

  // Real titles from the Dec 9, 2026 sample and live dry run.
  it.each([
    ["LRFP – Facilities for full replacement", "Capital plan"],
    ["Capital Project Financial Status Report – Q3 2026", "Capital plan"],
    ["Capital Financial Update - September 30, 2026", "Capital plan"],
    ["2027 Capital Budget – December 10, 2026", "Capital plan"],
    ["Capital Program Update and Advance Tenders", "Tenders and contracts"],
    ["Project Update – Construction Management Negotiations", "Tenders and contracts"],
    ["Summary of Contracts Awarded During the Period of June 1, 2026 to November 15, 2026 (All Wards)", "Tenders and contracts"],
    ["Implementation Plan - ETS Fleet Storage and Maintenance Facility Strategy", "Facilities"],
    ["Funding and Delivery Options for Fire Stations", "Facilities"],
    ["Wanderers Block Redevelopment & Stadium Update", "Facilities"],
  ])("keeps %s", (subject, topic) => expect(agendaTopic(subject)).toBe(topic));

  it.each([
    "Consideration of Appointments to the London Public Library Board",
    "Announcement - Brampton AI Hackathon - November 21-22, 2026 - Brampton City Hall",
    "Complimentary 2027 Youth Room Memberships at the South Oshawa Community Centre (Ward 5)",
    "Cowan Recreation Centre - Kitchener Soccer Club License Agreement",
    "Oshawa Public Library Governance and Operational Review (All Wards)",
    "Outdoor Pool Season Extension (City Wide)",
    "2026 Procurement Mid-Year Report",
    "Proposed 2027 Budget Directions, Timeline and Consultation Process",
    // False hits of the first live dry run, Dec 9, 2026.
    "A by-law to amend Traffic By-law 0555-2000, as amended, to waive parking fees for staff and members of Council at certain parking garages during regular work hours",
    "2023-2026 Term of Board Key Achievements and Legacy Report",
    "Traffic Concerns on Mitchell Avenue due to road closures caused by Metrolinx Construction Activities (Ward 5)",
    "Consultation Alert - Harmonization of Municipal Road Construction Standards Phase 2 - 2026-545",
    "Demolition Control Application – DC26/034/H/TZ, 333-339 Hidden Valley Road",
    "Brownfield Redevelopment Grant Program Updates",
    "Administration Response to Construction Materials Engineering and Testing Program Audit",
    "Construction Site Accessibility and Safety [ADV2025-0901]",
    "Saskatoon Transportation Master Plan – 2026 Updated Prioritization Criteria [TS2026-1101]",
  ])("drops %s", (subject) => expect(agendaTopic(subject)).toBeNull());

  it("reads the title, never the description: a report summary full of work words keeps nothing", () => {
    const raw = { n: "40", label: "7.2", title: "2023-2026 Term of Board Key Achievements", description: "Highlights include the new fire station construction, the arena roof replacement and capital tenders." };
    expect(foldAgenda(MEETING, [raw], TODAY).items).toEqual([]);
  });
});

describe("eScribe calendar", () => {
  it("reads meetings with the English HTML agenda, and drops malformed ones", () => {
    const m = parseCalendar(CALENDAR, PORTAL.host);
    expect(m).toHaveLength(5);
    expect(m[0]).toEqual({ id: id(1), name: "Infrastructure Committee", date: "2026-12-07", agendaUrl: `${PORTAL.host}/Meeting.aspx?Id=${id(1)}&Agenda=Agenda&lang=English` });
    expect(m[4].agendaUrl).toBeNull();
    expect(parseCalendar("<html>error</html>", PORTAL.host)).toEqual([]);
  });

  it("never follows an agenda link to another host", () => {
    expect(agendaLink([{ Format: "HTML", Type: "Agenda", Url: "https://elsewhere.example/Meeting.aspx?lang=English" }], PORTAL.host)).toBeNull();
    expect(agendaLink([{ Format: "HTML", Type: "PostAgenda", Url: "/Meeting.aspx?Id=x&Agenda=PostAgenda&lang=English" }], PORTAL.host)).toContain("PostAgenda");
  });

  it("skips bodies that never carry building work", () => {
    for (const name of ["Committee of Adjustment - Panel 1", "Police Service Board", "Accessibility Advisory Committee", "Heritage Permit Review Sub-Committee"]) expect(BODY_SKIP.test(name)).toBe(true);
    for (const name of ["City Council", "Infrastructure Committee", "General Committee", "Budget Committee", "Committee of Council"]) expect(BODY_SKIP.test(name)).toBe(false);
  });

  it("re-reads an agenda only in the week before its meeting, once a day", () => {
    const m = { id: id(1), name: "City Council", date: "2026-12-16", agendaUrl: "https://x" };
    expect(shouldRead(m, undefined, TODAY)).toBe(true);
    expect(shouldRead(m, TODAY, TODAY)).toBe(false);
    expect(shouldRead(m, "2026-12-08", TODAY)).toBe(true);
    expect(shouldRead({ ...m, date: "2026-12-30" }, "2026-12-08", TODAY)).toBe(false);
    expect(shouldRead({ ...m, date: "2026-12-07" }, "2026-12-08", TODAY)).toBe(false);
  });

  it("lists only Canadian portals, each on an escribemeetings.com host", () => {
    expect(ESCRIBE_PORTALS.length).toBe(14);
    for (const p of ESCRIBE_PORTALS) expect(p.host).toMatch(/^https:\/\/pub-[a-z]+\.escribemeetings\.com$/);
  });
});

describe("one import run", () => {
  const base = { today: TODAY, portals: [PORTAL], delayMs: 0 };

  it("switched off: fetches nothing", async () => {
    const { db } = sqliteD1(SQL);
    const p = portal();
    const r = await runAgendaImport({ ...base, db, dry: false, env: { COUNCIL_AGENDAS_OFF: "1" }, fetcher: p.fetcher });
    expect(r.skipped).toMatch(/switched off/);
    expect(p.calls).toHaveLength(0);
  });

  it("tables missing: fetches nothing", async () => {
    const { db } = sqliteD1("CREATE TABLE unrelated(x)");
    const p = portal();
    const r = await runAgendaImport({ ...base, db, dry: false, env: {}, fetcher: p.fetcher });
    expect(r.skipped).toMatch(/tables_missing/);
    expect(p.calls).toHaveLength(0);
  });

  it("reads robots.txt first, and a portal that bars us gets no other request", async () => {
    const { db } = sqliteD1(SQL);
    const p = portal({ robots: "User-agent: *\nDisallow: /MeetingsCalendarView.aspx" });
    const r = await runAgendaImport({ ...base, db, dry: false, env: {}, fetcher: p.fetcher });
    expect(p.calls.map((c) => c.url)).toEqual([`${PORTAL.host}/robots.txt`]);
    expect(r.portals[0].blocked).toMatch(/robots/);
  });

  it("writes each kept item once; the same day reads no agenda twice; the next day re-reads only the upcoming one", async () => {
    const { db, sqlite } = sqliteD1(SQL + FEED_SQL);
    const p1 = portal();
    const first = await runAgendaImport({ ...base, db, dry: false, env: {}, fetcher: p1.fetcher });
    expect(p1.calls[0].url).toBe(`${PORTAL.host}/robots.txt`);
    expect(p1.calls[1]).toMatchObject({ method: "POST" });
    expect(p1.agendaCalls()).toBe(2); // adjustment, police and the meeting without an agenda are not read
    expect(first).toMatchObject({ agendas: 2, items: 24, kept: 12, added: 12, deferred: 0 });
    expect(await countAgendaItems(db)).toBe(12);
    expect(sqlite.prepare("SELECT last_status,rows_seen,rows_added FROM feed_health WHERE feed='council-agendas'").get()).toEqual({ last_status: "ok", rows_seen: 12, rows_added: 12 });

    const p2 = portal();
    const again = await runAgendaImport({ ...base, db, dry: false, env: {}, fetcher: p2.fetcher });
    expect(p2.agendaCalls()).toBe(0);
    expect(again.added).toBe(0);

    const p3 = portal();
    const next = await runAgendaImport({ ...base, today: "2026-12-10", db, dry: false, env: {}, fetcher: p3.fetcher });
    expect(p3.agendaCalls()).toBe(1);
    expect(next).toMatchObject({ agendas: 1, added: 0 });
    expect(await countAgendaItems(db)).toBe(12);
  });

  it("caps agendas per portal and defers the rest to the next run", async () => {
    const { db } = sqliteD1(SQL);
    const many = JSON.stringify({ d: Array.from({ length: 12 }, (_, i) => meeting(i + 10, "City Council", `2026-12-${String(10 + i).padStart(2, "0")}`)) });
    const p = portal({ calendar: many });
    const r = await runAgendaImport({ ...base, db, dry: false, env: {}, fetcher: p.fetcher });
    expect(p.agendaCalls()).toBe(8);
    expect(r.deferred).toBe(4);
  });

  it("stops starting agendas once the time budget is spent", async () => {
    const { db } = sqliteD1(SQL);
    let t = 0;
    const p = portal();
    const r = await runAgendaImport({ ...base, db, dry: false, env: {}, fetcher: p.fetcher, budgetMs: 10, now: () => (t += 6) });
    expect(r.agendas).toBeLessThan(2);
    expect(r.deferred).toBeGreaterThan(0);
  });

  it("one failing portal makes the run partial; the other portal still writes", async () => {
    const { db, sqlite } = sqliteD1(SQL + FEED_SQL);
    const bad = portal({ agendaStatus: 500 });
    const good = portal();
    const fetcher: Fetcher = (url, init) => (url.startsWith(PORTAL.host) ? bad.fetcher(url, init) : good.fetcher(url, init));
    const r = await runAgendaImport({ ...base, portals: [PORTAL, OTHER], db, dry: false, env: {}, fetcher });
    expect(r.portals[0].error).toMatch(/HTTP 500/);
    expect(r.portals[1].kept).toBe(12);
    expect(r.error).toBeUndefined();
    expect(sqlite.prepare("SELECT last_status FROM feed_health WHERE feed='council-agendas'").get()).toEqual({ last_status: "partial" });
  });

  it("a dry run writes nothing and reads only a couple of agendas a portal", async () => {
    const many = JSON.stringify({ d: Array.from({ length: 6 }, (_, i) => meeting(i + 10, "City Council", `2026-12-${String(10 + i).padStart(2, "0")}`)) });
    const p = portal({ calendar: many });
    const r = await runAgendaImport({ ...base, db: null, dry: true, env: { COUNCIL_AGENDAS_OFF: "1" }, fetcher: p.fetcher });
    expect(p.agendaCalls()).toBe(DRY_AGENDAS_PER_PORTAL);
    expect(r.added).toBe(0);
    expect(r.sample.length).toBeGreaterThan(0);
  });
});

describe("the tables and the page", () => {
  it("refuses rows outside Canada and links that are not https", async () => {
    const { db } = sqliteD1(SQL);
    const [row] = foldAgenda(MEETING, parseAgenda(AGENDA), TODAY).items;
    await expect(writeAgenda(db, MEETING, [{ ...row, province: "Washington" }], 12, TODAY)).rejects.toThrow();
    await expect(writeAgenda(db, MEETING, [{ ...row, item_url: "http://pub-example.escribemeetings.com/x" }], 12, TODAY)).rejects.toThrow();
    expect(await countAgendaItems(db)).toBe(0);
  });

  it("groups the page by province, counts upcoming items, and prunes old meetings", async () => {
    const { db } = sqliteD1(SQL);
    const past = foldAgenda(MEETING, parseAgenda(AGENDA), TODAY).items;
    const upcomingMeeting = { ...MEETING, portal: OTHER.key, city: "Sample", province: "Alberta", meeting_id: id(2), meeting_date: "2026-12-16" };
    const upcoming = foldAgenda(upcomingMeeting, parseAgenda(AGENDA), TODAY).items;
    await writeAgenda(db, MEETING, past, 12, TODAY);
    await writeAgenda(db, upcomingMeeting, upcoming, 12, TODAY);
    const page = await readAgendaPage(db, TODAY);
    expect(page).toMatchObject({ count: 12, upcoming: 6, cities: 2, newest: "2026-12-07" });
    expect(page.provinces.map((p) => [p.province, p.count])).toEqual([["Alberta", 6], ["Ontario", 6]]);
    expect(page.topics[0]).toEqual({ topic: "Tenders and contracts", count: 4 });

    const oldMeeting = { ...MEETING, meeting_id: id(3), meeting_date: "2025-09-01" };
    await writeAgenda(db, oldMeeting, foldAgenda(oldMeeting, parseAgenda(AGENDA), TODAY).items, 12, TODAY);
    expect(await pruneAgendas(db, TODAY)).toBe(6);
    expect(await countAgendaItems(db)).toBe(12);
  });

  it("reads as empty, not an error, before Dev applies the tables", async () => {
    const { db } = sqliteD1("CREATE TABLE unrelated(x)");
    expect((await readAgendaPage(db, TODAY)).count).toBe(0);
  });
});

describe("scheduling", () => {
  it("is a daily job on feed health and has a timer", () => {
    expect(IMPORT_JOBS["council-agendas"]).toBe("daily");
    expect(VERCEL.crons.some((c) => c.path === "/api/cron/council-agendas")).toBe(true);
  });
});
