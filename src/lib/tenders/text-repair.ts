/**
 * One place that turns the broken characters in buyer feeds into readable text.
 *
 * Where they come from:
 *  - Word and Excel paste bullets as private-use glyphs of the Symbol and
 *    Wingdings fonts (U+F0A7, U+F0B7, U+F076, U+F0D8 ...). Without the font
 *    they show as a missing-glyph box.
 *  - `&#146;` style HTML entities are Windows-1252 codes, but
 *    String.fromCharCode(146) is the invisible C1 control U+0092, not a quote.
 *  - Some CSV exports carry U+FFFD where a dash or quote used to be.
 *
 * Pure and idempotent: repairing repaired text changes nothing. Accents,
 * apostrophes, ampersands and any other real character are never touched.
 */

/** Windows-1252 0x80-0x9F. Codes with no character (0x81, 0x8D, 0x8F, 0x90, 0x9D) are absent. */
const WIN1252: Record<number, string> = {
  0x80: "€", 0x82: "‚", 0x83: "ƒ", 0x84: "„", 0x85: "…", 0x86: "†", 0x87: "‡", 0x88: "ˆ", 0x89: "‰",
  0x8a: "Š", 0x8b: "‹", 0x8c: "Œ", 0x8e: "Ž", 0x91: "‘", 0x92: "’", 0x93: "“", 0x94: "”", 0x95: "•",
  0x96: "–", 0x97: "—", 0x98: "˜", 0x99: "™", 0x9a: "š", 0x9b: "›", 0x9c: "œ", 0x9e: "ž", 0x9f: "Ÿ",
};

/** A character from an HTML numeric entity or any code unit, read the way a browser reads it. */
export function codePointToText(code: number): string {
  if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) return "";
  if (code >= 0x80 && code <= 0x9f) return WIN1252[code] ?? "";
  if (code === 0) return "";
  return String.fromCodePoint(code);
}

/** Symbol / Wingdings list-bullet glyphs Word writes into the private-use area. */
const PUA_BULLET = /[\uF0A7\uF0B7\uF076\uF0D8\uF0A8\uF0FC\uF06C\uF09F\uF0A2\uF0B2\uF0E0\uF0FB\uF0FE\uF0A3\uF0B0\uF02D\uF0D6\uF0AB]/g;
/** Any other private-use character: BMP area and the two supplementary areas. */
const PUA_OTHER = /[\uE000-\uF8FF]|[\u{F0000}-\u{FFFFD}]|[\u{100000}-\u{10FFFD}]/gu;
/** C0 and C1 controls except tab and newline (the C1 range is mapped first). */
const CONTROLS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
/** Zero-width and bidi marks that print as boxes in some fonts. */
const INVISIBLE = /[​-‏‪-‮⁠-⁤﻿­]/g;

/**
 * Mojibake: UTF-8 bytes that were read as Windows-1252, so "’" arrives as
 * "â€™", "–" as "â€“", "é" as "Ã©". A byte in 0x80-0xBF shows up either as its
 * Windows-1252 character ("€", "™", "©") or, for the five codes Windows-1252
 * leaves empty, as a C1 control.
 */
const WIN1252_BYTE = new Map<string, number>(Object.entries(WIN1252).map(([code, ch]) => [ch, Number(code)]));
const CONT = String.raw`[\u0080-¿${Object.values(WIN1252).join("")}]`;
/**
 * Only the lead bytes real mojibake uses: Â and Ã (accents and Latin-1 signs),
 * Å (œ, Œ, š, ž, Ÿ) and â (curly quotes, dashes, bullets, the euro sign), each
 * followed by as many continuation bytes as UTF-8 needs. Wider lead ranges
 * would misread real French: "RÉNOVÉ»" is not a broken character.
 */
const MOJIBAKE = new RegExp(`[ÂÃÅ]${CONT}|â${CONT}{2}|ï»¿`, "g");
/** "â€" left behind when the feed dropped the invisible third byte of a closing quote ("â€\u009D"). */
const MOJIBAKE_QUOTE_STUB = /â€(?=[\s.,;:!?)]|$)/g;

const byteOf = (ch: string): number => WIN1252_BYTE.get(ch) ?? ch.charCodeAt(0);

function decodeMojibake(seq: string): string {
  if (seq === "ï»¿") return ""; // a byte-order mark
  const b = [...seq].map(byteOf);
  const cp = b.length === 2 ? ((b[0] & 0x1f) << 6) | (b[1] & 0x3f) : ((b[0] & 0x0f) << 12) | ((b[1] & 0x3f) << 6) | (b[2] & 0x3f);
  return String.fromCodePoint(cp);
}

export interface RepairOptions {
  /**
   * What a list bullet becomes. "•" (default) keeps lists readable in a
   * description; "; " reads right inside a one-line title; "" drops it.
   */
  bullet?: string;
}

/**
 * Readable text from feed text. Does not touch line breaks or spacing beyond
 * non-breaking spaces; use `cleanTenderText` for a single-line field.
 */
export function repairText(input: string, opts: RepairOptions = {}): string {
  if (!input) return "";
  const bullet = opts.bullet ?? "•";
  let s = input
    // First, so the characters it restores (a C1 code, a no-break space) get the passes below.
    .replace(MOJIBAKE, decodeMojibake)
    .replace(MOJIBAKE_QUOTE_STUB, "”")
    // A U+FFFD between spaces was a dash; anywhere else it was lost, so it goes.
    .replace(/\s�\s/g, " – ")
    .replace(/�/g, "")
    .replace(/[\u0080-\u009F]/g, (c) => WIN1252[c.charCodeAt(0)] ?? "")
    .replace(PUA_BULLET, "\uE000")
    .replace(PUA_OTHER, (c) => (c === "\uE000" ? c : ""))
    .replace(CONTROLS, "")
    .replace(INVISIBLE, "")
    .replace(/[   ]/g, " ");
  // The marker \uE000 stands for one bullet: gather runs and surrounding blanks.
  s = s.replace(/[ \t]*\uE000[ \t\uE000]*/g, bullet === "" ? " " : bullet === "•" ? " • " : bullet);
  return s.normalize("NFC");
}

/**
 * One tidy line (or paragraph block) of feed text: repaired, NFC, with runs of
 * blanks collapsed and no bullet left hanging at the start or end.
 */
export function cleanTenderText(input: string | null | undefined, opts: RepairOptions = {}): string {
  if (!input) return "";
  let s = repairText(input, opts).replace(/\r/g, "");
  s = s.replace(/[ \t]{2,}/g, " ").replace(/ *\n */g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  if (opts.bullet === "; ") s = s.replace(/^[;•\s]+/, "").replace(/[;\s]+$/, "").replace(/;\s*;/g, ";");
  return s;
}

/**
 * What a title may start with: a letter, a digit, a quote, "(", "[" or "#".
 * Anything else in front is a list glyph the feed left behind ("§ Refrigeration
 * equipment upgrades": Word's Symbol-font bullet, saved as a section sign).
 */
const LEADING_GLYPHS = /^[^\p{L}\p{N}"'“”‘’«‹(\[#$¿¡]+/u;

/** A title: one line, bullets become "; ", leading glyphs and leading and trailing bullets dropped. */
export function cleanTitleText(input: string | null | undefined): string {
  const title = cleanTenderText(input, { bullet: "; " }).replace(/\s*\n\s*/g, " ").replace(/ {2,}/g, " ").trim();
  // A title that is nothing but marks is left as it is: the junk-title rules deal with it.
  return title.replace(LEADING_GLYPHS, "") || title;
}
