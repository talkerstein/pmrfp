/**
 * Which City of Toronto work is building work. Pure tests, shared by:
 *   - the board import (./toronto): open tenders (classifyToronto, via
 *     torontoWorkTrades) and past contracts (classifyTorontoAward, via
 *     torontoAwardTrades). The public building-contracts report counts those
 *     past contracts.
 *   - the supplier pages at /toronto-contracts/<slug> (lib/data/toronto-awards),
 *     which ask isTorontoBuildingAward() which suppliers Google should see.
 * isTorontoBuildingAward() accepts every award the board's own test accepts,
 * so a supplier the report counts as a building winner is never called
 * something else by its page.
 *
 * Its own module (not ./toronto) because ./toronto imports lib/data/toronto-awards
 * and the supplier pages import this: no import cycle.
 */
import { CIVIL, EXCLUDE, RULES, clean, cutTitle } from "./shared";
import { BAD_TITLE, TITLE_NOISE } from "./bad-title";

/** "Goods & Services" ≡ "Goods and Services" (the City spells it both ways). */
function categoryOf(category: string): string {
  return category.replace(/&/g, "and").replace(/\s+/g, " ").trim();
}

/* ── Past contracts (awards) on the board ──────────────────────────────── */

// Leading procurement boilerplate, most specific first.
const BOILERPLATE: RegExp[] = [
  /^this notice of intended procurement \(noip\) is to notify suppliers of the upcoming [^.]*? for (the )?/i,
  // "This RFQ/RFSQ/nRFP (the “RFQ”) is an invitation by the City of Toronto (the "City") to
  // prospective Suppliers/Proponents/Respondents to submit bids for / to qualify for …"
  /^(this|the) [^.]{0,80}? is an invitation by the city of toronto[^.]{0,40}? to prospective (suppliers|proponents|respondents)[^.]{0,40}? (to submit (bids|quotations|proposals) for|to qualify for( future eligibility to provide)?|for) (the )?/i,
  /^project works may include but are not limited to the following:.*?in brief summary, the work is comprised of but not limited to[;:]?\s*(\d\.\s*)?(the scope of this rft includes )?(the )?/i,
  /^the (work|project) generally consists of (the )?/i,
  /^the scope of this rf[a-z]+ includes (the )?/i,
  /^this project includes (the )?/i,
  /^request for (tenders|quotations|proposals|supplier qualifications) for (the )?/i,
];

/** The description with its procurement boilerplate removed. */
export function stripBoilerplate(description: string): string {
  let t = clean(description).replace(/\s+/g, " ");
  for (const re of BOILERPLATE) t = t.replace(re, "");
  return t;
}

export function titleFromDescription(description: string): string | null {
  let t = stripBoilerplate(description);
  // Cut at the first sentence end or trailing procurement phrasing. A full stop
  // after "No", "St" and the like ends nothing: "…under Contract No. 26ECS-LU-03SM".
  t = t.split(AWARD_TITLE_END)[0] ?? "";
  t = t.replace(/[.;:,\s]+$/, "").trim();
  if (t.length < 12) return null;
  t = t.charAt(0).toUpperCase() + t.slice(1);
  return t.length > 140 ? `${t.slice(0, 137).trimEnd()}…` : t;
}

// Pure supply orders: "supply and delivery of rock salt" — no service or
// installation anywhere in the opening. "Supply of ... maintenance services"
// and "supply and install" are trade work and stay in.
export const SUPPLY_ONLY = /^(non-exclusive )?supply (and|&) delivery of|^(non-exclusive )?supply of /i;
export const HAS_SERVICE = /services?\b|maintenance|install|repair|replacement|renovat/i;

// Award descriptions are often procurement boilerplate the stripper can't
// turn into a title. Better to skip than publish "No award has been made".
const BOILERPLATE_TITLE =
  /^(\.?\d|this |the scope|only the bids|no award|(the )?work under this contract|it is the contractor|the city|request for|the purpose|as per|further to|pursuant|in accordance)/i;

/**
 * The board's test for a past City of Toronto contract: the PMRFP trades
 * (max 3) its work falls under, or [] to leave it off the board. Pure: the
 * board import adds the date and supplier checks (classifyTorontoAward).
 */
