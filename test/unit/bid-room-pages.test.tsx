import { createElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { AwardRow } from "@/lib/data/award-intel";
import type { RfpDetail, RfpListItem } from "@/lib/data/types";
import type { BidCheck } from "@/lib/bid-check/schema";
import type { SavedRfpItem } from "@/lib/d1/contracts";
import type { RoomCompany, RoomPage, RoomSummary, RoomTender } from "@/lib/bid-room/store";
import { similarWorkFor } from "@/lib/rfp-detail/similar-work";
import type { TownListing } from "@/lib/town-jobs/public-data";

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
  town: null as unknown,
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
vi.mock("@/lib/bid-room/store", async (original) => ({ ...(await original<typeof import("@/lib/bid-room/store")>()), bidRoomDb: () => h.db, loadRoom: () => read("room", () => h.room)(), listRooms: () => read("rooms", () => h.rooms)() }));
vi.mock("@/lib/data/rfps", async (original) => ({
  ...(await original<typeof import("@/lib/data/rfps")>()),
  getRfpTeaser: () => read("tender", () => h.listed)(), getFullRfp: () => read("full tender", () => h.full)(),
  getPublicTenderNoticeUrl: () => read("notice", () => h.notice)(), listRfps: async () => h.board,
}));
vi.mock("@/lib/town-jobs/public-data", async (original) => ({ ...(await original<typeof import("@/lib/town-jobs/public-data")>()), getTownListing: () => read("town", () => h.town)() }));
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
/** The job as the public board's shared copy has it. */
const tender = (over: Partial<RfpListItem> = {}): RfpListItem => ({
  slug: SLUG, title: "Fire Station 3 roof replacement", summary: "Public tender from City of Toronto. Replace the roof.", categories: ["Roofing"], regionName: "Toronto",
  propertyTypeName: null, city: "Toronto", province: "Ontario", deadline: day(6), isDemo: false, photoUrls: [], status: "open", sourceType: "public_source", ...over,
});
/** The same job as the database has it right now. */
const row = (over: Partial<RoomTender> = {}): RoomTender => ({
  title: "Fire Station 3 roof replacement", summary: null, deadline: day(6), open: true, sourceType: "public_source", city: "Toronto", province: "Ontario", regionName: "Toronto", categories: ["Roofing"], ...over,
});
const company = (over: Partial<RoomCompany> = {}): RoomCompany => ({ categoryIds: ["roof"], trades: ["Roofing"], regionIds: ["to"], projects: 2, references: 0, ...over });
const page = (over: Partial<RoomPage> = {}): RoomPage => ({ rfpId: "r1", saved: false, stored: null, company: company(), tender: row(), ...over });
const notes = (over = {}) => ({ rev: 3, room: { stage: "pricing" as const, decision: null, ticks: ["insurance"], own: [], price: 4321, notes: "Call Dave back", done: 1, total: 9, ...over } });
const check: BidCheck = {
  plainSummary: "", siteVisit: { status: "mandatory", detail: "Gate 4 at dawn" }, bonding: { status: "required", detail: "Eleven percent bond" }, insurance: { status: "required", detail: "Five million liability" },
  securityClearance: { status: "unknown", detail: "" }, licences: ["Heights ticket"], experience: "Three similar roofs", setAside: "", submission: "Through the Ariba portal", watchOuts: ["Station stays open"],
};
const award = (amount: number, winner: string, i: number): AwardRow => ({ categories: ["Roofing"], regionName: "Toronto", province: "Ontario", market: "CA", amount, winner, winnerSlug: null, date: day(-30 * (i + 1)) });
const org = { id: "o1", name: "Fixture Roofing", slug: "fixture-roofing", organization_type: "trade_company", status: "active", profile_status: "approved", province: "Ontario", country: "Canada", insurance_status: null as string | null, wsib_status: null as string | null };
const session = (over: Record<string, unknown> = {}) => ({
  userId: "u1", paid: false, hasTradeAccess: false, hasIntelAccess: false, trial: { status: "none", startedAt: null, endsAt: null, daysLeft: 0 },
  profile: { primary_role: "trade", onboarding_completed: true, status: "active" },
  organization: org,
  ...over,
});
const PRO = { hasTradeAccess: true, paid: true };
const TRIAL_ENDED = { trial: { status: "ended", startedAt: "2026-12-01", endsAt: "2026-12-15", daysLeft: 0 } };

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
    log: [], session: session(), demo: false, db: {}, listed: tender(), full: null, check, changes: [], notice: "https://notice.example.test/1", town: null, room: page(),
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
/** The reads in the order they went out, one list for each wait. */
const waves = () => {
  const out: string[][] = [[]];
  let ended = false;
  for (const line of h.log) {
    if (line.startsWith("end ")) { ended = true; continue; }
    if (ended) { out.push([]); ended = false; }
    out.at(-1)!.push(line.slice(6));
  }
  return out.map((w) => w.sort());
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
      "Gate 4 at dawn", "Eleven percent bond", "Five million liability", "1 of", "Usually asked for in Ontario", "Read every addendum", "What similar work sold for", "Alpha Roofing", "Epsilon Roofing", "Call Dave back",
      "Your bid goes to the buyer, not to PMRFP.", "Through the Ariba portal", "Make a capability sheet",
    ]) expect(text, line).toContain(line);
    expect(html).toContain('href="https://notice.example.test/1"');
    expect(html).toContain(`href="/api/bid-room/calendar?bid=${SLUG}&amp;lang=en"`);
    expect(html).toContain('value="4,321"');
  });

  it("asks the database for everything at once: two waves, never one after another", async () => {
    await openRoom();
    expect(waves()).toEqual([["changes", "checklist", "member", "notice", "tender"], ["full tender", "room"]]);
  });

  it("keeps what they write out of screen recordings, while they work and after a trial", async () => {
    // Microsoft Clarity blanks out the words inside data-clarity-mask="True": the page's outermost box carries it, so nothing is missed.
    h.room = page({ saved: true, stored: notes() });
    for (const member of [session(PRO), session(TRIAL_ENDED)]) {
      h.session = member;
      const html = draw(await openRoom());
      expect(html).toContain("Call Dave back");
      expect(html).toMatch(/^<div data-clarity-mask="True">/);
    }
  });

  it("a manager's job: what they asked for, the site visit, and their contact only when they made it public", async () => {
    h.listed = tender({ slug: "lobby", title: "Lobby painting", summary: "Two coats.", sourceType: "property_manager_direct" });
    h.check = null;
    const full = { id: "r1", scope: "FULL SCOPE", requirements: "Work Saturdays only.", siteVisitDate: day(3), submissionInstructions: "Email a quote.", contactVisibility: "public_contact", contactName: "Pat Manager", contactEmail: "pat@example.test", contactPhone: null } as unknown as RfpDetail;
    h.full = full;
    const html = draw(await openRoom("lobby"));
    const text = words(html);
    for (const line of ["This job asks for", "Work Saturdays only.", "Go to the site visit", "Email a quote.", "Pat Manager", "Open the job page", "This job was posted on PMRFP."]) expect(text, line).toContain(line);
    expect(text).not.toMatch(/exact time|Read from the notice by AI|to the buyer, not to PMRFP|addendum/i);
    expect(html).toContain('href="/rfps/lobby"');
    h.full = { ...full, contactVisibility: "pmrfp_mediated" };
    expect(JSON.stringify(handed(await openRoom("lobby")))).not.toMatch(/Pat Manager|pat@example/);
  });

  it("a job that has left the board still opens from their own record, with no dead link", async () => {
    Object.assign(h, { listed: null, check: null, notice: null });
    h.room = page({ saved: true, stored: notes({ stage: "sent" }), tender: row({ title: "Lobby painting", summary: "Two coats.", sourceType: "property_manager_direct", deadline: day(9), open: false }) });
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

  it("names only the trades that are really theirs", async () => {
    h.listed = tender({ categories: ["Roofing", "Painting"] });
    h.index = new Map([[SLUG, { categoryIds: ["roof", "paint"], regionId: "to", province: "Ontario" }]]);
    const text = words(draw(await openRoom()));
    expect(text).toContain("It's filed under your trade: Roofing.");
    // The top of the page still says what the tender itself is about.
    expect(text).toContain("Roofing, Painting");
    h.room = page({ company: company({ categoryIds: ["pave"], trades: ["Paving"] }) });
    expect(words(draw(await openRoom()))).toContain("It's filed under Roofing, Painting, which isn't on your profile.");
  });

  it("takes a no on the profile for a no", async () => {
    const paperwork = (html: string) => words(html.slice(html.indexOf('data-part="paperwork"'), html.indexOf('data-part="send"')));
    h.session = session({ ...PRO, organization: { ...org, insurance_status: "No", wsib_status: "Expired" } });
    let html = draw(await openRoom());
    for (const line of ["No insurance on your profile yet.", "No workers' compensation on your profile yet."]) expect(words(html), line).toContain(line);
    // Their own words stay, with the way to change them.
    expect(paperwork(html)).toMatch(/Insurance No Add it Workers' compensation Expired Add it/);
    h.session = session({ ...PRO, organization: { ...org, insurance_status: "Insured, $5M", wsib_status: "No. 1234567" } });
    html = draw(await openRoom());
    for (const line of ["Insurance is on your profile.", "Workers' compensation is on your profile."]) expect(words(html), line).toContain(line);
    expect(paperwork(html)).toMatch(/No\. 1234567/);
    expect(paperwork(html)).not.toContain("Add it");
  });

  it("every gap has a link to where it can be filled in, for a U.S. company too", async () => {
    const add = async (country: string, province: string) => {
      h.session = session({ ...PRO, organization: { ...org, country, province } });
      return [...draw(await openRoom()).matchAll(/href="(\/dashboard\/company[^"]*)"/g)].map((m) => m[1]).sort();
    };
    // On the sign and in the paperwork.
    expect(await add("Canada", "Ontario")).toEqual(["insurance", "insurance", "wsib", "wsib"].map((step) => `/dashboard/company/finish?step=${step}`));
    // The one-question page never asks a U.S. company about workers' compensation: that link would open something else.
    expect(await add("United States", "Texas")).toEqual(["/dashboard/company", "/dashboard/company", "/dashboard/company/finish?step=insurance", "/dashboard/company/finish?step=insurance"]);
  });

  it("names the buyer in the page's language, as the tender page does", async () => {
    const top = async (slug: string, lang: string) => words(draw(await openRoom(slug, lang))).slice(0, 400);
    const past = h.earlier[0] as object;
    for (const [slug, summary, en, fr, es] of [
      ["roof-repair-nyc-20261201", "New York, NY. Roof repair.", "City of New York", "Ville de New York", "Ciudad de Nueva York"],
      ["roof-repair-afo-7000123", "Austin, TX. Roof repair.", "City of Austin", "Ville d'Austin", "Ciudad de Austin"],
      [SLUG, "Public tender from Hydro One. Replace the roof.", "Hydro One", "Hydro One", "Hydro One"],
    ]) {
      const us = slug !== SLUG;
      h.listed = tender({ slug, summary, ...(us && { city: null, province: "Texas", regionName: "Texas" }) });
      expect(await top(slug, "en"), slug).toContain(`${en} ·`);
      expect(await top(slug, "fr"), slug).toContain(`${fr} ·`);
      expect(await top(slug, "es"), slug).toContain(`${es} ·`);
      // Past awards name the buyer in English: the French page still finds them.
      h.earlier = [{ ...past, buyer: en, ...(us && { country: "US", currency: "USD", province: "Texas", city: null }) }];
      expect(words(draw(await openRoom(slug, "fr"))), slug).toContain("Epsilon Roofing Ltd.");
    }
  });

  it("what our own importer wrote is never shown as the notice's words", async () => {
    h.check = null;
    h.full = { submissionInstructions: "See the official notice for how to submit.", requirements: "Lowest price", siteVisitDate: null } as unknown as RfpDetail;
    for (const slug of [SLUG, "snow-removal-ottawa-cb-cb-123-4567890", "boiler-repair-nyc-20261201"]) {
      h.listed = tender({ slug });
      expect(words(draw(await openRoom(slug))), slug).not.toMatch(/The notice says|See the official notice for how|Lowest price/);
    }
  });

  it("a U.S. federal notice's own requirements are shown", async () => {
    h.check = null;
    const slug = `roof-repair-us-${"a1".repeat(16)}`;
    h.listed = tender({ slug, summary: "Roof repair for an agency.", city: null, province: "Texas", regionName: "Texas" });
    h.full = { requirements: "Total small business set-aside.", submissionInstructions: null, siteVisitDate: null } as unknown as RfpDetail;
    expect(words(draw(await openRoom(slug)))).toContain("Total small business set-aside.");
  });

  it("expects French papers from a Quebec buyer, not from a federal one in Quebec", async () => {
    const french = "Expect the documents and forms to be in French.";
    const quebec = { summary: "Toiture.", city: "Sherbrooke", province: "Quebec", regionName: "Quebec" };
    h.listed = tender({ slug: "refection-toiture-qc-20012345", ...quebec });
    expect(words(draw(await openRoom("refection-toiture-qc-20012345")))).toContain(french);
    // CanadaBuys comes out in both languages, wherever the work is.
    h.listed = tender({ slug: "roof-repair-cb-cb-123-4567890", ...quebec });
    expect(words(draw(await openRoom("roof-repair-cb-cb-123-4567890")))).not.toContain(french);
  });
});

describe("the last day", () => {
  beforeEach(() => { h.session = session(PRO); });

  it("is open until midnight in Toronto, whatever the board's shared copy says", async () => {
    // The shared copy can be up to half an hour old, or wrong about the day.
    h.listed = tender({ deadline: day(0), status: "closed" });
    h.room = page({ tender: row({ deadline: day(0) }) });
    const html = draw(await openRoom());
    expect(words(html)).toContain("Closes today");
    expect(words(html)).toContain("Should you bid?");
    expect(html).toContain("/api/bid-room/calendar");
    h.session = session();
    expect(words(draw(await openRoom()))).toMatch(/Closes today.*Open the Bid Room for this job/);
  });

  describe("on the closing evening, after midnight in Toronto", () => {
    const DAY = "2026-12-31";
    const BC = { city: "Victoria", province: "British Columbia", regionName: "British Columbia", deadline: DAY };
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date("2027-01-01T05:30:00Z")); // 9:30 pm on December 31 in Victoria
    });
    afterEach(() => vi.useRealTimers());

    it("a western job is still open, as on the board", async () => {
      h.listed = tender(BC);
      h.room = page({ tender: row(BC) });
      const html = draw(await openRoom());
      expect(words(html)).toContain("Closes today");
      expect(words(html)).toContain("Should you bid?");
      expect(words(html)).not.toContain("This job has closed.");
      expect(html).toContain("/api/bid-room/calendar");
      // Off the board, from their own record.
      h.listed = null;
      expect(words(draw(await openRoom()))).toContain("Closes today");
    });

    it("a listing made from their own record is open or closed by the same clock", async () => {
      const { listingFromRoom } = await import("@/lib/bid-room/facts");
      expect(listingFromRoom("x", row(BC)).status).toBe("open");
      expect(listingFromRoom("x", row({ deadline: DAY })).status).toBe("closed");
      expect(listingFromRoom("x", row({ ...BC, open: false })).status).toBe("closed");
    });

    it("an Ontario job has closed, and the page gives the day", async () => {
      h.listed = tender({ deadline: DAY, status: "closed" });
      h.room = page({ saved: true, stored: notes(), tender: row({ deadline: DAY }) });
      const text = words(draw(await openRoom()));
      expect(text).toContain("This job has closed.");
      expect(text).toContain("December 31, 2026");
    });

    it("a western job that ended early never shows its date as the day it closed", async () => {
      h.listed = null;
      h.room = page({ saved: true, stored: notes(), tender: row({ ...BC, sourceType: "property_manager_direct", open: false }) });
      const text = words(draw(await openRoom()));
      expect(text).toContain("This job has closed.");
      expect(text).not.toContain("December 31, 2026");
    });
  });

  it("is over the day after, also when nobody has closed the job yet", async () => {
    h.listed = tender({ deadline: day(-1), status: "open" });
    h.room = page({ saved: true, stored: notes(), tender: row({ deadline: day(-1) }) });
    const text = words(draw(await openRoom()));
    expect(text).toContain("This job has closed. Your notes stay here.");
    expect(text).not.toContain("Should you bid?");
  });

  it("comes early when the buyer gave the job away", async () => {
    // The shared copy can be half an hour behind the database.
    h.listed = tender({ sourceType: "property_manager_direct", slug: "lobby" });
    h.room = page({ saved: true, stored: notes({ stage: "sent" }), tender: row({ sourceType: "property_manager_direct", open: false }) });
    expect(words(draw(await openRoom("lobby")))).toContain("This job has closed.");
  });
});

