import { createElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { AwardRow } from "@/lib/data/award-intel";
import type { RfpDetail, RfpListItem } from "@/lib/data/types";
import type { BidCheck } from "@/lib/bid-check/schema";
import type { SavedRfpItem } from "@/lib/d1/contracts";
import type { RoomPage, RoomSummary, RoomTender } from "@/lib/bid-room/store";
import { similarWorkFor } from "@/lib/rfp-detail/similar-work";

/**
 * My bids and the Bid Room, page by page: who sees what. The free page is
 * checked for the paid numbers themselves, in what it draws and in everything
 * it hands to its parts, because what a page hands over reaches the browser.
 */
const h = vi.hoisted(() => ({
  log: [] as string[],
  session: {} as Record<string, unknown>,
  demo: false,
  db: {} as object | null,
  listed: null as unknown,
  full: null as unknown,
  check: null as unknown,
  changes: [] as unknown[],
  notice: null as string | null,
  room: null as unknown,
  awards: [] as unknown[],
  earlier: [] as unknown[],
  index: new Map<string, unknown>(),
  saved: [] as unknown,
  rooms: new Map() as unknown,
  board: [] as unknown[],
}));
/** Takes a moment, like a trip to the database, and writes down when it started and ended. */
const read = (name: string, value: () => unknown) => async () => {
  h.log.push(`start ${name}`);
  await new Promise((r) => setTimeout(r, 5));
  h.log.push(`end ${name}`);
  const v = value();
  if (v instanceof Error) throw v;
  return v;
};

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", async (original) => ({ ...(await original<typeof import("next/navigation")>()), useRouter: () => ({ refresh: () => {} }), useParams: () => ({}) }));
vi.mock("@/lib/access/access", async (original) => ({ ...(await original<typeof import("@/lib/access/access")>()), requireRole: () => read("member", () => h.session)(), isDemoMode: () => h.demo }));
vi.mock("@/lib/entitlement/server", async (original) => ({ ...(await original<typeof import("@/lib/entitlement/server")>()), trialsOpen: async () => true }));
vi.mock("@/lib/d1/staging-config", async (original) => ({ ...(await original<typeof import("@/lib/d1/staging-config")>()), isVpsLiveCustomerAuth: () => true }));
vi.mock("@/lib/bid-room/store", () => ({ bidRoomDb: () => h.db, loadRoom: () => read("room", () => h.room)(), listRooms: () => read("rooms", () => h.rooms)() }));
vi.mock("@/lib/data/rfps", async (original) => ({
  ...(await original<typeof import("@/lib/data/rfps")>()),
  getRfpTeaser: () => read("tender", () => h.listed)(), getFullRfp: () => read("full tender", () => h.full)(),
  getPublicTenderNoticeUrl: () => read("notice", () => h.notice)(), listRfps: async () => h.board,
}));
vi.mock("@/lib/bid-check/data", () => ({ getBidCheckBySlug: () => read("checklist", () => h.check)() }));
vi.mock("@/lib/rfp-detail/changes", async (original) => ({ ...(await original<typeof import("@/lib/rfp-detail/changes")>()), loadRfpChanges: () => read("changes", () => h.changes)() }));
vi.mock("@/lib/d1/saved-page", () => ({ loadSavedRfps: () => read("saved", () => h.saved)() }));
// Shared copies on the live site, not a trip per visit.
vi.mock("@/lib/data/award-intel", async (original) => ({ ...(await original<typeof import("@/lib/data/award-intel")>()), getAwardIndex: async () => h.awards }));
vi.mock("@/lib/open-data/load", async (original) => ({ ...(await original<typeof import("@/lib/open-data/load")>()), loadOpenDataAwardRows: async () => [] }));
vi.mock("@/lib/data/price-benchmarks-load", async (original) => ({ ...(await original<typeof import("@/lib/data/price-benchmarks-load")>()), loadBenchmarkData: async () => ({ awards: h.earlier, today: day(0) }) }));
vi.mock("@/lib/buyers/load", async (original) => ({ ...(await original<typeof import("@/lib/buyers/load")>()), loadBuyers: async () => ({ pages: [], categories: [] }) }));
vi.mock("@/lib/data/board-snapshot", async (original) => ({ ...(await original<typeof import("@/lib/data/board-snapshot")>()), getBoardIndex: async () => h.index }));
vi.mock("@/lib/data/taxonomy", async (original) => ({ ...(await original<typeof import("@/lib/data/taxonomy")>()), getTaxonomyRows: async () => regions }));

const regions = [
  { id: "ca", slug: "canada", name: "Canada", country: "Canada", parent_id: null }, { id: "on", slug: "ontario", name: "Ontario", country: "Canada", parent_id: "ca" },
  { id: "to", slug: "toronto", name: "Toronto", country: "Canada", parent_id: "on" }, { id: "bc", slug: "british-columbia", name: "British Columbia", country: "Canada", parent_id: "ca" },
  { id: "tx", slug: "us-texas", name: "Texas", country: "USA", parent_id: null },
];
function day(n: number): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto" }).format(new Date(Date.now() + n * 86_400_000));
}

