import { repairFeedText } from "./shared";
import { cleanTenderText, cleanTitleText, repairText } from "./text-repair";
import { RFX_LABEL, STATUS_LINE, isBadTenderTitle, labelTitle } from "./bad-title";
import { torontoTitle } from "./toronto-trades";
import type { TenderInsert } from "./canadabuys";
import { buyerFromSummary } from "@/lib/seo/rfp-meta";

/**
 * Public-tender titles arrive with the buyer's solicitation number glued to
 * the front ("EE517-270096 Snow removal…", "2026-029: FOUR PROJECTS IN…") and
 * a fair share are in all caps. On a card that reads like a raw data feed.
 *
 * `tidyTenderTitle` splits the number off into `reference` (the notice page
 * still shows it, since trades quote it when they bid) and calms all-caps
 * titles down to title case. Anything it isn't sure about is left alone.
 */

/** A code segment: letters optional, at least one digit ("EE517", "270096", "43174/75"). */
const SEG = String.raw`[A-Z]*\d[A-Z0-9]*(?:/\d+)?`;
/** A short all-caps suffix some buyers append ("RISO", "D", "N"). */
const TAIL = String.raw`[A-Z]{1,4}`;
/** Hyphenated code: two or more segments, then a separator or the end. */
const HYPHEN_CODE = new RegExp(String.raw`^(${SEG}(?:-(?:${SEG}|${TAIL}))+)-?(?=[\s,:;|–—-]|$)`);
/** Single-token code, only when a separator follows ("N400857584741, …", "061120 - …"). */
const SINGLE_CODE = new RegExp(String.raw`^(${SEG})(?=\s*[,:;|–—]|\s*-\s|-\s)`);
const LEADING_SEPARATORS = /^[\s,:;|–—-]+/;
/** Procurement boilerplate that says nothing on an RFP board. */
const NOISE_PREFIX = /^(?:RISO|RFP|RFQ)\s*[-–—:]\s*/i;
const NOISE_SUFFIX = /\s*[-–—]\s*(?:RISO|RFP|RFQ)\.?$/i;
/** "Retender EQ754-…", "RFQ CBI26-107 …": a procurement word in front of the code. */
const LEAD_WORD = /^(?:re-?tender|tender|rfp|rfq|rft|rfsq)\s+(?=[A-Z]*\d)/i;
const YEAR = /^(?:19|20)\d\d$/;

/** "2026-2027", "2025/26": a season, not a reference number ("2026-01" is a tender number). */
function isSeason(code: string): boolean {
  const m = code.match(/^((?:19|20)\d\d)[-/](\d{2}|\d{4})$/);
  if (!m) return false;
  const start = Number(m[1]);
  const end = m[2].length === 4 ? Number(m[2]) : Math.floor(start / 100) * 100 + Number(m[2]);
  return end > start && end - start <= 2;
}