export function torontoAwardTrades(award: { category: string; description: string }): string[] {
  const cat = categoryOf(award.category);
  if (cat !== "Construction Services" && cat !== "Goods and Services") return [];
  const title = titleFromDescription(award.description);
  if (!title) return [];
  const head = stripBoilerplate(award.description).slice(0, 400).toLowerCase();
  const t = title.toLowerCase();
  if (BOILERPLATE_TITLE.test(t)) return [];
  if (EXCLUDE.test(t) || CIVIL.test(t) || DEBT_COLLECTION.test(t)) return [];
  if (SUPPLY_ONLY.test(t) && !HAS_SERVICE.test(head)) return [];
  return RULES.filter(([, p]) => p.test(head)).map(([slug]) => slug).slice(0, 3);
}

/* ── Open solicitations ──────────────────────────────────────────────────
 * Most rows open with procurement boilerplate ("This Request for Tender
 * (RFT) is an invitation by the City of Toronto to prospective Suppliers…"),
 * a location sentence, or both. Classifying only the first 400 characters
 * after a single-pass strip dropped most of the building work, so the
 * open-bid path works sentence by sentence: boilerplate sentences go,
 * lead-in phrases come off the first real one, and trades are read from the
 * whole description. Awards keep titleFromDescription/classifyTorontoAward. */

/** Lead-in phrases removed (repeatedly) from the front of the first real sentence. */
const LEAD_INS: RegExp[] = [
  /^\.?\d+[.)]?\s+/,
  /^this notice of intended procurement \(noip\) is to notify suppliers of the upcoming (negotiated )?(request for [a-z]+|n?rf[a-z]+)( \(n?[a-z]+\))? for (the )?/i,
  /^((this|the) )?.{0,80}? is an invitation by the city of toronto.{0,40}? to prospective [^.]{0,60}?(to submit (bids?|bid\(s\)|quotations|proposals) for|to qualify for( future eligibility to provide)?|for) (the )?/i,
  /^the city of toronto(['’]s)? .{0,80}? is bringing forward an? request for (tenders?|quotations?|proposals?) for (the )?/i,
  /^the city of toronto invites [^.]{0,60}? to submit (bids|quotations|proposals) for (the )?/i,
  /^this prequalified list will determine future eligibility to provide (the )?/i,
  /^this (request for [a-z ]+?|rf[a-z]+)( \([a-z]+\))? (includes|is for|is issued (to|for)) (the )?/i,
  /^request for (tenders?|quotations?|proposals?|supplier qualifications)( \([a-z]+\))? for (the )?/i,
  /^for:?\s+(the )?/i,
  /^(rfq|rft|rfp) for (the )?/i,
  /^the (work|project) generally (consists of|includes) (the )?/i,
  /^the scope of this rf[a-z]+ includes (the )?/i,
  /^this project includes (the )?/i,
  /^the successful (bidder|supplier|contractor) shall provide all labou?r, materials, equipment,? and services required to:?\s*/i,
  /^(the )?provision of /i,
  /^(the )?non-exclusive /i,
  /^[–•\-:;\s]+/,
];

/** Whole sentences that carry no scope: legal terms, portal pointers, site description. */
const NOISE_SENTENCE =
  /^(see part \d|please review|to access|it is the (city'?s )?intention|notwithstanding|in accordance with|bids from|the successful supplier will be required|suppliers should|the term of the contract|the solicitation (is|will)|the submission deadline|rf[a-z]+ closing|[a-z0-9' .-]{2,60} is located at|it is a (small |large )?(park|site|building|facility)|the existing [^.]{0,80} has reached the end of its service life)|invitation by the city of toronto [^.]*?(roster|prequalified) list/i;

// A full stop after one of these does not end a sentence ("Contract No. 123",
// "674 Dundas St. W"); cutting there left titles like "...seeking bids for Contract No".
const ABBREVIATION = String.raw`(?<!\b(?:[Nn]o|[Nn]os|St|Ave|Blvd|Rd|Dr|Inc|Ltd|Corp|Mt|Ste|Approx|Vs))`;
const SENTENCE_END = new RegExp(String.raw`(?<=[a-z0-9)\]])${ABBREVIATION}\.(?:\s+|$)|\s+\.\d+\s+|(?<=[;:])\s+\d+\.\s+(?=[A-Z])`);
/** Where a past contract's title ends (titleFromDescription): the same abbreviation guard. */
const AWARD_TITLE_END = new RegExp(
  String.raw`(?<=[a-z0-9)])${ABBREVIATION}\.\s|\s+as further described|\s+to access the documents|\s+the term of the contract|\s+is posted to seek`,
  "i",
);
/** The split the trade classifier has always used; kept as is so the board's contents do not shift. */
const SENTENCE_END_LEGACY = /(?<=[a-z0-9)\]])\.(?:\s+|$)|\s+\.\d+\s+|(?<=[;:])\s+\d+\.\s+(?=[A-Z])/;

