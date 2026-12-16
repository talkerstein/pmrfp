/**
 * Member referrals: the pure rules (unit-tested, no database, client-safe).
 *
 * Every member gets one persistent link, pmrfp.com/r/<code>. A visit sets a
 * first-party cookie; the account created in that browser is credited to the
 * code's owner once, at most, and never to the same person (same user, same
 * mailbox). A referral from someone at the same company domain is kept but
 * flagged, so it does not count as a "successful" referral on either side.
 *
 * No money or credit is attached to a referral (decision Dec 6: referral
 * rewards stay off until 40 pay). reward_status exists in the table so a
 * reward can be added later without a schema change.
 */
import { emailDomain, isFreeEmailDomain, sameMailbox } from "@/lib/dedupe/email";

/** No 0/1/i/l/o: a code read aloud or retyped from a screenshot still works. */
const CODE_ALPHABET = "23456789abcdefghjkmnpqrstuvwxyz";
export const REF_CODE_LENGTH = 8;
export const REF_CODE_RE = /^[2-9a-hjkmnp-z]{8}$/;

/** First-party cookie holding the code of the link the visitor arrived by. */
export const REF_COOKIE = "pmrfp_ref";
export const REF_COOKIE_DAYS = 90;
export const REF_PATH = "/r";

/** UTM tags a referral visit carries, so the existing sign-up attribution reads it as a referral. */
export const REF_UTM = { utm_source: "member-referral", utm_medium: "referral", utm_campaign: "refer-a-friend" } as const;

export function isRefCode(v: unknown): v is string {
  return typeof v === "string" && REF_CODE_RE.test(v);
}

export type RefSource = "link" | "collaborator_invite";

export interface RefCookie {
  code: string;
  /** When the visitor followed the link (ms since epoch). */
  at: number;
  source: RefSource;
}

/** Cookie value: `<code>.<ms>.<l|c>`. Holds no personal data. */
export function refCookieValue(code: string, at: number, source: RefSource = "link"): string {
  return `${code}.${Math.trunc(at)}.${source === "collaborator_invite" ? "c" : "l"}`;
}

export function parseRefCookie(v: string | null | undefined): RefCookie | null {
  const m = /^([2-9a-hjkmnp-z]{8})\.(\d{10,14})(?:\.([lc]))?$/.exec(v ?? "");
  if (!m) return null;
  return { code: m[1], at: Number(m[2]), source: m[3] === "c" ? "collaborator_invite" : "link" };
}

/** A fresh random code. `random` returns bytes (crypto.getRandomValues in production, fixed in tests). */
export function newRefCode(random: (n: number) => Uint8Array): string {
  const bytes = random(REF_CODE_LENGTH);
  let out = "";
  for (let i = 0; i < REF_CODE_LENGTH; i++) out += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  return out;
}

export function referralLink(siteBase: string, code: string): string {
  return `${siteBase.replace(/\/$/, "")}${REF_PATH}/${code}`;
}

export interface Party {
  userId: string;
  email: string;
}

export type ReferralBlock = "self" | "same_mailbox";
export type ReferralFlag = "same_company_domain" | null;

/** Why a referral can't be credited at all, or null when it can. */
export function referralBlock(referrer: Party, joiner: Party): ReferralBlock | null {
  if (referrer.userId === joiner.userId) return "self";
  if (sameMailbox(referrer.email, joiner.email)) return "same_mailbox";
  return null;
}

/**
 * A colleague at the same company domain: allowed (it is a real new account)
 * but flagged, and not counted as a successful referral. Free mailboxes
 * (gmail.com, ...) say nothing about a company, so they never flag.
 */
export function referralFlag(referrer: Party, joiner: Party): ReferralFlag {
  const a = emailDomain(referrer.email);
  const b = emailDomain(joiner.email);
  return a && a === b && !isFreeEmailDomain(a) ? "same_company_domain" : null;
}

/** Where a referral has got to. Read from live data, never stored twice. */
export type ReferralStage = "joined" | "profile_complete" | "paid";

export interface ReferralCounts {
  clicks: number;
  joined: number;
  profileComplete: number;
  paid: number;
  flagged: number;
}

export interface ReferralRowState {
  flag: string | null;
  profileComplete: boolean;
  paid: boolean;
}

/** "Successful" = joined and not flagged; profile and paid are subsets of it. */
export function countReferrals(clicks: number, rows: ReferralRowState[]): ReferralCounts {
  const counted = rows.filter((r) => !r.flag);
  return {
    clicks: Math.max(0, Math.trunc(clicks) || 0),
    joined: counted.length,
    profileComplete: counted.filter((r) => r.profileComplete).length,
    paid: counted.filter((r) => r.paid).length,
    flagged: rows.length - counted.length,
  };
}

/* ------------------------------------------------------------------ sharing */

export type InviteLang = "en" | "fr" | "es";

const INVITE: Record<InviteLang, string> = {
  en: "Hey, I've joined PMRFP, a platform for finding projects, connecting with industry professionals and bidding on new opportunities. Thought it might be useful for your business too. It's free to join.",
  fr: "Salut, je me suis inscrit sur PMRFP, une plateforme pour trouver des projets, rencontrer des pros de l'industrie et soumissionner sur de nouvelles occasions. Ça pourrait être utile pour ton entreprise aussi. L'inscription est gratuite.",
  es: "Hola, me uní a PMRFP, una plataforma para encontrar proyectos, conectar con profesionales del sector y licitar en nuevas oportunidades. Pensé que podría servirle a tu negocio también. Unirse es gratis.",
};

const SUBJECT: Record<InviteLang, string> = {
  en: "Thought PMRFP might be useful for you",
  fr: "PMRFP pourrait t'être utile",
  es: "PMRFP podría servirte",
};

export const INVITE_MAX = 600;

export function defaultInvite(lang: InviteLang): string {
  return INVITE[lang] ?? INVITE.en;
}

export function inviteSubject(lang: InviteLang): string {
  return SUBJECT[lang] ?? SUBJECT.en;
}

/** The message as sent: the member's own words (trimmed, capped), then the link on its own line. */
export function inviteMessage(text: string | null | undefined, link: string, lang: InviteLang): string {
  const body = (text ?? "").trim().slice(0, INVITE_MAX) || defaultInvite(lang);
  return `${body}\n\n${link}`;
}

export interface ShareTargets {
  whatsapp: string;
  email: string;
  linkedin: string;
  sms: string;
}

/** Share URLs. LinkedIn only takes the link (it reads the page's own title and image). */
export function shareTargets(message: string, link: string, subject: string): ShareTargets {
  const enc = encodeURIComponent;
  return {
    whatsapp: `https://wa.me/?text=${enc(message)}`,
    email: `mailto:?subject=${enc(subject)}&body=${enc(message)}`,
    linkedin: `https://www.linkedin.com/sharing/share-offsite/?url=${enc(link)}`,
    sms: `sms:?&body=${enc(message)}`,
  };
}
