/**
 * Project collaborators: the pure rules (no database, unit-tested).
 *
 * A member tags another business on one of their projects: an existing PMRFP
 * company, or one that has not joined yet (by email). Nothing is shown in
 * public until the tagged business confirms. Either side can remove it later.
 */
import { createHash, randomBytes } from "node:crypto";

/** Pending or confirmed collaborators on one project. */
export const MAX_PER_PROJECT = 20;
/** New tags one company can make in 24 hours. */
export const MAX_NEW_PER_ORG_PER_DAY = 10;
/**
 * Collaborator emails the whole site may send in 24 hours, failures included.
 * info@pmrfp.com sends 100 a day, shared with sign-in and sign-up links.
 */
export const DAILY_EMAIL_CAP = 20;
/** An emailed link works for this long after it was sent. */
export const TOKEN_DAYS = 30;
/** The same pending invitation can be emailed again once a day at most. */
export const RESEND_AFTER_HOURS = 24;

export const ROLE_MAX = 80;
export const NAME_MAX = 160;

/** 32 random bytes, base64url: 43 characters. */
export const INVITE_TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

export function newInviteToken(random: (n: number) => Buffer = randomBytes): string {
  return random(32).toString("base64url");
}

export function isInviteToken(v: unknown): v is string {
  return typeof v === "string" && INVITE_TOKEN_RE.test(v);
}

/** Only this hash is stored (token_hash); the token itself lives in the email. */
export function hashInviteToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Collapse spaces, strip control characters, cap the length. Empty means invalid. */
function cleanText(v: unknown, max: number): string | null {
  if (typeof v !== "string") return null;
  // Control characters typed or pasted in become spaces.
  const s = v.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  return s && s.length <= max ? s : null;
}

/** What the business did on the project: "Electrical", "General contractor". */
export function cleanRole(v: unknown): string | null {
  return cleanText(v, ROLE_MAX);
}

export function cleanCompanyName(v: unknown): string | null {
  return cleanText(v, NAME_MAX);
}

const EMAIL_RE = /^[^@\s<>"]{1,64}@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

/** A plain address, lower-cased, or null. */
export function cleanInviteEmail(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim().toLowerCase();
  return s.length >= 3 && s.length <= 254 && EMAIL_RE.test(s) ? s : null;
}

export type TagProblem =
  | "invalid"
  | "not_found" // not your project, or you are not an active member of its company
  | "closed" // archived or rejected project
  | "own_org" // tagging your own company
  | "member_of_target" // you belong to the company you tagged
  | "target_unavailable" // not an approved, active, real listing
  | "duplicate" // already pending or confirmed on this project
  | "limit_project"
  | "limit_daily"
  | "unavailable"; // tables not applied yet, or a database error

export interface TagCounts {
  onProject: number;
  newToday: number;
}

/** The count limits, checked before the insert (the insert re-checks them). */
export function limitProblem(c: TagCounts): TagProblem | null {
  if (c.onProject >= MAX_PER_PROJECT) return "limit_project";
  if (c.newToday >= MAX_NEW_PER_ORG_PER_DAY) return "limit_daily";
  return null;
}

/** Has the emailed link run out? `sentAt` is notified_at. */
export function tokenExpired(sentAt: string | null, now = Date.now()): boolean {
  const t = sentAt ? Date.parse(sentAt) : NaN;
  return !Number.isFinite(t) || now - t > TOKEN_DAYS * 86_400_000;
}

/** Escape LIKE wildcards in a search term (used with ESCAPE '\'). */
export function likeTerm(q: string): string {
  return `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

/** A company search box value: 2 to 60 characters, else no search. */
export function searchQuery(v: unknown): string | null {
  const s = cleanText(v, 60);
  return s && s.length >= 2 ? s : null;
}