const SMALL_WORDS = new Set([
  "a", "an", "and", "as", "at", "by", "for", "from", "in", "into", "of", "on", "or", "the", "to", "with",
  "à", "au", "aux", "avec", "dans", "de", "des", "du", "en", "entre", "et", "la", "le", "les", "par", "pour",
  "sans", "sous", "sur", "un", "une",
]);
/** Kept upper-case when an all-caps title is converted. */
const ACRONYMS = new Set([
  "HVAC", "CVAC", "HRV", "ERV", "RTU", "AHU", "LED", "UPS", "CCTV", "PA", "AC", "DC", "EV", "IT", "ITQ", "SA",
  "US", "USA", "VA", "VAMC", "NCO", "NRM", "IDIQ", "FY", "FFP", "NOAA", "FEMA", "NASA", "USDA", "USACE", "GSA", "DOD",
  "CFB", "DND", "RCMP", "CFIA", "PWGSC", "PSPC", "CGC", "NS", "NB", "NL", "PEI", "QC", "BC", "AB", "MB", "SK",
  "YT", "NT", "NU", "GTA", "HRM", "CBRM", "TTC", "TCHC", "CMHC", "GIWW", "SEAO", "EPIC", "QG",
]);
/** Short all-consonant tokens are initialisms ("HCM", "HPB", "APN"). */
const INITIALISM = /^[B-DF-HJ-NP-TV-XZ]{2,5}$/;
/** French elision: d', l', qu' … followed by the word. */
const ELISION = /^([dlcjmnst]|qu)(['’])(.+)$/i;

export interface TidyTitle {
  title: string;
  reference: string | null;
}

function isShouting(s: string): boolean {
  const letters = s.replace(/[^A-Za-zÀ-ÖØ-öø-ÿ]/g, "");
  if (letters.length < 12) return false;
  const upper = letters.replace(/[^A-ZÀ-ÖØ-Þ]/g, "").length;
  return upper / letters.length > 0.85;
}

const lower = (s: string) => s.toLocaleLowerCase("fr-CA");
const cap = (s: string) => s.charAt(0).toLocaleUpperCase("fr-CA") + s.slice(1);

/** One hyphen-free piece of a word, e.g. "VALLÉE", "D'ALARME", "J.O.R.". */
function casePiece(piece: string, first: boolean): string {
  const bare = piece.replace(/^[^A-Za-zÀ-ÿ0-9]+|[^A-Za-zÀ-ÿ0-9]+$/g, "");
  if (!bare || /\d/.test(bare) || ACRONYMS.has(bare.toUpperCase()) || INITIALISM.test(bare)) return piece;
  const elided = piece.match(ELISION);
  if (elided) return (first ? cap(lower(elided[1])) : lower(elided[1])) + elided[2] + casePiece(elided[3], true);
  if (!first && SMALL_WORDS.has(lower(bare))) return lower(piece);
  // Capitalise after an opening bracket, slash or full stop: "(périmètre", "J.O.R."
  return lower(piece).replace(/(^|[(/.])([a-zà-ÿ])/g, (_, sep: string, ch: string) => sep + ch.toLocaleUpperCase("fr-CA"));
}

function caseWord(word: string, first: boolean): string {
  return word
    .split("-")
    .map((piece, i) => casePiece(piece, first && i === 0))
    .join("-");
}

function titleCase(s: string): string {
  return s
    .split(/(\s+)/)
    .map((part, i) => (/^\s+$/.test(part) ? part : caseWord(part, i === 0)))
    .join("");
}

export function tidyTenderTitle(raw: string): TidyTitle {
  // Rows imported before clean() repaired feed text still carry U+FFFD.
  const original = repairFeedText(raw).trim();
  let title = original;
  let reference: string | null = null;

  const lead = title.match(LEAD_WORD)?.[0] ?? "";
  const candidate = title.slice(lead.length);
  const code = candidate.match(HYPHEN_CODE)?.[1] ?? candidate.match(SINGLE_CODE)?.[1] ?? null;
  if (code && !isSeason(code) && !YEAR.test(code)) {
    const rest = candidate.slice(code.length).replace(LEADING_SEPARATORS, "");
    // Only strip when a real title is left behind.
    if (rest.length >= 8 && /[A-Za-zÀ-ÿ]{3}/.test(rest) && /\s/.test(rest)) {
      title = rest;
      reference = code;
    }
  }

  const trimmed = title.replace(NOISE_PREFIX, "").replace(NOISE_SUFFIX, "");
  if (trimmed.length >= 8) title = trimmed;
  if (isShouting(title)) title = titleCase(title);
  return { title: cap(title), reference };
}

/** The other fields of a tender that can name the work when its title does not. */
export interface TitleContext {
  summary?: string | null;
  scope?: string | null;
  sourceNotes?: string | null;
  /** Page language for the last-resort "Tender from <buyer>" wording; English when not given. */
  lang?: string | null;
}

/** The last resort for a junk title: who is asking. Better than "Please see Ariba event…". */
const FROM_BUYER: Record<string, (buyer: string) => string> = {
  en: (buyer) => `Tender from ${buyer}`,
  fr: (buyer) => `Appel d'offres : ${buyer}`,
  es: (buyer) => `Licitación de ${buyer}`,
};

/**
 * "Tender from City of Toronto", when the summary is our own "Public tender
 * from <buyer>, posted on …" sentence. Null when it names no buyer.
 */
export function buyerTitle(ctx: TitleContext): string | null {
  const buyer = buyerFromSummary(ctx.summary);
  return buyer ? (FROM_BUYER[ctx.lang ?? "en"] ?? FROM_BUYER.en)(cleanTitleText(buyer)) : null;
}

/** "City of Toronto RFT #5799155325 · Facilities Management. Open Government Licence…" (an award's: "City of Toronto award · RFT #…"). */
const TORONTO_NOTES = /^City of Toronto (?:award · )?(RFT|RFQ|RFP|NRFP|RFSQ|RFI|REOI|OTP)[^#]*#(\d{5,})\s*·\s*([^.]+?)\./;

/**
 * A readable title for a tender whose stored title is junk (a cut-off fragment,
 * "Please see Ariba event ...", a URL): the first sentence of the description
 * that names the work, else the notice type, number and division. Null when no
 * field helps, so the caller keeps the stored title.
 */
export function betterTenderTitle(ctx: TitleContext): string | null {
  for (const text of [ctx.scope, ctx.summary]) {
    // An award's summary and scope open with our status line ("Awarded … to …"), and the
    // text after it is often the list of suppliers: never a title (tora-5679094606, Dec 6).
    // Our own "Public tender from <buyer>, posted on …" sentence names the buyer, not the work.
    if (!text || STATUS_LINE.test(text.trim()) || buyerFromSummary(text)) continue;
    const t = torontoTitle(text);
    if (t && !isBadTenderTitle(t)) return cleanTitleText(t);
  }
  const m = ctx.sourceNotes ? TORONTO_NOTES.exec(ctx.sourceNotes) : null;
  if (m && RFX_LABEL[m[1]]) return labelTitle(m[1], m[2], cleanTitleText(m[3]));
  return null;
}

/**
 * Where a heading's junk tail starts: a capitalised "This tender …" or "The work …"
 * (the next sentence), a portal pointer or a link.
 */
const JUNK_TAIL = /\s+(?:(?:This|The) (?:tender|contract|solicitation|call|works?|request|project|scope|City of Toronto|RF[A-Z]{1,3}|NRFP)\b|Ariba Discovery Posting Link\b|Please see\b|Refer to\b|https?:).*$/;
/** A heading cut there must not end mid-phrase ("Snow clearing for"). */
const DANGLING = /\b(?:a|an|and|at|by|for|from|in|of|on|or|the|to|under|with)$/i;

/**
 * A junk title that starts with a real heading keeps the heading:
 * "BOILER … AT TWO LONG TERM CARE HOMES This tender is only open to firms
 * pre-qualified under RFSQ No" → "BOILER … AT TWO LONG TERM CARE HOMES";
 * "Amos Waited Outdoor Pool … Ariba Discovery Posting Link: https://…" →
 * "Amos Waited Outdoor Pool …". Null when there is no such heading.
 */
export function salvageTitle(title: string): string | null {
  const t = title.trim();
  const head = t.replace(JUNK_TAIL, "").replace(/[\s,;:–-]+$/, "");
  if (head === t || head.length < 12 || DANGLING.test(head) || isBadTenderTitle(head)) return null;
  return head;
}

/**
 * What stands in for a junk title: its own heading, else a field that names the
 * work, else "Tender from <buyer>". Null (the caller keeps the stored title)
 * only when no field names the work or the buyer.
 */
function replacementTitle(title: string, ctx: TitleContext): string | null {
  return salvageTitle(title) ?? betterTenderTitle(ctx) ?? buyerTitle(ctx);
}

/**
 * The title as shown: broken characters repaired for every listing; public
 * tenders also get the number split off, shouting calmed and, when the stored
 * title is a fragment, a better one from the description. Titles a property
 * manager wrote keep their wording.
 */
export function displayTitle(title: string, sourceType: string | null | undefined, ctx: TitleContext = {}): TidyTitle {
  if (sourceType !== "public_source") return { title: cleanTitleText(title), reference: null };
  let t = cleanTitleText(title);
  if (isBadTenderTitle(t)) t = replacementTitle(t, ctx) ?? t;
  return tidyTenderTitle(t);
}

/** Body text as shown (summary, scope, requirements): repaired for every listing, tidied for public tenders. */
export function displayText(text: string | null | undefined, sourceType: string | null | undefined): string | null {
  if (text == null) return null;
  return sourceType === "public_source" ? cleanTenderText(text) : repairText(text);
}

/**
 * The import-time pass for every source: repairs the characters in a new or
 * refreshed listing's text and swaps a junk title for a better one. It never
 * touches `slug` or `source_url`, which are how a re-import finds the row it
 * already has, so a repaired title never moves a listing's address.
 */
export function repairTenderInsert<T extends Pick<TenderInsert, "title" | "summary" | "scope" | "requirements" | "submission_instructions" | "source_notes">>(ins: T): T {
  ins.summary = cleanTenderText(ins.summary);
  ins.scope = cleanTenderText(ins.scope);
  ins.requirements = ins.requirements == null ? null : cleanTenderText(ins.requirements);
  ins.submission_instructions = cleanTenderText(ins.submission_instructions);
  ins.source_notes = repairText(ins.source_notes);
  const title = cleanTitleText(ins.title);
  ins.title = isBadTenderTitle(title)
    ? replacementTitle(title, { summary: ins.summary, scope: ins.scope, sourceNotes: ins.source_notes }) ?? title
    : title;
  return ins;
}
