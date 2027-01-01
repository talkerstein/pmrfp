import "server-only";
/**
 * What the plugin's tools read and change: the connected member's own bids,
 * by the same rules and from the same shared copies as My bids and the Bid
 * Room (dashboard/saved-rfps). Every read and write is for the member the
 * gate let in; nothing here takes a member or a company from the question.
 *
 * Trade Pro (or a running trial) gets the checklist, past prices, and every
 * change to a Bid Room. A free member reads their list, their matches and
 * what they wrote themselves, and can save a job.
 */
import { randomUUID } from "node:crypto";
import { loadCompanyMatches } from "@/lib/alerts/match-server";
import { getBidCheckBySlug } from "@/lib/bid-check/data";
import type { BidCheck } from "@/lib/bid-check/schema";
import { checklistFor, type CheckItem } from "@/lib/bid-room/build";
import { listingFromRoom, pastPrices, tenderFacts, type TenderFacts } from "@/lib/bid-room/facts";
import { cleanPrice, emptyRoom, groupOf, LIMITS, oneLine, parseRoom, progressOf, sameRoom, type BidGroup, type Room, type Stage } from "@/lib/bid-room/model";
import { bidState, byClosing } from "@/lib/bid-room/my-bids";
import { bidJobs, listRooms, loadRoom, saveRoom, type RoomPage, type SaveResult } from "@/lib/bid-room/store";
import { D1ApiError, parseSaveInput } from "@/lib/d1/contracts";
import { loadSavedRfps } from "@/lib/d1/saved-page";
import { readVpsRfpDetail } from "@/lib/d1/vps-rfp-detail";
import { closingDayPassed, daysLeft } from "@/lib/data/closing-day";
import { isPastContract } from "@/lib/data/fomo";
import { torontoToday } from "@/lib/data/monthly-winners-load";
import { WINDOW_MONTHS } from "@/lib/data/price-benchmarks";
import { getRfpTeaser, listRfps } from "@/lib/data/rfps";
import type { RfpListItem } from "@/lib/data/types";
import { isGcPackage } from "@/lib/gc/packages";
import { loadRfpChanges } from "@/lib/rfp-detail/changes";
import type { SimilarWork } from "@/lib/rfp-detail/similar-work";
import { cleanTenderTitle } from "@/lib/seo/rfp-meta";
import { getTownListing, type TownListing } from "@/lib/town-jobs/public-data";
import { isTownSource } from "@/lib/town-jobs/rules";
import { getAccountGeo } from "@/lib/visitor-geo.server";
import { getDictionary } from "@/i18n/dictionaries";
import { changeSavedRfp } from "../../../workers/d1-api/saved-rfps";
import { appName, assistantOrigin } from "./apps";
import { whereItBroke, type Caller } from "./gate";
import { quote, quoteName } from "./quote";

const MOST_BIDS = 50;
const MOST_JOBS = 25;
/** More than a checklist has lines: an assistant may tick them all at the same moment, and each round lets one of them through. */
const TRIES = 20;
/** Letters of a notice's own requirements, where the end matters as much as the start. */
const LONG = 600;

/** Why something wasn't done, in a sentence the assistant can read out. */
export class Sorry extends Error {}

const words = () => getDictionary("en").bidRoom;
const page = (path: string) => `${assistantOrigin()}${path}`;
const day = (date: string | null | undefined) => date?.slice(0, 10) ?? null;
/** A job can end before its closing date (filled, or withdrawn). Then that date says nothing true. */
const closingDay = (deadline: string | null, province: string | null | undefined, closed: boolean) => (closed && !closingDayPassed(deadline, province) ? null : day(deadline));
const placeOf = (j: Pick<RfpListItem, "city" | "province" | "regionName"> | undefined) =>
  j && quote([j.city, j.province].filter(Boolean).join(", ") || j.regionName, 80);

/** A paid part, asked for by a member without the plan. One plain sentence: no price and no link to buy. */
function needsPro(c: Caller, what: string): void {
  if (!c.member.hasTradeAccess) throw new Sorry(`${what} part of Trade Pro on PMRFP, which this company doesn't have right now.`);
}