const SLUG = "fire-station-3-roof-replacement-tor-doc5012345678";
const tender = (over: Partial<RfpListItem> = {}): RfpListItem => ({
  slug: SLUG, title: "Fire Station 3 roof replacement", summary: "Public tender from City of Toronto. Replace the roof.", categories: ["Roofing"], regionName: "Toronto",
  propertyTypeName: null, city: "Toronto", province: "Ontario", deadline: day(6), isDemo: false, photoUrls: [], status: "open", sourceType: "public_source", ...over,
});
const ofRoom = (over: Partial<RoomTender> = {}): RoomTender => ({
  title: "Lobby painting", summary: "Two coats.", deadline: day(-4), open: false, sourceType: "property_manager_direct", city: "Toronto", province: "Ontario", regionName: "Toronto", categories: ["Painting"], ...over,
});
const page = (over: Partial<RoomPage> = {}): RoomPage => ({ rfpId: "r1", saved: false, stored: null, company: { categoryIds: ["roof"], regionIds: ["to"], projects: 2, references: 0 }, tender: ofRoom(), ...over });
const notes = (over = {}) => ({ rev: 3, room: { stage: "pricing" as const, decision: null, ticks: ["insurance"], own: [], price: 4321, notes: "Call Dave back", done: 1, total: 9, ...over } });
const check: BidCheck = {
  plainSummary: "", siteVisit: { status: "mandatory", detail: "Gate 4 at dawn" }, bonding: { status: "required", detail: "Eleven percent bond" }, insurance: { status: "required", detail: "Five million liability" },
  securityClearance: { status: "unknown", detail: "" }, licences: ["Heights ticket"], experience: "Three similar roofs", setAside: "", submission: "Through the Ariba portal", watchOuts: ["Station stays open"],
};
const award = (amount: number, winner: string, i: number): AwardRow => ({ categories: ["Roofing"], regionName: "Toronto", province: "Ontario", market: "CA", amount, winner, winnerSlug: null, date: day(-30 * (i + 1)) });
const session = (over: Record<string, unknown> = {}) => ({
  userId: "u1", paid: false, hasTradeAccess: false, hasIntelAccess: false, trial: { status: "none", startedAt: null, endsAt: null, daysLeft: 0 },
  profile: { primary_role: "trade", onboarding_completed: true, status: "active" },
  organization: { id: "o1", name: "Fixture Roofing", slug: "fixture-roofing", organization_type: "trade_company", status: "active", profile_status: "approved", province: "Ontario", country: "Canada", insurance_status: null, wsib_status: null },
  ...over,
});
const PRO = { hasTradeAccess: true, paid: true };

/** Every word that is only for Trade Pro on this tender. */
const PAID = ["Alpha Roofing", "Beta Roofing", "Epsilon Roofing", "Gate 4 at dawn", "Eleven percent bond", "Five million liability", "Heights ticket", "Three similar roofs", "Ariba", "Station stays open", "158300", "158,300", "FULL SCOPE"];

let Room: typeof import("@/app/[lang]/dashboard/saved-rfps/[slug]/page").default;
let MyBids: typeof import("@/app/[lang]/dashboard/saved-rfps/page").default;
let draw: (node: ReactNode) => string;
beforeAll(async () => {
  Room = (await import("@/app/[lang]/dashboard/saved-rfps/[slug]/page")).default;
  MyBids = (await import("@/app/[lang]/dashboard/saved-rfps/page")).default;
  const { I18nProvider } = await import("@/i18n/provider");
  const { clientMessages } = await import("@/i18n/dictionaries");
  draw = (node) => renderToStaticMarkup(createElement(I18nProvider, { lang: "en", messages: clientMessages("en") } as Parameters<typeof I18nProvider>[0], node));
}, 180_000);