function sentences(text: string, strict: boolean): string[] {
  return text
    .split(strict ? SENTENCE_END : SENTENCE_END_LEGACY)
    .map((x) => x.trim())
    .filter(Boolean);
}

function stripLeadIns(s: string, extra: readonly RegExp[] = []): string {
  for (let pass = 0; pass < 4; pass++) {
    const before = s;
    for (const re of [...LEAD_INS, ...extra]) s = s.replace(re, "");
    if (s === before) break;
  }
  return s.trim();
}

/** Opening phrases only the title strips; the trade classifier reads the text without this pass. */
const TITLE_LEAD_INS: RegExp[] = [
  /^(?:this|the) [^.]{0,60}?is an invitation by the city(?: of toronto)?(?: \([^)]*\))?:?\s*/i,
  /^to prospective [a-z]+(?: \([^)]*\))? to submit (?:bids?|quotations?|proposals?)\s*(?:for |to provide |to prepare |to )?(?:the )?(?:performance of )?(?:the )?/i,
  /^the city of toronto is seeking bids for (?:contract no\.? [\w-]+ for )?(?:the )?/i,
  /^(?:offers|quotations|bids|proposals) are invited (?:from [^.]{0,60}? )?for (?:the )?/i,
  /^bids for (?:the )?/i,
  /^the works? includes? but (?:is )?not limited to the following:?\s*/i,
  /^the scope of this rf[a-z]+ (?:includes )?(?:the )?/i,
];

/**
 * "item • item • item" is its first item; "…including but not limited to: • item
 * • item" is the first item after the colon, since the intro alone names no work.
 */
function firstListItem(text: string): string {
  const parts = text.split(/\s+•\s+/).map((p) => p.trim()).filter(Boolean);
  if (parts.length > 1 && /:$/.test(parts[0])) return parts[1];
  return parts[0] ?? "";
}

/**
 * The first sentence that says what the work is, lead-ins removed (untruncated).
 * `strict` (the default, what a title needs) also skips cut-off fragments and
 * pointers, strips the title-only lead-ins and keeps a list to its first item.
 * The trade classifier passes false: its reading of the text has not changed.
 */
export function torontoLead(description: string, strict = true): string {
  const text = clean(description).replace(/\s+/g, " ");
  for (const raw of sentences(text, strict)) {
    if (NOISE_SENTENCE.test(raw)) continue;
    let s = stripLeadIns(raw, strict ? TITLE_LEAD_INS : [])
      .split(/\s+as (?:further )?(?:described|explained)|\s+to access the documents|\s+please review all documentation|,?\s+for details,? please see/i)[0]
      .replace(/\s*[–-]\s*including but not limited to:?\s*/i, ": ");
    if (!strict) {
      s = s.replace(/[.;:,\s]+$/, "").trim();
      if (s.length >= 12) return s;
      continue;
    }
    s = firstListItem(s.replace(/^[•\s]+/, "").split(/\s+it is the intention of the city/i)[0])
      .replace(/[.;:,\s]+$/, "")
      .trim();
    // A cut-off fragment or a pointer is no title: the next sentence may name the work.
    if (s.length >= 12 && !BAD_TITLE.test(s) && !TITLE_NOISE.test(s)) return s;
  }
  return "";
}

/** "Clarinda Park is located at 31 Clarinda Dr…" → "Clarinda Park". */
function placeName(description: string): string | null {
  const m = /(?:^|\.\s+)([A-Z][\w'’.-]*(?: [A-Z][\w'’.-]*){0,5}) is located at\b/.exec(clean(description));
  return m ? m[1] : null;
}

/** Longest board title kept whole; longer ones are cut on a word boundary. */
const TITLE_MAX = 120;

