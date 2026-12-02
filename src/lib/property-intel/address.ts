/**
 * PROPERTY INTEL: turn what a person types into the parts the City of
 * Toronto files permits by. Pure, so it is unit tested
 * (test/unit/property-intel/address.test.ts).
 *
 *   "Unit 101 - 100 King Street West, Toronto ON M5X 1A9"
 *     -> civic 100, unit "101", street KING, type ST, direction W
 *
 * Rules (docs/intelligence/DECISIONS.md, 2026-11-29):
 *   - Nothing meaningful is thrown away: the unit, the civic suffix ("12A"),
 *     the direction (E vs W) and a range ("104-110") all survive.
 *   - "101-100 King St W" is read the Canada Post way: unit 101 at civic 100.
 *     "100-104 King St W" (smaller number first, same side of the street,
 *     close together) is read as a civic range, the form the City itself
 *     uses on permits for multi-address buildings.
 *   - A street type is only taken from the END of the street name and only
 *     when a name is left before it, so "Avenue Rd" stays the street AVENUE
 *     of type RD and "The Kingsway" keeps no type at all.
 *   - Municipality, province, country and postal code are dropped from the
 *     tail (they are not part of the City's street key); a recognised former
 *     municipality ("North York") is kept as a hint.
 */

/** City of Toronto permit street-type codes, keyed by every spelling a person types. */
const STREET_TYPES: Record<string, string> = {
  avenue: "AVE", ave: "AVE", av: "AVE",
  street: "ST", st: "ST", str: "ST",
  road: "RD", rd: "RD",
  drive: "DR", dr: "DR",
  crescent: "CRES", cres: "CRES", cr: "CRES", cresc: "CRES",
  boulevard: "BLVD", blvd: "BLVD", boul: "BLVD",
  court: "CRT", crt: "CRT", ct: "CRT",
  place: "PL", pl: "PL",
  circle: "CRCL", crcl: "CRCL", cir: "CRCL",
  circuit: "CRCT", crct: "CRCT",
  trail: "TRL", trl: "TRL",
  gardens: "GDNS", gdns: "GDNS", gardns: "GDNS",
  square: "SQ", sq: "SQ",
  grove: "GRV", grv: "GRV",
  terrace: "TER", ter: "TER", terr: "TER",
  parkway: "PKWY", pkwy: "PKWY",
  lane: "LANE", ln: "LANE",
  way: "WAY",
  gate: "GT", gt: "GT",
  heights: "HTS", hts: "HTS",
  hill: "HILL",
  park: "PK", pk: "PK",
  path: "PATH",
  line: "LINE",
  wood: "WOOD",
  woods: "WDS", wds: "WDS",
  walk: "WALK",
  pathway: "PTWY", ptwy: "PTWY",
  mews: "MEWS",
};

const DIRECTIONS: Record<string, "E" | "W" | "N" | "S"> = {
  e: "E", east: "E", w: "W", west: "W", n: "N", north: "N", s: "S", south: "S",
};