const ORDER: readonly BidGroup[] = ["working", "waiting", "finished"];

/** "What am I bidding on?", "what closes this week?" */
export async function listMyBids(c: Caller, a: { include_finished?: boolean }) {
  const [saved, rooms] = await Promise.all([loadSavedRfps(c.member.userId), listRooms(c.db, c.member.userId)]);
  const jobs = bidJobs(saved, rooms);
  const board = new Map(jobs.size ? (await listRfps().catch(() => [])).map((r) => [r.slug, r]) : []);
  const all = [...jobs.values()].map((s) => {
    const listed = board.get(s.slug);
    const room = rooms.get(s.slug) ?? null;
    const state = bidState(s, listed);
    return { ...state, slug: s.slug, listed, room, group: groupOf(room, state.closed) };
  });
  const [working, waiting, finished] = ORDER.map((g) => all.filter((b) => b.group === g).sort(byClosing));
  const asked = [...working, ...waiting, ...(a.include_finished ? finished.reverse() : [])];
  return {
    bids: asked.slice(0, MOST_BIDS).map((b) => ({
      job: b.slug,
      quoted_from_notice: { title: quote(b.title), place: placeOf(b.listed) },
      closes: closingDay(b.deadline, b.listed?.province, b.closed),
      days_left: b.closed ? null : b.days,
      closed: b.closed || undefined,
      group: b.group,
      stage: b.room?.stage ?? "looking",
      your_call: b.room?.decision ? words().decide[b.room.decision] : undefined,
      checklist_ready: b.room?.total ? `${b.room.done} of ${b.room.total}` : undefined,
    })),
    ...(asked.length > MOST_BIDS ? { not_shown: asked.length - MOST_BIDS } : {}),
    ...(!a.include_finished && finished.length ? { finished_not_listed: finished.length } : {}),
    page: page("/dashboard/saved-rfps"),
  };
}

interface Job {
  slug: string;
  tender: RfpListItem;
  /** The member's own room on it, straight from the database. */
  room: RoomPage;
  closed: boolean;
}

/** One job this member can see, by the Bid Room page's own rules. */
async function findJob(c: Caller, slug: string): Promise<Job> {
  const [listed, room] = await Promise.all([
    getRfpTeaser(slug, { archived: true }),
    loadRoom(c.db, { userId: c.member.userId, orgId: c.member.organization.id, slug }),
  ]);
  if (!room) throw new Sorry("PMRFP has no job with that id for this member. list_my_bids and find_jobs_for_my_company give the ids.");
  const tender = listed ?? listingFromRoom(slug, room.tender);
  if (isPastContract(tender)) throw new Sorry("That's a contract somebody already won, so there's nothing to bid on. find_jobs_for_my_company gives the open jobs.");
  return { slug, tender, room, closed: !room.tender.open || closingDayPassed(tender.deadline, tender.province) };
}

interface Bid extends Job {
  facts: TenderFacts;
  buyer: string | null | undefined;
  /** The notice as read by AI. Null without Trade Pro. */
  check: BidCheck | null;
  /** The job as its poster typed it. Without Trade Pro only a town's own post, which is free to read on its page too. */
  typed: { requirements: string | null; submission_instructions: string | null } | null;
  /** A town's own post, with what it added since. */
  town: TownListing | null;
  /** The buyer has a notice of its own somewhere else, and that is where a bid goes. False: the job lives on PMRFP only. */
  official: boolean;
  /** "What to hand in", line for line as the Bid Room shows it. Empty without Trade Pro. */
  list: CheckItem[];
}