/** A board-ready title (max ~120 chars) for an open Toronto solicitation, or null. */
export function torontoTitle(description: string): string | null {
  let t = torontoLead(description);
  if (t.length < 12) return null;
  // The work sentence often skips the site the location sentence named.
  const place = placeName(description);
  if (place && !t.toLowerCase().includes(place.toLowerCase())) {
    t = `${place}: ${t.charAt(0).toLowerCase()}${t.slice(1)}`;
  }
  // "SITE WORK: concrete paving…": a shouted lead phrase, sentence-cased.
  t = t.replace(/^[A-Z][A-Z &/-]{3,}(?=[:\s])/, (m) => m.charAt(0) + m.slice(1).toLowerCase());
  t = t.charAt(0).toUpperCase() + t.slice(1);
  // 120 characters wrap to two lines on a card; the old 90 cut "…at various City of
  // Toronto facilities" down to "…at various City…".
  return cutTitle(t, TITLE_MAX);
}

// Hard civil: a building trade doesn't bid these, even in Construction Services.
const HARD_CIVIL =
  /culvert|bridge|watermain|water main|sewer|creek|trenchless|pipe lining|ttc track|track replacement|transit|overpass|dredg|treatment plant|pumping station/i;
// Road and parking paving: paving trades are members, so this stays in
// (under Concrete & Asphalt) even though the shared CIVIL list drops it.
const ROAD_PAVING = /resurfacing|road paving|asphalt paving|parking lot|pavement (rehabilitation|repairs?)|guide rail/i;
// Toronto-only exclusions on top of the shared EXCLUDE: professional
// services, software, fleet and vehicles, plain goods.
const TORONTO_EXCLUDE =
  /professional (and technical |engineering )?(landscape )?(design )?services|appraisal|sponsorship|audit|assurance services|scheduler|technical advisor|licen[cs]es?\b|server hardware|tractors?\b|trailers?\b|vehicles?\b|\bfleet\b|\boem\b|bunker suits?|eyewear|interpretation services|litter bins?|food service equipment|chemicals?\b|lubricat|\bhay\b|forms and products|tents?\b/i;
// Debt recovery: "collection of unpaid false fire alarm fees" is not fire-alarm
// work. Checked on open tenders and past contracts alike. Waste collection stays.
const DEBT_COLLECTION =
  /\bdebts?\b|\barrears\b|(?<!waste |garbage |refuse |recycling |organics |litter |leaf )collection (?:agency|agencies|services)|collection of (?:defaulted|unpaid|outstanding|overdue|delinquent)|defaulted fines|accounts? receivable/i;

// Words that name a place, not the work ("Dufferin Waste Management Facility
// Office Building", "rooftop HVAC systems"); neutralized before trade matching.
const PLACE_NAMES: [RegExp, string][] = [
  [/waste management (facility|yard|division|services)/gi, "site"],
  [/roof-?top (hvac|units?|mechanical|equipment|air)/gi, "packaged $1"],
  [/\brtus?\b/gi, "hvac units"],
  // Part of a renovation scope, not a demolition job.
  [/selective demolition/gi, "selective removals"],
];

// Toronto park and site work the shared RULES phrase differently.
const TORONTO_RULES: [slug: string, pattern: RegExp][] = [
  ["landscaping", /landscape (general )?contractor|construction of (two |three |\w+ )?parks?|park (construction|improvements?|revitali[sz]ation)|playground|play equipment|splash pad|tree planting|shrub planting|\bsod(ding)?\b|mulch/i],
  ["concrete-and-asphalt", ROAD_PAVING],
];

// Clearly building / property / site construction: general contracting when
// no specific trade is named, and first when the job spans many trades.
const GC_SIGNAL =
  /general construction|capital construction|state of good repair|\bsogr\b|construction management services|construction services for|general contractor|office building|staircase|stairway|site works?\b|building works|renovations?\b|accessibility (improvements|upgrades)|aoda/i;
const MULTI_TRADE = /general construction|capital construction|state of good repair|\bsogr\b|construction management services/i;

/** Trade slugs found in text, ordered by where they first appear. */
function tradesByPosition(text: string): string[] {
  const hits: [number, string][] = [];
  for (const [slug, re] of [...RULES, ...TORONTO_RULES]) {
    const m = re.exec(text);
    if (m) hits.push([m.index, slug]);
  }
  return [...new Set(hits.sort((a, b) => a[0] - b[0]).map(([, slug]) => slug))];
}

