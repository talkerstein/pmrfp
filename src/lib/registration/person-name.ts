import { z } from "zod";

/**
 * The name of the person behind an account, as they typed it (or as Google
 * gave it). Never derived from the email address and never invented: an
 * account without one shows "Not provided" and is not a qualified lead.
 *
 * Validation is deliberately light (names vary a lot): one letter at least,
 * no email address or web address, no control characters, 2 to 120 characters
 * after spaces are collapsed. The English messages match
 * auth.actions.validation in src/i18n/messages/auth.ts (matched by text).
 */
export const PERSON_NAME_MAX = 120;

/** Control characters plus the Unicode line and paragraph separators. */
const CONTROL = /[\p{Cc}\p{Zl}\p{Zp}]/u;
const LETTER = /\p{L}/u;
const WEB = /@|https?:\/\/|\bwww\./i;

export function normalizePersonName(raw: unknown): string {
  return typeof raw === "string" ? raw.normalize("NFC").replace(/\s+/g, " ").trim() : "";
}

export const personNameSchema = z.preprocess(
  normalizePersonName,
  z.string()
    .min(1, "Your name is required")
    .min(2, "Enter your name as you'd like us to address you")
    .max(PERSON_NAME_MAX, "Enter your name as you'd like us to address you")
    .refine((v) => !CONTROL.test(v) && LETTER.test(v) && !WEB.test(v), "Enter your name as you'd like us to address you"),
);

/** A stored name that is good enough to show as a person's name, or null. */
export function validPersonName(raw: unknown): string | null {
  const parsed = personNameSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}