/** The six former municipalities the City of Toronto's address points still name. */
const TORONTO_PLACES = ["north york", "east york", "scarborough", "etobicoke", "york", "toronto", "city of toronto", "old toronto", "former toronto"];
const PROVINCE_TAIL = /\b(?:on|ont|ontario|canada|ca)\.?$/i;
const POSTAL = /\b[A-Z]\d[A-Z]\s?\d[A-Z]\d\b/gi;
// A unit designator must be a whole word ("Steeles" is a street, not "Ste" + "eles"). The short
// forms (ste, ph, #) also need a digit in the unit, so "Ste A" or a bare "Ph" stay street words.
// Cycle 2 (docs/intelligence/ITERATION_LOG.md): the old pattern ate "Steeles" and lost 2 of 40 permits.
const UNIT_WORD = /(?:\b(?:unit|suite|apt|apartment|penthouse)\b\.?\s*[-:#]?\s*([A-Z0-9]{1,6})\b|\b(PH\d{1,4})\b|(?:\b(?:ste|ph)\b\.?|#)\s*[-:]?\s*([A-Z]?\d[A-Z0-9]{0,5})\b)/i;

export type Direction = "E" | "W" | "N" | "S";

export interface ParsedAddress {
  input: string;
  /** Civic number (the first number of a range). */
  civic: number;
  /** "A" in "12A"; "1/2" in "12 1/2". */
  civicSuffix: string | null;
  /** Last number of a civic range ("104-110" -> 110), else null. */
  rangeTo: number | null;
  /** "1-87" exactly as typed when a dash pair was read as unit-civic: the City also files whole complexes that way. */
  civicRaw: string | null;
  unit: string | null;
  /** Upper case, punctuation removed: "ST CLAIR". */
  streetName: string;
  /** City permit code ("AVE"), or null when none was typed. */
  streetType: string | null;
  direction: Direction | null;
  /** "North York" etc. when typed (shown, never used to filter). */
  placeHint: string | null;
  /** How the address reads back: "100 King St W". */
  display: string;
  /** Plain notes about how the input was read (shown to the person). */
  notes: ParsedNote[];
}

export type ParsedNote = { code: "unit-civic"; unit: string; civic: number } | { code: "range"; from: number; to: number } | { code: "place-dropped"; place: string };

export type AddressParseError = "empty" | "too-long" | "no-civic-number" | "no-street-name";

export type ParseResult = { ok: true; address: ParsedAddress } | { ok: false; reason: AddressParseError };

const clean = (s: string) =>
  s
    .normalize("NFKC")
    .replace(/[‐-―]/g, "-")
    .replace(/[’`]/g, "'")
    .replace(/\s+/g, " ")
    .trim();

/** "St. Clair" -> "ST CLAIR"; "O'Connor" -> "O'CONNOR" (the apostrophe is kept, the City keeps it). */
export function streetKey(s: string): string {
  return clean(s)
    .toUpperCase()
    .replace(/[.,]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** "STRATHEDEN" -> "Stratheden", "ST CLAIR" -> "St Clair" (display only). */
export function titleCase(s: string): string {
  return s.toLowerCase().replace(/(^|[\s'-])([a-z])/g, (_m, p: string, c: string) => p + c.toUpperCase());
}

const TYPE_LABEL: Record<string, string> = {
  AVE: "Ave", ST: "St", RD: "Rd", DR: "Dr", CRES: "Cres", BLVD: "Blvd", CRT: "Crt", PL: "Pl", CRCL: "Crcl", CRCT: "Crct", TRL: "Trl",
  GDNS: "Gdns", SQ: "Sq", GRV: "Grv", TER: "Ter", PKWY: "Pkwy", LANE: "Lane", WAY: "Way", GT: "Gt", HTS: "Hts", HILL: "Hill", PK: "Pk",
  PATH: "Path", LINE: "Line", WOOD: "Wood", WDS: "Wds", WALK: "Walk", PTWY: "Ptwy", MEWS: "Mews",
};

/** The City's own label for a permit type code ("AVE" -> "Ave"), which is also how address points spell it. */
export const typeLabel = (code: string | null): string | null => (code ? (TYPE_LABEL[code] ?? titleCase(code)) : null);

/** Strip ", Toronto, ON M5X 1A9"-style tails. Returns the street line and any place hint. */
function splitTail(raw: string): { line: string; place: string | null; dropped: string | null } {
  let s = raw.replace(POSTAL, " ").replace(/\s+/g, " ").trim();
  const parts = s.split(",").map((p) => p.trim()).filter(Boolean);
  let place: string | null = null;
  let dropped: string | null = null;
  if (parts.length > 1) {
    // The street line is the first part that starts with a civic number and a word
    // ("100 King St W"), else the first part holding a digit; everything after it is the tail.
    // "Unit 101, 100 King St W" must not read "Unit 101" as the street.
    const civicIdx = parts.findIndex((p) => /^\d{1,6}(?:\s*-\s*\d{1,6})?\s*[A-Z]?\s+\S*[A-Za-z]/i.test(p) && !UNIT_WORD.test(p));
    const idx = civicIdx !== -1 ? civicIdx : parts.findIndex((p) => /\d/.test(p));
    const lineIdx = idx === -1 ? 0 : idx;
    // "Unit 5, 100 King St W": a unit before the street line stays in front.
    const before = parts.slice(0, lineIdx).join(" ");
    const tail = parts.slice(lineIdx + 1).join(" ").replace(PROVINCE_TAIL, "").trim().toLowerCase();
    const hit = TORONTO_PLACES.find((p) => tail === p || tail.startsWith(`${p} `) || tail.endsWith(` ${p}`));
    if (hit) place = hit;
    if (tail) dropped = tail;
    s = `${before} ${parts[lineIdx]}`.trim();
  }
  // No commas: drop a trailing province/country, then a trailing place name.
  for (let i = 0; i < 3; i++) s = s.replace(PROVINCE_TAIL, "").trim();
  return { line: s, place, dropped };
}

const isType = (w: string) => Object.prototype.hasOwnProperty.call(STREET_TYPES, w.toLowerCase().replace(/\.$/, ""));
const isDir = (w: string) => Object.prototype.hasOwnProperty.call(DIRECTIONS, w.toLowerCase().replace(/\.$/, ""));

export function parseAddress(raw: string): ParseResult {
  const input = clean(String(raw ?? ""));
  if (!input) return { ok: false, reason: "empty" };
  if (input.length > 160) return { ok: false, reason: "too-long" };
  const notes: ParsedNote[] = [];

  const { line, place: commaPlace, dropped } = splitTail(input);
  let s = line;

  // Unit written as a word ("Unit 101", "Suite 5", "#5"), anywhere on the line.
  let unit: string | null = null;
  const uw = s.match(UNIT_WORD);
  if (uw) {
    unit = (uw[1] ?? uw[2] ?? uw[3]).toUpperCase();
    s = (s.slice(0, uw.index) + " " + s.slice((uw.index ?? 0) + uw[0].length)).replace(/\s+/g, " ").replace(/^[\s,-]+|[\s,-]+$/g, "").trim();
  }

  // Civic number with optional unit-dash or range, then the suffix: "101-100", "104-110", "12A", "12 1/2".
  const m = s.match(/^(\d{1,6})(?:\s*-\s*(\d{1,6}))?(?:\s*([A-Z])\b|\s+(1\/2)\b)?\s+(.*)$/i);
  if (!m) return { ok: false, reason: /\d/.test(s) ? "no-street-name" : "no-civic-number" };
  const a = Number(m[1]);
  const b = m[2] != null ? Number(m[2]) : null;
  let civic = a;
  let rangeTo: number | null = null;
  let civicRaw: string | null = null;
  if (b != null) {
    const looksLikeRange = a < b && a % 2 === b % 2 && b - a <= 40;
    if (looksLikeRange) {
      rangeTo = b;
      notes.push({ code: "range", from: a, to: b });
    } else {
      // Canada Post order: unit first, then the civic number.
      if (!unit) unit = String(a);
      civic = b;
      civicRaw = `${a}-${b}`;
      notes.push({ code: "unit-civic", unit: unit, civic: b });
    }
  }
  const civicSuffix = (m[3] ?? m[4] ?? null)?.toUpperCase() ?? null;
  let words = m[5].split(" ").filter(Boolean);

  // Trailing place names typed without a comma ("5 Stratheden Rd Toronto"): only after a type or direction word.
  let place = commaPlace;
  for (let guard = 0; guard < 3 && words.length > 2; guard++) {
    const tail2 = words.slice(-2).join(" ").toLowerCase();
    const tail1 = words[words.length - 1].toLowerCase();
    const hit2 = TORONTO_PLACES.includes(tail2) && (isType(words[words.length - 3]) || isDir(words[words.length - 3]));
    const hit1 = TORONTO_PLACES.includes(tail1) && (isType(words[words.length - 2]) || isDir(words[words.length - 2]));
    if (hit2) {
      place = place ?? tail2;
      words = words.slice(0, -2);
    } else if (hit1) {
      place = place ?? tail1;
      words = words.slice(0, -1);
    } else break;
  }
  if (dropped && !place) notes.push({ code: "place-dropped", place: dropped });

  let direction: Direction | null = null;
  if (words.length > 1 && isDir(words[words.length - 1])) {
    direction = DIRECTIONS[words[words.length - 1].toLowerCase().replace(/\.$/, "")];
    words = words.slice(0, -1);
  }
  let streetType: string | null = null;
  if (words.length > 1 && isType(words[words.length - 1])) {
    streetType = STREET_TYPES[words[words.length - 1].toLowerCase().replace(/\.$/, "")];
    words = words.slice(0, -1);
  }
  // "100 King W St" is not how anyone writes it, but "King St West" is covered above.
  const streetName = streetKey(words.join(" "));
  if (!streetName || !/[A-Z]/.test(streetName)) return { ok: false, reason: "no-street-name" };

  const num = `${civic}${civicSuffix ? (civicSuffix === "1/2" ? " 1/2" : civicSuffix) : ""}${rangeTo ? `-${rangeTo}` : ""}`;
  const display = [unit ? `${unit}-` : "", num, " ", titleCase(streetName), streetType ? ` ${typeLabel(streetType)}` : "", direction ? ` ${direction}` : ""].join("");
  const placeHint = place ? titleCase(place.replace(/^(?:city of|old|former)\s+/, "")) : null;
  return {
    ok: true,
    address: { input, civic, civicSuffix, rangeTo, civicRaw, unit, streetName, streetType, direction, placeHint, display, notes },
  };
}

/** The address-point number string the City stores ("12A", "5"). */
export const addressPointNumber = (a: Pick<ParsedAddress, "civic" | "civicSuffix">): string =>
  `${a.civic}${a.civicSuffix && a.civicSuffix !== "1/2" ? a.civicSuffix : ""}`;

/**
 * Every ADDRESS_NUMBER the City may store this address under. A complex or a
 * multi-address building is often ONE address point numbered as a range
 * ("1-87 Bredonhill Crt", LO_NUM 1, HI_NUM 87; cycle 3, 2026-11-29), so the
 * dash form a person typed is tried as well as the single civic.
 */
export function pointNumbers(a: Pick<ParsedAddress, "civic" | "civicSuffix" | "rangeTo"> & { civicRaw?: string | null }): string[] {
  const out = new Set<string>([addressPointNumber(a)]);
  if (a.rangeTo) out.add(`${a.civic}-${a.rangeTo}`);
  if (a.civicRaw) out.add(a.civicRaw);
  return [...out];
}

/** The permit STREET_NUM strings this address may be filed under ("12A", "12 A", "104-110"). */
export function permitStreetNums(a: Pick<ParsedAddress, "civic" | "civicSuffix" | "rangeTo"> & { civicRaw?: string | null }): string[] {
  const out = new Set<string>();
  if (a.civicSuffix && a.civicSuffix !== "1/2") {
    out.add(`${a.civic}${a.civicSuffix}`);
    out.add(`${a.civic} ${a.civicSuffix}`);
  } else if (a.civicSuffix === "1/2") {
    out.add(`${a.civic} 1/2`);
  } else {
    out.add(String(a.civic));
  }
  if (a.rangeTo) out.add(`${a.civic}-${a.rangeTo}`);
  if (a.civicRaw) out.add(a.civicRaw);
  return [...out];
}