beforeEach(() => {
  Object.assign(h, {
    log: [], session: session(), demo: false, db: {}, listed: tender(), full: null, check, changes: [], notice: "https://notice.example.test/1", room: page(),
    awards: [101_111, 122_222, 133_333, 144_444, 155_555, 166_666, 177_777, 188_888].map((n, i) => award(n, i % 2 ? "Alpha Roofing Ltd." : "Beta Roofing Inc.", i)),
    earlier: [{ slug: "past-1", title: "Roof replacement, Fire Station 3", buyer: "City of Toronto", winner: "Epsilon Roofing Ltd.", winnerSlug: null, amount: 158_300, date: day(-700), country: "CA", currency: "CAD", province: "Ontario", city: "Toronto", trades: ["Roofing"], sourceKey: "toronto", attribution: "", noticeUrl: null, noticeExact: false }],
    index: new Map([[SLUG, { categoryIds: ["roof"], regionId: "to", province: "Ontario" }]]), saved: [], rooms: new Map<string, RoomSummary>(), board: [],
  });
});

const openRoom = (slug = SLUG, lang = "en") => Room({ params: Promise.resolve({ lang, slug }) });
/** The words on the page, without the tags. */
const words = (html: string) => html.replace(/<script>[\s\S]*?<\/script>/g, "").replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ");
/** Everything any part of the page is handed, drawn or not. */
function handed(node: unknown, seen = new Set<unknown>()): string[] {
  if (typeof node === "string" || typeof node === "number") return [String(node)];
  if (!node || typeof node !== "object" || seen.has(node)) return [];
  seen.add(node);
  const inside = Array.isArray(node) ? node : Object.values("props" in node ? ((node as ReactElement).props as object) : node);
  return inside.flatMap((n) => handed(n, seen));
}
const goesTo = async (p: Promise<unknown>) => {
  const e = (await p.then(() => null, (x: unknown) => x)) as { digest?: string } | null;
  return e?.digest?.split(";").slice(2, -2).join(";") || e?.digest || "stayed";
};