function neutralize(text: string): string {
  let t = text;
  for (const [re, to] of PLACE_NAMES) t = t.replace(re, to);
  return t;
}


/**
 * PMRFP trade slugs (max 3) for a piece of City of Toronto work, or [] when
 * it isn't building, site or property work. The open-tender test (no
 * deadline check: classifyToronto adds that). Pure.
 */
export function torontoWorkTrades(work: { category: string; description: string }): string[] {
  const cat = categoryOf(work.category);
  const construction = cat === "Construction Services";
  if (!construction && cat !== "Goods and Services") return [];
  const description = work.description;
  const lead = torontoLead(description, false).toLowerCase();
  if (lead.length < 12) return [];

  // Exclusions judge the first real sentence (untruncated), never the long
  // body: "testing, commissioning, training" sits in every building scope.
  if (EXCLUDE.test(lead) || TORONTO_EXCLUDE.test(lead) || DEBT_COLLECTION.test(lead) || HARD_CIVIL.test(lead)) return [];
  if (CIVIL.test(lead) && !ROAD_PAVING.test(lead)) return [];
  if (SUPPLY_ONLY.test(lead) && !HAS_SERVICE.test(lead)) return [];

  const leadTrades = tradesByPosition(neutralize(lead));
  // Goods and Services: only when the work itself names a trade.
  if (!construction) return leadTrades.slice(0, 3);

  const body = tradesByPosition(neutralize(clean(description).replace(/\s+/g, " ").toLowerCase()));
  const multi = MULTI_TRADE.test(lead);
  const gc = multi || GC_SIGNAL.test(lead) || !leadTrades.length ? ["general-contracting"] : [];
  const ordered = multi ? [...gc, ...body] : [...leadTrades, ...gc, ...body];
  // High Level Category = Construction Services is a strong signal: clearly
  // building/site work that names no specific trade is general contracting.
  return [...new Set(ordered)].slice(0, 3);
}

/* ── Supplier pages ────────────────────────────────────────────────────── */

/** A company name that says it does building, site or property work ("Guild Electric", "Triumph Roofing"). */
const TRADE_NAME =
  /\b(construct(ion|ors?)|contract(ing|ors?)|builders?|mechanical|electric(al)?|plumbing|heating|hvac|roofing|sheet ?metal|paving|asphalt|concrete|masonry|painting|flooring|glass|glazing|doors?|fenc(e|ing)|waterproofing|restoration|renovations?|demolition|excavat(ing|ion)|landscap(e|ing)|tree (service|experts?|care)|janitorial|cleaning|maintenance|fire (protection|systems?|safety|alarms?|(and|&) security)|sprinklers?|elevators?|escalators?|pest|snow)\b/i;

/**
 * A company name that says it is not a building trade: collection agencies
 * ("852515 Ontario Limited O/A Action Collections & Receivables Management",
 * "Credit Bureau of Canada Collections", both on pmrfp.com Dec 8, 2026), banks,
 * insurers, law firms, staffing firms and consultants. Read only when the name
 * names no trade (TRADE_NAME wins: "Fixture Construction Consultants").
 * Waste and recycling collection is property service work, so it is not listed.
 */
export const NOT_A_TRADE_NAME =
  /(?<!waste |garbage |refuse |recycling |organics )\bcollections?\b|\breceivables?\b|\bcredit (?:bureau|union)\b|\bbank(?:ing)?\b|\bbanque\b|\binsurance\b|\binsurers?\b|\bassurances?\b|\bunderwriters?\b|\bllp\b|\bbarristers?\b|\bsolicitors?\b|\blawyers?\b|\blaw (?:firm|offices?|corporation|group)\b|\bstaffing\b|\brecruit(?:ing|ment)\b|\bemployment (?:services|agency)\b|\bconsult(?:ing|ants?|ancy)\b/i;