describe("a town's own post", () => {
  const slug = "park-washroom-painting";
  const post = (over = {}): TownListing => ({
    post: { id: "r1", slug, title: "Park washroom painting", buyer_name: "Town of Bracebridge", post_kind: "quote_request", official_url: null, official_portal: null, ...over } as TownListing["post"],
    qa: [], addenda: [], history: [], sealed: null, award: null,
  });
  beforeEach(() => {
    h.session = session(PRO);
    h.listed = tender({ slug, title: "Park washroom painting", summary: "Paint two washrooms.", sourceType: "public_buyer_direct", city: "Bracebridge", regionName: "Muskoka" });
    h.room = page({ tender: row({ sourceType: "public_buyer_direct" }) });
    Object.assign(h, { check: null, notice: null });
  });

  it("a request for quotes is answered on PMRFP, and the town is named", async () => {
    h.town = post();
    const html = draw(await openRoom(slug));
    const text = words(html);
    expect(text).toContain("Town of Bracebridge · Bracebridge, Ontario");
    expect(text).toContain("This job was posted on PMRFP. Its page is where you answer it.");
    expect(text).not.toMatch(/official notice|to the buyer, not to PMRFP|Read every addendum/);
    expect(html).toContain(`href="/rfps/${slug}"`);
    expect(waves()).toEqual([["changes", "checklist", "member", "notice", "tender"], ["full tender", "room", "town"]]);
  });

  it("a formal tender goes to the town's portal, never to PMRFP", async () => {
    h.town = post({ post_kind: "tender_mirror", official_url: "https://bids.example.test/77", official_portal: "Bids and Tenders" });
    const html = draw(await openRoom(slug));
    const text = words(html);
    expect(text).toContain("Bid on Bids and Tenders");
    expect(html).toContain('href="https://bids.example.test/77"');
    expect(text).not.toContain("Its page is where you answer it");
    expect(text).toContain("Read every addendum");
  });

  it("the town's latest addendum stands on top, with its own words and the moved date", async () => {
    h.town = {
      ...post(),
      addenda: [
        { number: 1, body: "Use low-odour paint.", official_url: null, old_deadline: null, new_deadline: null, created_at: `${day(-5)}T15:00:00Z` },
        { number: 2, body: "Two more doors were added.", official_url: null, old_deadline: day(2), new_deadline: day(6), created_at: `${day(-1)}T15:00:00Z` },
      ],
      history: [{ from: day(2), to: day(6), at: `${day(-1)}T15:00:00Z` }],
    } as unknown as TownListing;
    const html = draw(await openRoom(slug));
    const text = words(html);
    for (const line of ["Closing date moved from", "Addendum 2", "Two more doors were added."]) expect(text, line).toContain(line);
    expect(text).not.toContain("Use low-odour paint.");
    expect(html).toContain(`href="/rfps/${slug}#addenda"`);
  });

  it("still opens when the town's part can't be read", async () => {
    const html = draw(await openRoom(slug));
    expect(html).toContain("<textarea");
    expect(words(html)).toContain("Park washroom painting");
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

  it("offers the earlier contract's winner and price only when the room will show them", async () => {
    const past = h.earlier[0] as object;
    const line = async (over: object) => {
      h.session = session();
      h.earlier = [{ ...past, ...over }];
      const offer = words(draw(await openRoom())).match(/The earlier contract that looks like this one[^.]*?(?= Your price)/)?.[0].trim() ?? null;
      h.session = session(PRO);
      const shown = words(draw(await openRoom())).match(/Awarded [^.]*(?:\.[^.]*)?\./)?.[0];
      return [offer, shown];
    };
    expect(await line({})).toEqual(["The earlier contract that looks like this one: who won it, and for how much", expect.stringMatching(/Epsilon Roofing Ltd\. on .*/)]);
    // Most Toronto notices name the winner and not the price, and a winner who looks like a person is never named.
    expect((await line({ amount: null }))[0]).toBe("The earlier contract that looks like this one, and who won it");
    expect((await line({ winner: null }))[0]).toBeNull();
    expect((await line({ winner: null, amount: null }))[0]).toBeNull();
  });

  it("after a trial, still reads what they wrote, and nothing of the paid parts", async () => {
    h.session = session(TRIAL_ENDED);
    h.room = page({ saved: true, stored: notes({ own: [{ id: "a", text: "Call the supplier", done: true }], decision: "go", price: 4321.5 }) });
    const node = await openRoom();
    const text = words(draw(node));
    for (const line of ["Your notes are kept", "Pricing", "I'm bidding", "1 of 9 ready", "$4,321.50 CAD", "Call the supplier (Ready)", "Call Dave back"]) expect(text, line).toContain(line);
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
    const over = row({ deadline: day(-2), open: false });
    h.room = page({ tender: over });
    expect(await goesTo(openRoom())).toBe(`/rfps/${SLUG}`);
    expect(await goesTo(openRoom(SLUG, "fr"))).toBe(`/fr/rfps/${SLUG}`);
    // Saved before it closed: they can still mark it won.
    h.room = page({ saved: true, tender: over });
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
  const fit = async (own: { categoryIds: string[]; regionIds: string[] } | null, on: { categoryIds: string[]; regionId: string | null; province: string | null } | null) => {
    const { fitFor } = await import("@/lib/bid-room/facts");
    h.index = new Map(on ? [[SLUG, on]] : []);
    return fitFor(tender(), own && company(own));
  };
  const toronto = { categoryIds: ["roof"], regionId: "to", province: "Ontario" };

  it.each([
    ["the city they serve", ["to"], toronto, "yes"], ["a city in the province they serve", ["on"], toronto, "yes"], ["another province", ["bc"], toronto, "no"],
    ["the whole province, when they serve one city in it", ["to"], { ...toronto, regionId: "on" }, "unknown"], ["all of Canada", ["to"], { ...toronto, regionId: "ca", province: null }, "yes"],
    ["another country", ["to"], { ...toronto, regionId: "tx", province: "Texas" }, "no"], ["nowhere in particular", ["to"], { ...toronto, regionId: null }, "unknown"], ["anywhere, with no areas on the profile", [], toronto, "unset"],
  ])("%s", async (_, regionIds, on, area) => {
    expect(await fit({ categoryIds: ["roof"], regionIds }, on)).toEqual({ trade: "yes", area });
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
  const summary = (slug: string, over: Partial<RoomSummary> = {}): [string, RoomSummary] => [slug, { stage: "looking", decision: null, done: 0, total: 0, job: saved(slug), ...over }];
  const show = async () => draw(await MyBids({ params: Promise.resolve({ lang: "en" }) }));
  /** What is in each group, in order. */
  const groups = (html: string) => Object.fromEntries(html.split('data-group="').slice(1).map((g) => [g.slice(0, g.indexOf('"')), [...g.matchAll(/data-bid="([^"]+)"/g)].map((m) => m[1])]));
  const card = (html: string, slug: string) => words(html.split("<article").find((a) => a.includes(`data-bid="${slug}"`)) ?? "");

  beforeEach(() => {
    h.saved = [
      saved("no-date"), saved("later-tor-1", { deadline: day(20) }), saved("soon-tor-2", { deadline: day(1) }), saved("sent-tor-3", { deadline: day(-3) }), saved("passed-tor-4", { deadline: day(5) }),
      saved("over-tor-5", { deadline: day(-9), status: "archived" }), saved("lobby", { deadline: day(-2), status: "expired", sourceType: "property_manager_direct" }), saved("past-roof-0-tora-901000", { deadline: day(-60) }),
    ];
    h.rooms = new Map([summary("sent-tor-3", { stage: "sent", done: 9, total: 9 }), summary("passed-tor-4", { decision: "pass" }), summary("lobby", { stage: "won" })]);
    h.board = [tender({ slug: "soon-tor-2", title: "Soon", deadline: day(1) }), tender({ slug: "later-tor-1", deadline: day(20) })];
  });

  it("puts the soonest first, sent ones on their own, and the finished ones last", async () => {
    h.session = session(PRO);
    const html = await show();
    expect(groups(html)).toEqual({
      working: ["soon-tor-2", "later-tor-1", "no-date"], waiting: ["sent-tor-3"], finished: ["passed-tor-4", "lobby", "over-tor-5", "past-roof-0-tora-901000"],
    });
    const text = words(html);
    for (const line of ["Closes tomorrow", "Toronto, Ontario · Roofing", "Passed", "Won"]) expect(text, line).toContain(line);
    expect(html).not.toContain('data-gate="my-bids"');
    expect(waves()).toEqual([["member"], ["rooms", "saved"]]);
  });

  it("rushes nobody about a bid that is sent, or a job they passed on", async () => {
    h.session = session(PRO);
    const about = { done: 2, total: 9 };
    h.saved = ["pricing-tor-1", "sent-tor-3", "passed-tor-4"].map((slug) => saved(slug, { deadline: day(1) }));
    h.rooms = new Map([summary("pricing-tor-1", { stage: "pricing", ...about }), summary("sent-tor-3", { stage: "sent", ...about }), summary("passed-tor-4", { decision: "pass", ...about })]);
    const html = await show();
    const urgent = (slug: string) => html.split("<article").find((a) => a.includes(`data-bid="${slug}"`))?.match(/class="(pf-tile )?now"/g)?.length ?? 0;
    // The date is said on all three. Red, and what's ready, only where there is still something to do.
    for (const slug of ["pricing-tor-1", "sent-tor-3", "passed-tor-4"]) expect(card(html, slug), slug).toContain("Closes tomorrow");
    expect(card(html, "pricing-tor-1")).toContain("2 of 9 ready");
    expect(urgent("pricing-tor-1")).toBe(2);
    for (const slug of ["sent-tor-3", "passed-tor-4"]) {
      expect(card(html, slug), slug).not.toContain("ready");
      expect(urgent(slug), slug).toBe(0);
    }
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

  it("keeps a job they wrote about, bookmark or not, and never takes it off with one tap", async () => {
    h.session = session(PRO);
    h.rooms = new Map([...(h.rooms as Map<string, RoomSummary>), summary("unsaved-tor-9", { stage: "pricing", job: saved("unsaved-tor-9", { title: "Only in a room", deadline: day(3) }) })]);
    const html = await show();
    expect(groups(html).working).toEqual(["soon-tor-2", "unsaved-tor-9", "later-tor-1", "no-date"]);
    expect(card(html, "unsaved-tor-9")).toMatch(/Only in a room.*Pricing.*Open Bid Room/);
    for (const slug of ["unsaved-tor-9", "sent-tor-3", "passed-tor-4", "lobby"]) expect(card(html, slug), slug).not.toContain("Remove");
    for (const slug of ["soon-tor-2", "no-date", "over-tor-5"]) expect(card(html, slug), slug).toContain("Remove");
    // One job, one card.
    expect(html.match(/data-bid="sent-tor-3"/g)).toHaveLength(1);
  });

  it("counts the last day by Toronto's clock, and believes the database over the shared copy", async () => {
    h.session = session(PRO);
    h.rooms = new Map();
    h.saved = [saved("today-tor-1", { deadline: day(0) }), saved("given-away", { deadline: day(4), status: "awarded", sourceType: "property_manager_direct" }), saved("yesterday-tor-2", { deadline: day(-1) })];
    h.board = [tender({ slug: "today-tor-1", deadline: day(0), status: "closed" }), tender({ slug: "given-away", deadline: day(4), status: "open", sourceType: "property_manager_direct" })];
    const html = await show();
    expect(groups(html)).toEqual({ working: ["today-tor-1"], finished: ["given-away", "yesterday-tor-2"] });
    expect(card(html, "today-tor-1")).toContain("Closes today");
  });

  it("counts a western job's last day by its own clock, like the room and the board", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date("2027-01-01T05:30:00Z")); // 12:30 am in Toronto, 9:30 pm on December 31 in Vancouver
      h.session = session(PRO);
      h.rooms = new Map();
      h.saved = [saved("west", { deadline: "2026-12-31" }), saved("east-tor-1", { deadline: "2026-12-31" })];
      h.board = [tender({ slug: "west", province: "British Columbia", deadline: "2026-12-31" }), tender({ slug: "east-tor-1", deadline: "2026-12-31", status: "closed" })];
      const html = await show();
      expect(groups(html)).toEqual({ working: ["west"], finished: ["east-tor-1"] });
      expect(card(html, "west")).toContain("Closes today");
    } finally {
      vi.useRealTimers();
    }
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

  it("says what went wrong once, and keeps what it can", async () => {
    h.session = session(PRO);
    const rooms = h.rooms;
    const said = (html: string) => html.match(/role="status"/g)?.length ?? 0;
    // Only the rooms failed: the saved jobs are there.
    h.rooms = new Error("x");
    const noRooms = await show();
    expect(groups(noRooms).working).toContain("soon-tor-2");
    expect(words(noRooms)).toContain("Nothing you wrote is lost.");
    expect(said(noRooms)).toBe(1);
    // Only the saved list failed: the jobs with a room are there.
    Object.assign(h, { saved: new Error("x"), rooms });
    const noList = await show();
    expect(noList).toContain('data-bid="sent-tor-3"');
    expect(said(noList)).toBe(1);
    // Both failed. That is not "No bids yet".
    h.rooms = new Error("x");
    const neither = await show();
    expect(said(neither)).toBe(1);
    expect(words(neither)).not.toContain("No bids yet");
    Object.assign(h, { saved: [], rooms: new Map() });
    expect(words(await show())).toContain("No bids yet");
  });
});