async function openBid(c: Caller, slug: string): Promise<Bid> {
  const pro = c.member.hasTradeAccess;
  // Neither needs the job itself, so neither waits for it.
  const reads = Promise.all([
    pro ? getBidCheckBySlug(slug).catch(() => null) : null,
    pro ? readVpsRfpDetail(slug, c.member.userId).catch(() => null) : null,
  ]);
  const job = await findJob(c, slug);
  if (job.closed && !job.room.stored && !(pro && job.room.saved)) {
    throw new Sorry(job.room.saved
      ? "That job is closed. It's still on the member's My bids, but its Bid Room is part of Trade Pro on PMRFP, which this company doesn't have right now."
      : "That job is closed, and it isn't on the member's My bids.");
  }
  const [[check, detail], facts, town] = await Promise.all([
    reads,
    tenderFacts(job.tender, "en"),
    isTownSource(job.tender.sourceType) ? getTownListing(slug).catch(() => null) : null,
  ]);
  const official = facts.isPublic || town?.post.post_kind === "tender_mirror";
  const typed = detail?.item ?? (town && !official ? town.post : null);
  const list = pro ? checklistFor(check, facts.prepare, official) : [];
  // A private job's site visit is a date on the job, not a line someone read out of a notice.
  const visit = day(detail?.item.site_visit_date);
  if (visit && !list.some((i) => i.id === "siteVisit")) list.unshift({ id: "siteVisit", from: "notice", stated: visit });
  const kinds = getDictionary("en").board.detail.facts;
  const buyer = facts.isPublic ? facts.buyer : facts.publicBuyer ? town?.post.buyer_name : isGcPackage(job.tender) ? kinds.gc : kinds.pm;
  return { ...job, facts, buyer, check, typed, town, official, list };
}

const currencyOf = (b: Bid) => (b.facts.country === "US" ? "USD" : "CAD");

/** Low, middle and high of similar contracts, or null with too few prices on record to say anything. */
function rangeOf(s: SimilarWork | null) {
  return s && s.low !== null && s.median !== null && s.high !== null
    ? { low: s.low, middle: s.median, high: s.high, low_to_high_covers: s.middleHalf ? "the middle half of them" : "all of them", currency: s.currency }
    : null;
}

/** One bid in full. */
export async function getBidRoom(c: Caller, a: { job: string }) {
  const [bid, changes] = await Promise.all([openBid(c, a.job), loadRfpChanges(a.job)]);
  const pro = c.member.hasTradeAccess;
  const mine = bid.room.stored?.room ?? null;
  const t = words();
  const { facts, check, typed, town } = bid;
  const ticked = new Set(mine?.ticks);
  const past = pro ? (await pastPrices(bid.tender, facts)).similar : null;
  const stated = bid.list.flatMap((i) => (i.stated ? [{ line: i.id, says: quote(i.stated, LONG) }] : []));
  const easyToMiss = bid.closed ? [] : (check?.watchOuts ?? []).flatMap((w) => quote(w, 300) ?? []);
  const usual = facts.province ? `usual in ${facts.province}` : "usual for this kind of job";
  // A manager's job that was filled or taken down has no page any more, so what it was about isn't said here either.
  const hasPage = facts.isPublic || bid.room.tender.open;
  // What changed since it was posted, said first on the page too: seen by our importer on a notice we read, or added by the town itself.
  const moved = changes.find((x) => x.field === "closing_date")?.oldValue ?? (changes.length ? undefined : town?.history.at(-1)?.from);
  const added = changes.length ? undefined : town?.addenda.at(-1);
  const changedOn = bid.closed ? undefined : (changes[0]?.at ?? added?.created_at);
  return {
    job: bid.slug,
    quoted_from_notice: {
      title: quote(facts.title),
      buyer: quoteName(bid.buyer),
      place: placeOf(bid.tender),
      summary: hasPage ? quote(check?.plainSummary || bid.tender.summary, 300) : undefined,
      ...(stated.length ? { asks_for: stated } : {}),
      // As the poster typed it, where nobody has put it in lines.
      asks_for_in_full: facts.statesNeeds && !check ? quote(typed?.requirements, 2 * LONG) : undefined,
      ...(easyToMiss.length ? { easy_to_miss: easyToMiss } : {}),
      how_to_send_a_bid: bid.closed ? undefined : quote(check?.submission.trim() || (facts.isPublic ? null : typed?.submission_instructions), LONG),
      ...(changedOn && added ? { newest_addendum: { number: added.number, says: quote(added.body, LONG) } } : {}),
    },
    ...(changedOn ? { notice_changed: { on: day(changedOn), closing_date_was: day(moved) ?? undefined, so: "The member should read it again before sending a bid." } } : {}),
    trades: bid.tender.categories,
    closes: closingDay(bid.tender.deadline, bid.tender.province, bid.closed),
    days_left: bid.closed ? null : daysLeft(bid.tender.deadline, bid.tender.province),
    closed: bid.closed,
    ...(bid.closed ? {} : { where_a_bid_goes: bid.official ? t.send.public : t.send.private }),
    on_my_bids: bid.room.saved || mine !== null,
    stage: mine?.stage ?? "looking",
    your_call: mine?.decision ? t.decide[mine.decision] : "not decided yet",
    your_price: mine?.price != null ? { amount: mine.price, currency: currencyOf(bid), before_tax: true } : null,
    your_notes: mine?.notes.trim() || null,
    ...(pro
      ? {
          to_hand_in: [
            ...bid.list.map((i) => ({ line: i.id, what: t.items[i.id], ready: ticked.has(i.id), from: i.from === "notice" ? "this job" : usual })),
            ...(mine?.own ?? []).map((o) => ({ line: o.id, what: o.text, ready: o.done, from: "your own list" })),
          ],
          before_you_rely_on_it: check
            ? `What this job asks for was read from its ${bid.official ? "notice" : "post"} by AI, and the rest is a general list. ${bid.official ? "The official notice decides, and buyers post changes there." : "The job's own page decides."}`
            : `This is a general list. ${bid.official ? t.decide.unread : "The job's own page says what the poster asks for."}`,
          similar_contracts: past ? { trade: past.trade, where: past.scope, with_a_price: past.valued, prices: rangeOf(past) } : null,
        }
      : {
          ...(mine?.own.length ? { your_own_list: mine.own.map((o) => ({ what: o.text, ready: o.done })) } : {}),
          not_included: `${typed ? "The checklist" : "What to hand in"} and what similar contracts sold for are part of Trade Pro on PMRFP, which this company doesn't have right now.`,
        }),
    page: page(pro || mine ? `/dashboard/saved-rfps/${bid.slug}` : `/rfps/${bid.slug}`),
  };
}