describe("the Bid Room, for a member on Trade Pro", () => {
  beforeEach(() => { h.session = session(PRO); });

  it("has the whole bid on one page", async () => {
    h.room = page({ saved: true, stored: notes() });
    h.changes = [{ field: "closing_date", oldValue: day(2), newValue: day(6), at: `${day(-1)}T10:00:00Z` }];
    const html = draw(await openRoom());
    const text = words(html);
    for (const line of [
      "Fire Station 3 roof replacement", "City of Toronto · Toronto, Ontario · Roofing", "6 days left", "Closing date moved from", "Private to your login",
      "Where are you with it?", "It's filed under your trade: Roofing.", "It's in an area you serve: Toronto, Ontario.", "2 finished projects on your profile to show.", "No insurance on your profile yet.",
      "Gate 4 at dawn", "Eleven percent bond", "Five million liability", "1 of", "Usually asked for in Ontario", "What similar work sold for", "Alpha Roofing", "Epsilon Roofing", "Call Dave back",
      "Your bid goes to the buyer, not to PMRFP.", "Through the Ariba portal", "Make a capability sheet",
    ]) expect(text, line).toContain(line);
    expect(html).toContain('href="https://notice.example.test/1"');
    expect(html).toContain(`href="/api/bid-room/calendar?bid=${SLUG}&amp;lang=en"`);
    expect(html).toContain('value="4,321"');
  });

  it("asks the database for everything at once: two waves, never one after another", async () => {
    await openRoom();
    const waves: string[][] = [[]];
    let ended = false;
    for (const line of h.log) {
      if (line.startsWith("end ")) { ended = true; continue; }
      if (ended) { waves.push([]); ended = false; }
      waves.at(-1)!.push(line.slice(6));
    }
    expect(waves.map((w) => w.sort())).toEqual([["changes", "checklist", "member", "notice", "tender"], ["full tender", "room"]]);
  });

  it("a manager's job: what they asked for, the site visit, and their contact only when they made it public", async () => {
    h.listed = tender({ slug: "lobby", title: "Lobby painting", summary: "Two coats.", sourceType: "property_manager_direct" });
    h.check = null;
    const full = { id: "r1", scope: "FULL SCOPE", requirements: "Work Saturdays only.", siteVisitDate: day(3), submissionInstructions: "Email a quote.", contactVisibility: "public_contact", contactName: "Pat Manager", contactEmail: "pat@example.test", contactPhone: null } as unknown as RfpDetail;
    h.full = full;
    const html = draw(await openRoom("lobby"));
    const text = words(html);
    for (const line of ["This job asks for", "Work Saturdays only.", "Go to the site visit", "Email a quote.", "Pat Manager", "Open the job page", "This job was posted on PMRFP."]) expect(text, line).toContain(line);
    expect(text).not.toMatch(/exact time|Read from the notice by AI|to the buyer, not to PMRFP/);
    expect(html).toContain('href="/rfps/lobby"');
    h.full = { ...full, contactVisibility: "pmrfp_mediated" };
    expect(JSON.stringify(handed(await openRoom("lobby")))).not.toMatch(/Pat Manager|pat@example/);
  });

  it("a job that has left the board still opens from their own record, with no dead link", async () => {
    Object.assign(h, { listed: null, check: null, notice: null });
    h.room = page({ saved: true, stored: notes({ stage: "sent" }), tender: ofRoom({ deadline: day(9) }) });
    const html = draw(await openRoom("lobby"));
    const text = words(html);
    expect(text).toContain("Lobby painting");
    expect(text).toContain("This job has closed. Your notes stay here.");
    expect(text).toContain("Call Dave back");
    expect(text).not.toMatch(/Should you bid\?|How to send it|Add to calendar|Closed (Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day/);
    expect(html).not.toContain('href="/rfps/');
  });

  it("says so when the room can't be read, instead of showing an empty one", async () => {
    h.room = new Error("database unavailable");
    const html = draw(await openRoom());
    expect(words(html)).toContain("Nothing you wrote is lost.");
    expect(html).not.toMatch(/<textarea|type="radio"/);
    h.listed = null;
    expect(words(draw(await openRoom()))).toContain("Nothing you wrote is lost.");
  });

  it("the other parts can fail one by one, and the room still opens", async () => {
    Object.assign(h, { check: new Error("x"), full: new Error("x"), notice: new Error("x") });
    const html = draw(await openRoom());
    expect(words(html)).toContain("We haven't read this notice's requirements yet.");
    expect(html).toContain("<textarea");
  });
});

describe("the Bid Room, for a free member", () => {
  it("shows what is in it as counts, and hands the browser none of the paid numbers", async () => {
    h.full = { scope: "FULL SCOPE" };
    const node = await openRoom();
    const html = draw(node);
    const text = words(html);
    for (const line of [
      "6 days left", "Add to calendar", "Open the official notice", "Open the Bid Room for this job",
      "What to hand in: 5 things this notice asks for", "the range from 8 past contracts", "The earlier contract that looks like this one", "Start 14-day free trial",
    ]) expect(text, line).toContain(line);
    expect(text).not.toContain("$");
    expect(html).not.toMatch(/<textarea|type="radio"/);
    const all = `${html}\n${handed(node).join("\n")}`;
    for (const secret of PAID) expect(all, secret).not.toContain(secret);
    const range = similarWorkFor(tender(), h.awards as AwardRow[], day(0))!;
    expect(range).toMatchObject({ valued: 8, middleHalf: true });
    for (const n of [range.low!, range.high!, range.median!, ...h.awards.map((a) => (a as AwardRow).amount!)]) {
      expect(all, String(n)).not.toMatch(new RegExp(`${n}|${n.toLocaleString("en-US")}`));
    }
    expect(h.log).not.toContain("start full tender");
  });

  it("counts only what is there", async () => {
    Object.assign(h, { check: null, awards: [], earlier: [] });
    const text = words(draw(await openRoom()));
    expect(text).toContain("a list of what's usual for this kind of job");
    expect(text).not.toMatch(/past contract|earlier contract/);
  });

  it("after a trial, still reads what they wrote, and nothing of the paid parts", async () => {
    h.session = session({ trial: { status: "ended", startedAt: "2026-12-01", endsAt: "2026-12-15", daysLeft: 0 } });
    h.room = page({ saved: true, stored: notes({ own: [{ id: "a", text: "Call the supplier", done: true }], decision: "go" }) });
    const node = await openRoom();
    const text = words(draw(node));
    for (const line of ["Your notes are kept", "Pricing", "I'm bidding", "1 of 9 ready", "$4,321 CAD", "Call the supplier (Ready)", "Call Dave back"]) expect(text, line).toContain(line);
    const all = `${text}\n${handed(node).join("\n")}`;
    for (const secret of PAID) expect(all, secret).not.toContain(secret);
    expect(draw(node)).not.toContain("<textarea");
  });
});

describe("who doesn't get a room", () => {
  it("sends an award notice, and a finished job with nothing in it, to the tender page", async () => {
    h.session = session(PRO);
    h.listed = tender({ slug: "past-roof-0-tora-901000" });
    expect(await goesTo(openRoom("past-roof-0-tora-901000"))).toBe("/rfps/past-roof-0-tora-901000");
    h.listed = tender({ status: "closed", deadline: day(-2) });
    expect(await goesTo(openRoom())).toBe(`/rfps/${SLUG}`);
    expect(await goesTo(openRoom(SLUG, "fr"))).toBe(`/fr/rfps/${SLUG}`);
    // Saved before it closed: they can still mark it won.
    h.room = page({ saved: true });
    expect(await goesTo(openRoom())).toBe("stayed");
    h.session = session();
    expect(await goesTo(openRoom())).toBe(`/rfps/${SLUG}`);
  });

  it("knows no such job, and sends a member with no company to set one up", async () => {
    Object.assign(h, { listed: null, room: null });
    expect(await goesTo(openRoom())).toContain("404");
    expect(await goesTo(openRoom("../x"))).toContain("404");
    h.session = session({ organization: null });
    expect(await goesTo(openRoom())).toBe("/onboarding");
  });

  it("says when this copy of the site has nowhere to keep it", async () => {
    h.session = session(PRO);
    h.db = null;
    expect(words(draw(await openRoom()))).toContain("The Bid Room isn't switched on here");
    h.demo = true;
    expect(words(draw(await openRoom()))).toContain("Sample copy: nothing you type here is kept.");
  });
});

describe("does it fit the company?", () => {
  const fit = async (company: { categoryIds: string[]; regionIds: string[] } | null, row: { categoryIds: string[]; regionId: string | null; province: string | null } | null) => {
    const { fitFor } = await import("@/lib/bid-room/facts");
    h.index = new Map(row ? [[SLUG, row]] : []);
    return fitFor(tender(), company && { ...company, projects: 0, references: 0 });
  };
  const toronto = { categoryIds: ["roof"], regionId: "to", province: "Ontario" };

  it.each([
    ["the city they serve", ["to"], toronto, "yes"], ["a city in the province they serve", ["on"], toronto, "yes"], ["another province", ["bc"], toronto, "no"],
    ["the whole province, when they serve one city in it", ["to"], { ...toronto, regionId: "on" }, "unknown"], ["all of Canada", ["to"], { ...toronto, regionId: "ca", province: null }, "yes"],
    ["another country", ["to"], { ...toronto, regionId: "tx", province: "Texas" }, "no"], ["nowhere in particular", ["to"], { ...toronto, regionId: null }, "unknown"], ["anywhere, with no areas on the profile", [], toronto, "unset"],
  ])("%s", async (_, regionIds, row, area) => {
    expect(await fit({ categoryIds: ["roof"], regionIds }, row)).toEqual({ trade: "yes", area });
  });

  it("the trade, and nothing it can't know", async () => {
    expect((await fit({ categoryIds: ["paint"], regionIds: ["to"] }, toronto)).trade).toBe("no");
    expect((await fit({ categoryIds: [], regionIds: ["to"] }, toronto)).trade).toBe("unset");
    expect((await fit({ categoryIds: ["paint"], regionIds: ["to"] }, { ...toronto, categoryIds: [] })).trade).toBe("unknown");
    expect(await fit(null, toronto)).toEqual({ trade: "unknown", area: "unknown" });
    expect(await fit({ categoryIds: ["roof"], regionIds: ["to"] }, null)).toEqual({ trade: "unknown", area: "unknown" });
  });
});

describe("My bids", () => {
  const saved = (slug: string, over: Partial<SavedRfpItem> = {}): SavedRfpItem => ({ rfpId: `id-${slug}`, slug, title: `Title ${slug}`, savedAt: "2026-12-01", status: "published", deadline: null, sourceType: "public_source", ...over });
  const summary = (over: Partial<RoomSummary> = {}): RoomSummary => ({ stage: "looking", decision: null, done: 0, total: 0, ...over });
  const show = async () => draw(await MyBids({ params: Promise.resolve({ lang: "en" }) }));
  /** What is in each group, in order. */
  const groups = (html: string) => Object.fromEntries(html.split('data-group="').slice(1).map((g) => [g.slice(0, g.indexOf('"')), [...g.matchAll(/data-bid="([^"]+)"/g)].map((m) => m[1])]));

  beforeEach(() => {
    h.saved = [
      saved("no-date"), saved("later-tor-1", { deadline: day(20) }), saved("soon-tor-2", { deadline: day(1) }), saved("sent-tor-3", { deadline: day(-3) }), saved("passed-tor-4", { deadline: day(5) }),
      saved("over-tor-5", { deadline: day(-9), status: "archived" }), saved("lobby", { deadline: day(-2), status: "expired", sourceType: "property_manager_direct" }), saved("past-roof-0-tora-901000", { deadline: day(-60) }),
    ];
    h.rooms = new Map([["sent-tor-3", summary({ stage: "sent", done: 9, total: 9 })], ["passed-tor-4", summary({ decision: "pass" })], ["lobby", summary({ stage: "won" })]]);
    h.board = [tender({ slug: "soon-tor-2", title: "Soon", deadline: day(1) }), tender({ slug: "later-tor-1", deadline: day(20) })];
  });

  it("puts the soonest first, sent ones on their own, and the finished ones last", async () => {
    h.session = session(PRO);
    const html = await show();
    expect(groups(html)).toEqual({
      working: ["soon-tor-2", "later-tor-1", "no-date"], waiting: ["sent-tor-3"], finished: ["passed-tor-4", "lobby", "over-tor-5", "past-roof-0-tora-901000"],
    });
    const text = words(html);
    for (const line of ["Closes tomorrow", "Toronto, Ontario · Roofing", "9 of 9 ready", "Passed", "Won"]) expect(text, line).toContain(line);
    expect(html).not.toContain('data-gate="my-bids"');
  });

  it("links to rooms and to pages that exist, never to one that is gone", async () => {
    h.session = session(PRO);
    const html = await show();
    const links = [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
    for (const slug of ["soon-tor-2", "later-tor-1", "no-date", "sent-tor-3", "lobby"]) expect(links).toContain(`/dashboard/saved-rfps/${slug}`);
    expect(links).toContain("/rfps/past-roof-0-tora-901000");
    expect(links).not.toContain("/rfps/lobby");
    expect(links).not.toContain("/dashboard/saved-rfps/past-roof-0-tora-901000");
    expect(links.filter((l) => l.startsWith("/api/bid-room/calendar"))).toHaveLength(3); // the open ones with a date
  });

  it("a free member keeps the list and the tender links; the rooms are Trade Pro", async () => {
    h.saved = [...(h.saved as SavedRfpItem[]), saved("gone", { deadline: day(-2), status: "expired", sourceType: "property_manager_direct" })];
    const html = await show();
    // A manager's job that ended has no page any more: its title is there, without a link.
    expect(html).toContain("Title gone");
    expect(html).not.toContain('href="/rfps/gone"');
    const links = [...html.matchAll(/<h3[^>]*><a[^>]*href="([^"]+)"/g)].map((m) => m[1]);
    expect(html).toContain('data-gate="my-bids"');
    expect(links).toContain("/rfps/soon-tor-2");
    // Their own notes from a trial still open.
    expect(links).toContain("/dashboard/saved-rfps/sent-tor-3");
    expect(links).toContain("/dashboard/saved-rfps/lobby");
  });

  it("says what went wrong, and keeps what it can", async () => {
    h.session = session(PRO);
    h.rooms = new Error("x");
    const html = await show();
    expect(groups(html).working).toContain("soon-tor-2");
    expect(words(html)).toContain("Nothing you wrote is lost.");
    h.saved = new Error("x");
    expect(await show()).toContain('role="status"');
    h.saved = [];
    expect(words(await show())).toContain("No bids yet");
  });
});
