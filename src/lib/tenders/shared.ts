/**
 * Shared by every public-tender source: which PMRFP trade a piece of work is,
 * and which work a trade can't bid on at all.
 */
import { cleanTenderText, repairText } from "./text-repair";

// Ordered: title/commodity-code matches win. Word boundaries matter —
// "Defence" must not read as fencing.
export const RULES: [slug: string, pattern: RegExp][] = [
  ["snow-removal", /snow (removal|clearing|plow)|de-?icing|winter maintenance/],
  ["cleaning-janitorial", /janitor|custodial|cleaning services?|building cleaning|window cleaning/],
  ["landscaping", /landscap|grounds? maintenance|\blawn|mowing|grass cutting|tree (removal|pruning|trimming)/],
  ["hvac", /\bhvac\b|heating|ventilation|air condition|chiller|cooling tower|boiler|furnace|refrigeration|roof-?\s?top units?\b|\brtus?\b|make-?up air units?/],
  // "Rooftop HVAC / units / equipment" names where HVAC sits, not roofing work:
  // HVAC terms win over "rooftop" (persona QA 2026-10-21: York Civic Centre
  // rooftop HVAC was tagged Roofing). "Roof replacement" still matches.
  ["roofing", /\broof(?!-?\s?top\s+(?:hvac|units?|mechanical|equipment|air|a\/?c\b|chillers?|exhaust|fans?|rtus?|make-?up|condens|heat pumps?|packaged))/],
  ["electrical", /electrical|electrician|generator|switchgear|power distribution/],
  ["plumbing", /plumbing|plumber|backflow|water heater|hot water tank|sewer|septic|cistern/],
  ["painting", /\bpainting\b|paint services/],
  ["pest-control", /pest control|extermina|rodent control/],
  ["elevator-services", /elevator|escalator/],
  ["fire-safety", /fire (alarm|suppression|protection|extinguish|sprinkler|safety)|sprinkler|life safety/],
  ["security-systems", /(electronic )?security systems?|access control|intrusion detection|cctv/],
  ["flooring", /flooring|carpet|floor finish/],
  ["garage-doors", /overhead (steel )?doors?|roll-?up doors?|garage doors?|dock doors?/],
  ["signage", /signage|wayfinding/],
  ["waste-removal", /waste (removal|management|collection|disposal)|garbage/],
  ["concrete-and-asphalt", /asphalt|paving|concrete (repair|work)|shotcrete/],
  ["glass-and-windows", /window (replacement|repair|installation)|glazing|curtain wall/],
  ["demolition", /demolition/],
  ["environmental-hazardous-materials", /asbestos|hazardous materials?|designated substance|abatement|mould|mold remediation/],
  ["fencing", /\bfenc(e|es|ing)\b|service gates?/],
  ["masonry", /masonry|brickwork|stone repair/],
  ["waterproofing", /waterproof|caulking/],
  ["general-contracting", /renovation|general contract|building repair|fit-?up|retrofit|rehabilitation|reconstruction|wharf repairs?|construction services for/],
  ["property-maintenance", /facilit(y|ies) maintenance|building maintenance|property maintenance|operations and maintenance/],
];

// Services a trade can't bid on, even when a keyword above matches.
export const EXCLUDE =
  /software|cyber|\bit\b services|information technology|consult|architect|engineering services|\ba&e\b|design services|modell?ing|assessment|study|research|laboratory|testing|training|translation|aircraft|vessel|\bship|satellite|weapon|ammunition|medical|pharmac|spare parts|advisory|equipment rental|design engineering|pre-design|\brental\b/;