/** Open jobs that match the trades and areas on the company's profile: the dashboard's own list. */
export async function findJobs(c: Caller, a: { country?: "CA" | "US" }) {
  const { userId } = c.member;
  // Canada and the U.S. are never mixed: the company's own country, unless the member named one.
  const country = (a.country ?? (await getAccountGeo(c.member))?.country) === "US" ? "US" : "CA";
  const [found, saved, rooms] = await Promise.all([loadCompanyMatches(c.member, country), loadSavedRfps(userId), listRooms(c.db, userId)]);
  const where = { country: country === "US" ? "United States" : "Canada" };
  if (found.state === "unavailable") throw new Sorry("PMRFP couldn't match jobs right now. Try again in a minute.");
  if (found.state === "needs_profile") {
    const missing = [found.missing.trades && "trades", found.missing.regions && "areas"].filter(Boolean).join(" and ");
    return { ...where, jobs: [], why_none: `The company's PMRFP profile has no ${missing} yet, so nothing can match. The member adds them on their company profile.`, page: page("/dashboard/company#services") };
  }
  const mine = bidJobs(saved, rooms);
  return {
    ...where,
    matching: found.matches.length,
    jobs: found.matches.slice(0, MOST_JOBS).map(({ item, trades, region }) => ({
      job: item.slug,
      quoted_from_notice: { title: quote(cleanTenderTitle(item.title)), place: placeOf(item) },
      closes: day(item.deadline),
      days_left: daysLeft(item.deadline, item.province),
      your_trades: trades,
      your_area: region ?? undefined,
      on_my_bids: mine.has(item.slug),
    })),
    ...(found.matches.length > MOST_JOBS ? { not_shown: found.matches.length - MOST_JOBS } : {}),
    page: page("/dashboard/rfps"),
  };
}