/**
 * Is this City of Toronto award building, maintenance or property-service
 * work? Decides which supplier pages Google sees (lib/data/toronto-awards):
 * banks and payment companies, food, office supplies, software, vehicles,
 * fuel and consultants are no; contractors and trades are yes. Yes when:
 *   1. the supplier's own name says it does the work ("Guild Electric",
 *      "Schindler Elevator"): the City files some trade work under
 *      Professional Services or words it oddly ("elevating devices");
 *   2. the award has a description and either the board's own past-contract
 *      test (torontoAwardTrades) or the open-tender test (torontoWorkTrades)
 *      takes it. Every award the board and the contracts report count is
 *      therefore building work here too; the open-tender test also knows
 *      general contracting and paving;
 *   3. it has no description (most awards before 2023 have none) and the City
 *      filed it under Construction Services, the only signal left.
 * A record with no category (the archive fallback stores none) is read as
 * Goods and Services: it must name a trade. Pure.
 */
export function isTorontoBuildingAward(award: { category: string; description: string; supplier?: string }): boolean {
  if (TRADE_NAME.test(award.supplier ?? "")) return true;
  // A collection agency, bank, insurer, law firm, staffing firm or consultant is
  // not a building trade, whatever the City filed the award under.
  if (NOT_A_TRADE_NAME.test(award.supplier ?? "")) return false;
  const cat = categoryOf(award.category);
  if (award.description.trim()) {
    const work = { category: cat || "Goods and Services", description: award.description };
    return torontoAwardTrades(work).length > 0 || torontoWorkTrades(work).length > 0;
  }
  return cat === "Construction Services";
}

/** PMRFP trade slugs a company name says ("Guild Electric" → electrical). General contracting goes last. */
const NAME_TRADES: [slug: string, pattern: RegExp][] = [
  ["electrical", /\belectric(al)?\b/i],
  ["plumbing", /\bplumbing\b/i],
  ["hvac", /\b(mechanical|heating|hvac|air systems?|refrigeration)\b/i],
  ["roofing", /\broof(ing|ers?)?\b|\bsheet ?metal\b/i],
  ["concrete-and-asphalt", /\b(paving|asphalt|concrete|crete|road (construction|services))\b/i],
  ["masonry", /\bmasonry\b/i],
  ["painting", /\bpainting\b/i],
  ["flooring", /\bflooring\b/i],
  ["glass-and-windows", /\b(glass|glazing|windows?)\b/i],
  ["fencing", /\bfenc(e|ing)\b/i],
  ["waterproofing", /\bwaterproofing\b/i],
  ["restoration", /\brestoration\b/i],
  ["demolition", /\bdemolition\b/i],
  ["landscaping", /\b(landscap(e|ing)|tree (service|experts?|care))\b/i],
  ["cleaning-janitorial", /\b(janitorial|cleaning)\b/i],
  ["fire-safety", /\bfire (protection|systems?|safety|alarms?)\b|\bsprinklers?\b/i],
  ["elevator-services", /\belevators?\b/i],
  ["pest-control", /\bpest\b/i],
  ["snow-removal", /\bsnow\b/i],
  ["property-maintenance", /\b(building|property) maintenance\b/i],
  ["general-contracting", /\b(construction|constructors?|contracting|contractors?|builders?|renovations?)\b/i],
];

/**
 * The PMRFP trades (max 3) for a Toronto supplier: what its name says first,
 * then what its awards name, most frequent first (ties: the more recent
 * award, as awards come newest first). General contracting only after every
 * specific trade. [] when neither says. Feeds the supplier page's "email me
 * bids like this" box, which falls back to every trade in Ontario. Most City
 * awards before 2023 have no description, hence the name. Pure.
 */
export function torontoSupplierTrades(name: string, awards: readonly { category: string; description: string }[]): string[] {
  const counts = new Map<string, number>();
  for (const a of awards) {
    if (!a.description.trim()) continue;
    const work = { category: categoryOf(a.category) || "Goods and Services", description: a.description };
    for (const trade of new Set([...torontoAwardTrades(work), ...torontoWorkTrades(work)])) {
      counts.set(trade, (counts.get(trade) ?? 0) + 1);
    }
  }
  const fromName = NAME_TRADES.filter(([, p]) => p.test(name)).map(([slug]) => slug);
  const fromAwards = [...counts].sort((x, y) => y[1] - x[1]).map(([trade]) => trade);
  const all = [...new Set([...fromName, ...fromAwards])];
  const gc = "general-contracting";
  return [...all.filter((t) => t !== gc), ...all.filter((t) => t === gc)].slice(0, 3);
}
