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

/** A title: one line, bullets become "; ", leading and trailing bullets dropped. */
export function cleanTitleText(input: string | null | undefined): string {
  return cleanTenderText(input, { bullet: "; " }).replace(/\s*\n\s*/g, " ").replace(/ {2,}/g, " ").trim();
}