export function slugify(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function clean(s: string): string {
  return cleanTenderText(s);
}

/**
 * Feed text with its broken characters repaired: U+FFFD (Nova Scotia's awards
 * CSV ships it where the source had a dash or curly quote), Word's private-use
 * bullets, and Windows-1252 control codes. On the page they show as a box; in
 * an OG image the renderer fetches a font for them and fails. See text-repair.ts.
 */
export function repairFeedText(s: string): string {
  return repairText(s);
}

/**
 * Building work the trade RULES miss because the title names the building,
 * not the trade: "Fire Station #2 New Construction", "Storage Building
 * Replacement", "Classroom Upfit". Read as general contracting.
 */
export const BUILDING_WORK =
  /new construction|construction of (?:an? |the )?(?:new )?[a-z#0-9' -]{0,40}\b(?:building|station|center|facility|school|shelter|hall|housing|gym|library|clinic)|(?:building|facility|school|station|hall) (?:replacement|addition|expansion|upgrades?)|(?:housing|building|facility|station|center|clinic|school) construction|\bup-?fit\b|balcony|bathroom|restroom|interior (?:finish|improvement)|exterior envelope|envelope (?:repair|restoration)|tenant improvement/;

/** Trade slugs for a title: the shared RULES, else BUILDING_WORK → general contracting. */
export function tradesFor(title: string): string[] {
  const byRule = [...new Set(RULES.filter(([, p]) => p.test(title)).map(([slug]) => slug))];
  if (byRule.length) return byRule.slice(0, 3);
  return BUILDING_WORK.test(title) ? ["general-contracting"] : [];
}

/**
 * When a tender was published, as an rfp_posts timestamp. Anything from
 * yesterday on counts as today, so a fresh notice reaches the alerts cron.
 */
export function publishedAt(posted: string | null | undefined, today: string): string {
  const yesterday = new Date(Date.parse(`${today}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  const day = (posted ?? "").slice(0, 10);
  return !/^\d{4}-\d{2}-\d{2}$/.test(day) || day >= yesterday ? `${today}T00:00:00Z` : `${day}T00:00:00Z`;
}

/** "Some long title…" capped for cards. */
export function cap(s: string, n: number): string {
  return s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s;
}

/** Words a title cannot end on ("…Office Building at…"). */
const DANGLING = /\s+(?:and|or|at|of|for|the|to|in|on|with|various|a|an|by|from|into|as|including|&)$/i;

/**
 * A title capped at `max` characters for a card, cut on a word boundary and
 * never left hanging on a connector: "Multiple State of Good Repair projects at
 * various…" loses its last words, not its meaning. Shorter titles are untouched.
 */
export function cutTitle(title: string, max: number): string {
  if (title.length <= max) return title;
  const head = title.slice(0, max - 1);
  const space = head.lastIndexOf(" ");
  let out = head.slice(0, Math.max(space, Math.floor(max * 0.66))).replace(/[\s,;:(–-]+$/, "");
  while (DANGLING.test(out)) out = out.replace(DANGLING, "").replace(/[\s,;:(–-]+$/, "");
  return `${out}…`;
}

/** Public-works infrastructure — not work a building trade bids on. */
export const CIVIL =
  /culvert|bridge|watermain|sewer|road (re)?construction|resurfacing|transit|pedestrian bridge|creek|trenchless|pipe lining|red light camera|highway|ditching|dredg|runway|student transportation|transportation of students|school bus|roadway|overpass|shoulder gravel|paving of roads|repairs to roads|\broute \d+|\btrunk \d+|\bbr\d{3,}/i;

/**
 * Never a building trade's bid, whatever else the title says: dredging and
 * other waterway works, ships, rolling stock. (Dec 8, 2026: about 40 Army Corps
 * dredging contracts sat on the U.S. board under a building code.)
 */
export const NEVER_BUILDING =
  /dredg|\bjett(?:y|ies)\b|\blevees?\b|breakwater|spillway|navigation (?:channel|lock)|\block and dam\b|rail ?cars?\b|rolling stock|locomotive|\bvessels?\b|\bcutters?\b|dry-?dock/;

/**
 * Sites where the work is usually civil: a dam, a tunnel, a cave, a mine, a
 * trail, a road. Off the board unless the title names a trade outright (see
 * specificTrades): "Hoover Dam Visitor Center HVAC Replacement" is HVAC work.
 * A utility or steam tunnel is part of a building's plant, so it is not listed.
 */
export const CIVIL_SITE =
  /\bdams?\b|(?<!utility |steam |service |pedestrian )\btunnels?\b|\bcaves?\b|\bcaverns?\b|\bmines?\b|\btrails?\b|\broads? (?:maintenance|repairs?|reconstruction|resurfacing|improvements?|grading)/;

/** The catch-all trades: they say "building work", not which trade. */
const CATCH_ALL = new Set(["general-contracting", "property-maintenance"]);

/**
 * The trades a (lower-cased) title names outright: roofing, HVAC, janitorial…
 * Never the catch-alls, since "rehabilitation" and "maintenance" describe a
 * tunnel or a harbour as readily as a building.
 */
export function specificTrades(title: string): string[] {
  return [...new Set(RULES.filter(([slug, p]) => !CATCH_ALL.has(slug) && p.test(title)).map(([slug]) => slug))];
}

/** Placeholders some buyers publish in the "awarded to" field. */
const JUNK = /^(no bids?|multiple bidders|info only|n\/?a|none|cancel+ed|various|tbd|not awarded)$/i;
/** "Alain Roy" — two plain capitalized words… */
const PERSON = /^[A-ZÀ-Ý][a-zà-ÿ'’-]+ [A-ZÀ-Ý][a-zà-ÿ'’-]+$/i;
/** …unless one of them is a business word ("Dexter Construction", "Metro Roofing"). */
const BUSINESS_WORD =
  /\b(construction|constructors?|contracting|contractors?|roofing|paving|asphalt|concrete|electric\w*|mechanical|plumbing|heating|hvac|services?|cleaning|cleaners|janitorial|systems?|group|enterprises?|entreprises?|industries|solutions|maintenance|environmental|builders?|building|restoration|technolog\w*|elevators?|fenc\w*|floors?|flooring|landscap\w*|excavation|painting|painters|glass|glazing|doors?|windows?|security|fire|waste|management|supply|projects?|developments?|infrastructure|engineering|energy|power|drain\w*|masonry|steel|welding|demolition|abatement|excavating|lawn|snow)\b/i;

export function isPublishableWinner(name: string): boolean {
  const n = name.trim();
  if (n.length < 3 || JUNK.test(n)) return false;
  return !PERSON.test(n) || BUSINESS_WORD.test(n);
}