/** What similar work sold for, who won it, and an earlier contract that looks like this one. */
export async function findPrices(c: Caller, a: { job: string }) {
  needsPro(c, "Past prices and winners are");
  const job = await findJob(c, a.job);
  const facts = await tenderFacts(job.tender, "en");
  const { similar, earlier } = await pastPrices(job.tender, facts);
  return {
    job: job.slug,
    quoted_from_notice: { title: quote(facts.title) },
    similar_contracts: similar && {
      trade: similar.trade,
      where: similar.scope,
      from_the_last_months: WINDOW_MONTHS,
      on_record: similar.awards,
      with_a_price: similar.valued,
      prices: rangeOf(similar),
      ...(similar.winners.length ? { quoted_from_notice: { won_most: similar.winners.map((w) => ({ name: quoteName(w.name), contracts: w.wins })) } } : {}),
      ...(similar.credits ? { source: similar.credits } : {}),
    },
    earlier_contract: earlier && {
      match: "Same buyer and a similar title. PMRFP matched it by those two, so it may be other work.",
      awarded: earlier.best.date,
      amount: earlier.best.amount,
      currency: earlier.best.currency,
      contracts_like_it: earlier.count,
      usually_every_months: earlier.cycleMonths,
      quoted_from_notice: { title: quote(earlier.best.title), winner: quoteName(earlier.best.winner) },
    },
    ...(!similar && !earlier ? { nothing_on_record: "PMRFP has no past contract for this kind of work here." } : {}),
  };
}

/** Said whenever a job stays under Finished although the member may think it is back: they once said "I'm passing", and no tool takes that back. */
const stillPassed = (room: Room | undefined) =>
  room?.decision === "pass" && (room.stage === "looking" || room.stage === "pricing")
    ? { your_call: `The member marked this job "${words().decide.pass}", so it stays under Finished.` }
    : {};

/** Nobody told us how the write ended, and it may have landed: only reading it again can say. */
function unconfirmed(e: unknown): Sorry {
  console.error("[assistant] save", e instanceof D1ApiError ? e.code : whereItBroke(e));
  return new Sorry("PMRFP didn't confirm that. It may or may not be saved: read it again before trying once more.");
}

/** Put an open job on My bids. Free, like the bookmark on the site. */
export async function saveJob(c: Caller, a: { job: string }) {
  const job = await findJob(c, a.job);
  if (job.closed) throw new Sorry("That job is closed, so it can't be saved. Nothing was changed.");
  if (!job.room.saved) {
    try {
      await changeSavedRfp(c.db, c.member.userId, parseSaveInput({ rfpSlug: job.slug, action: "save" }), new Date().toISOString());
    } catch (e) {
      if (e instanceof D1ApiError && e.status === 404) throw new Sorry("That job just closed, so it can't be saved. Nothing was changed.");
      throw unconfirmed(e);
    }
  }
  return {
    job: job.slug,
    quoted_from_notice: { title: quote(cleanTenderTitle(job.tender.title)) },
    done: job.room.saved ? "It was on My bids already." : "It's on My bids now.",
    closes: day(job.tender.deadline),
    days_left: daysLeft(job.tender.deadline, job.tender.province),
    ...stillPassed(job.room.stored?.room),
  };
}

/**
 * Change one thing in a Bid Room. It always goes on top of what is there at
 * that moment, by the version number the pages use too, so nothing written
 * on another screen is ever replaced unseen: when somebody saved in between,
 * their room is read and the one change is made again on that.
 */
async function change(c: Caller, slug: string, edit: (room: Room, bid: Bid) => Room): Promise<Changed> {
  needsPro(c, "Nothing was changed. Working in a Bid Room is");
  const bid = await openBid(c, slug);
  let stored = bid.room.stored;
  for (let tries = 0; tries < TRIES; tries++) {
    const was = stored?.room ?? emptyRoom();
    const edited = edit(was, bid);
    const now = parseRoom({ ...edited, ...progressOf(bid.list.map((i) => i.id), edited) });
    if (!now) throw new Sorry("That doesn't fit in a Bid Room. Nothing was changed.");
    if (sameRoom(was, now)) return { bid, was, now, saved: false };
    let result: SaveResult;
    try {
      const by = `assistant-${randomUUID().slice(-12)}`;
      result = await saveRoom(c.db, { userId: c.member.userId, slug, room: now, rev: stored?.rev ?? 0, by, seq: 1 });
    } catch (e) {
      throw unconfirmed(e);
    }
    if (result.status === "saved") return { bid, was, now, saved: true };
    // The plan ended, or the job went away, between opening the bid and saving it.
    if (result.status !== "changed") throw new Sorry("PMRFP couldn't save to this Bid Room. Nothing was changed.");
    stored = result.stored;
  }
  throw new Sorry("Too many changes to this bid came in at the same moment, and this one didn't get its turn. It was not made. Make it once more.");
}

interface Changed {
  bid: Bid;
  was: Room;
  now: Room;
  /** False when it was like that already, so nothing had to be written. */
  saved: boolean;
}

/** Which job it was, and whether it is on the member's list: a first change puts it there. */
function about({ bid, saved }: Changed) {
  const listed = bid.room.saved || bid.room.stored !== null;
  return {
    job: bid.slug,
    quoted_from_notice: { title: quote(bid.facts.title) },
    ...(listed ? {} : { also: saved ? "The job is on My bids now too." : "It was like that already, so nothing was changed. The job isn't on My bids: save_job puts it there." }),
  };
}

export async function setStage(c: Caller, a: { job: string; stage: Stage }) {
  const done = await change(c, a.job, (room) => ({ ...room, stage: a.stage }));
  return { ...about(done), stage: { was: done.was.stage, now: done.now.stage }, ...stillPassed(done.now) };
}

export async function setPrice(c: Caller, a: { job: string; price: number | null }) {
  const price = a.price === null ? null : cleanPrice(a.price);
  if (a.price !== null && price === null) throw new Sorry("That isn't a price PMRFP can keep. Nothing was changed.");
  const done = await change(c, a.job, (room) => ({ ...room, price }));
  return { ...about(done), your_price: { was: done.was.price, now: done.now.price, currency: currencyOf(done.bid), before_tax: true } };
}

export async function tickLine(c: Caller, a: { job: string; line: string; ready: boolean }) {
  const done = await change(c, a.job, (room, { list }) => {
    if (list.some((i) => i.id === a.line)) {
      const rest = room.ticks.filter((id) => id !== a.line);
      return { ...room, ticks: a.ready ? [...rest, a.line] : rest };
    }
    if (room.own.some((o) => o.id === a.line)) return { ...room, own: room.own.map((o) => (o.id === a.line ? { ...o, done: a.ready } : o)) };
    throw new Sorry(`That line isn't on this job's list. Nothing was changed. The lines are: ${[...list.map((i) => i.id), ...room.own.map((o) => o.id)].join(", ")}.`);
  });
  const { bid, was, now } = done;
  const own = (r: Room) => r.own.find((o) => o.id === a.line);
  const item = bid.list.find((i) => i.id === a.line);
  const ready = (r: Room) => own(r)?.done ?? r.ticks.includes(a.line);
  return {
    ...about(done),
    what: item ? words().items[item.id] : own(now)?.text,
    ready: { was: ready(was), now: ready(now) },
    checklist_ready: `${now.done} of ${now.total}`,
  };
}

export async function addNote(c: Caller, a: { job: string; note: string }) {
  const note = oneLine(a.note);
  if (!note) throw new Sorry("There was nothing in that note. Nothing was changed.");
  // Who wrote it and when: the member reads this among their own lines.
  const line = `${appName(c.connection.app)}, ${torontoToday()}: ${note}`;
  const done = await change(c, a.job, (room) => {
    // Asked twice (an answer that got lost, or a second try): once is enough.
    if (room.notes.trimEnd().split("\n").at(-1) === line) return room;
    const notes = `${room.notes}${room.notes && !room.notes.endsWith("\n") ? "\n" : ""}${line}`;
    if (notes.length > LIMITS.notes) throw new Sorry(`The notes on this bid are full (${LIMITS.notes} characters), so the line doesn't fit. Nothing was changed. The member can make room in the Bid Room.`);
    return { ...room, notes };
  });
  return { ...about(done), done: done.saved ? "Added under the member's other notes." : "That line was there already.", line };
}
