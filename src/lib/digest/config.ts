import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { CA_PROVINCES, US_STATES, US_STATE_NAMES } from "@/lib/geo";

/**
 * The free weekly email ("major projects + open bids + recent awards in your
 * province/state and trades"). Pure settings and checks, unit-tested.
 *
 * Sign-up and sending are decoupled. The sign-up forms always render and
 * store a pending, double opt-in subscriber; the one confirmation email is
 * transactional and goes out whenever Resend is configured. Only the weekly
 * email itself waits for WEEKLY_DIGEST_ENABLED ("1" or "true"): until then
 * the cron only dry-runs.
 */

export function weeklyDigestEnabled(env: string | undefined = process.env.WEEKLY_DIGEST_ENABLED): boolean {
  return env === "1" || env === "true";
}

/** CASL / CAN-SPAM sender identification, in every weekly email's footer. */
export const DIGEST_SENDER = "Talkerstein Consulting Group";
export const DIGEST_ADDRESS = "5050 Dufferin St., Toronto, ON M3H 5T5";
export const CONSENT_VERSION = "v1-2026-10";
export const MAX_DIGEST_TRADES = 5;
/** A confirmation link works for 7 days. */
export const CONFIRM_TTL_MS = 7 * 86_400_000;
/** At most one confirmation email per address per 10 minutes. */
export const CONFIRM_RESEND_MS = 10 * 60_000;
/** Weekly: never twice inside 6 days, whatever triggers the cron. */
export const MIN_GAP_MS = 6 * 86_400_000;
export const DIGEST_BUCKETS = 4;

export type DigestCountry = "CA" | "US";
export type DigestLang = "en" | "fr" | "es";
export type SubscriberStatus = "pending" | "active" | "unsubscribed" | "bounced";

/** Provinces/states we serve, per country. Never mixed. */
export function placesOf(country: DigestCountry): readonly string[] {
  return country === "US" ? US_STATE_NAMES : CA_PROVINCES;
}

export interface DigestSignupInput {
  email: string;
  country: DigestCountry;
  province: string;
  trades: string[];
  lang: DigestLang;
  consent: boolean;
  source: string;
}

export type DigestSignupError = "email" | "province" | "consent" | "trades";

const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,24}$/i;
const SOURCES = new Set([
  "home", "major-projects", "benchmarks", "forum", "contract-winners", "contract-winner", "weekly-email",
  // The one-field "Email me bids like this" box (components/growth/bid-alert-box).
  "bid-alert-rfp", "bid-alert-winner", "bid-alert-insights", "bid-alert-benchmark",
  "bid-alert-supplier", "bid-alert-trade", "bid-alert-project",
  // The two boxes on /rfps: in the list, and in the sidebar.
  "board", "bid-alert-board",
]);
/** The column allows up to 10 trades (a box can add one to a pending sign-up). */
export const MAX_STORED_TRADES = 10;

/** Form fields → a clean sign-up, or the first problem. `validTrades` = the trade slugs that exist. */
export function parseDigestSignup(
  f: { email?: unknown; country?: unknown; province?: unknown; trades?: unknown; lang?: unknown; consent?: unknown; source?: unknown },
  validTrades: ReadonlySet<string>,
): { ok: true; value: DigestSignupInput } | { ok: false; error: DigestSignupError } {
  const email = String(f.email ?? "").trim().slice(0, 254);
  if (!EMAIL.test(email)) return { ok: false, error: "email" };
  const country: DigestCountry = f.country === "US" ? "US" : "CA";
  const province = String(f.province ?? "").trim();
  // The province/state must belong to the chosen country.
  if (!placesOf(country).includes(province)) return { ok: false, error: "province" };
  const raw = Array.isArray(f.trades) ? f.trades : f.trades ? [f.trades] : [];
  const trades = [...new Set(raw.map((t) => String(t).trim()).filter((t) => validTrades.has(t)))];
  if (trades.length > MAX_DIGEST_TRADES) return { ok: false, error: "trades" };
  if (f.consent !== true && f.consent !== "on" && f.consent !== "1" && f.consent !== "yes") return { ok: false, error: "consent" };
  const lang: DigestLang = f.lang === "fr" || f.lang === "es" ? f.lang : "en";
  const source = SOURCES.has(String(f.source)) ? String(f.source) : "site";
  return { ok: true, value: { email, country, province, trades, lang, consent: true, source } };
}

/* ------------------------------------------------------------------ "email me bids like this" */

const CA_CODES: Record<string, string> = {
  ON: "Ontario", QC: "Quebec", BC: "British Columbia", AB: "Alberta", MB: "Manitoba",
  SK: "Saskatchewan", NS: "Nova Scotia", NB: "New Brunswick", NL: "Newfoundland and Labrador",
  PE: "Prince Edward Island", YT: "Yukon", NT: "Northwest Territories", NU: "Nunavut",
};
const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();

/**
 * A page's province/state (full name, code, any case or accents: "Québec",
 * "QC", "texas") → the country and the exact name the sign-up stores, or
 * null when it isn't one we serve (then the box doesn't render). Pure.
 */
export function bidAlertPlace(raw: string | null | undefined): { country: DigestCountry; province: string } | null {
  const p = (raw ?? "").trim();
  if (!p) return null;
  const f = fold(p);
  const ca = CA_PROVINCES.find((n) => fold(n) === f) ?? CA_CODES[p.toUpperCase()];
  if (ca) return { country: "CA", province: ca };
  const us = US_STATE_NAMES.find((n) => fold(n) === f);
  if (us) return { country: "US", province: us };
  return null;
}

/* ------------------------------------------------------------------ what a sign-up does */

export interface ExistingSubscriber {
  status: string;
  confirm_sent_at: string | null;
  trades?: string[] | null;
}

export type SubscribeDecision =
  | { kind: "skip" }
  | { kind: "write"; trades: string[]; sendConfirm: boolean };

/**
 * What a sign-up does to the stored row, whatever the form. Pure.
 * - Suppressed, bounced or already active: nothing (the visitor still sees
 *   "check your inbox", so the form never reveals who is subscribed).
 * - Pending with a confirmation sent in the last 10 minutes: nothing.
 * - Otherwise the row is written. A pending sign-up keeps its trades and
 *   gains the new ones (a second "email me bids like this" adds a trade);
 *   an unsubscribed one starts over with the new choice.
 * - The confirmation email goes out only when email can actually send
 *   (`emailReady`). If not, the row stays pending with no confirmation sent
 *   (its token can't validate without a sent time) and the next sign-up
 *   with that address sends it.
 */
export function decideSubscribe(
  existing: ExistingSubscriber | null,
  suppressed: boolean,
  trades: readonly string[],
  emailReady: boolean,
  now = Date.now(),
): SubscribeDecision {
  if (suppressed || existing?.status === "bounced" || existing?.status === "active") return { kind: "skip" };
  if (existing?.status === "pending" && existing.confirm_sent_at && now - Date.parse(existing.confirm_sent_at) < CONFIRM_RESEND_MS) return { kind: "skip" };
  const merged = existing?.status === "pending" ? [...new Set([...(existing.trades ?? []), ...trades])] : [...trades];
  return { kind: "write", trades: merged.slice(0, MAX_STORED_TRADES), sendConfirm: emailReady };
}

/* ------------------------------------------------------------------ members who ask for it at onboarding */

/**
 * The tick box on the onboarding form (auth.onboarding.weeklyEmailLabel,
 * en/fr/es). Bump when a word of that label changes; test/unit/
 * honest-first.test.ts pins the words to this version.
 */
export const MEMBER_CONSENT_VERSION = "member-v1-2026-11";
/** digest_subscribers.source for a member who ticked the box. */
export const MEMBER_SOURCE = "onboarding";

/**
 * The box starts UNTICKED and only an explicit tick counts (CASL): a missing
 * field, an old form or a browser that skipped it is a "no".
 */
export function weeklyEmailTicked(v: unknown): boolean {
  return typeof v === "string" && ["on", "1", "true", "yes"].includes(v.trim().toLowerCase());
}

/**
 * The company's province/state as typed at onboarding (a free-text box:
 * "Ontario", "QC", "texas", "TX") → the country and the exact name the
 * weekly email stores, or null when it isn't a place we serve. Pure.
 */
export function memberDigestPlace(raw: string | null | undefined): { country: DigestCountry; province: string } | null {
  const named = bidAlertPlace(raw);
  if (named) return named;
  const state = US_STATES[(raw ?? "").trim().toUpperCase()];
  return state ? { country: "US", province: state } : null;
}

export type MemberSubscribeDecision =
  | { kind: "skip"; why: "unconfirmed" | "suppressed" | "bounced" | "active" | "place" }
  | { kind: "write"; country: DigestCountry; province: string; trades: string[] };

/**
 * What ticking the box does to the weekly list. Pure.
 *
 * A member's address is already proven (the emailed link, a confirmed
 * password sign-up, or Google), so the row goes straight to active: no second
 * confirmation email. An address that is NOT confirmed is never added here.
 *
 * - Suppressed or bounced: nothing, as everywhere else.
 * - Already active: nothing. They keep the place and trades they chose.
 * - Pending (they used a sign-up box and never clicked its link): activated,
 *   keeping those trades and adding the company's.
 * - Unsubscribed: a fresh tick is a fresh yes, with the company's trades.
 * - The province/state must be one we serve, in its own country (never mixed).
 * - More trades than the column holds (10): stored as "all trades" (an empty
 *   list), so nothing in their province is left out.
 */
export function decideMemberSubscribe(input: {
  emailConfirmed: boolean;
  existing: ExistingSubscriber | null;
  suppressed: boolean;
  provinceRaw: string | null | undefined;
  trades: readonly string[];
  validTrades: ReadonlySet<string>;
}): MemberSubscribeDecision {
  if (!input.emailConfirmed) return { kind: "skip", why: "unconfirmed" };
  if (input.suppressed) return { kind: "skip", why: "suppressed" };
  if (input.existing?.status === "bounced") return { kind: "skip", why: "bounced" };
  if (input.existing?.status === "active") return { kind: "skip", why: "active" };
  const place = memberDigestPlace(input.provinceRaw);
  if (!place) return { kind: "skip", why: "place" };
  const own = input.trades.map((t) => String(t).trim()).filter((t) => input.validTrades.has(t));
  const kept = input.existing?.status === "pending" ? (input.existing.trades ?? []).filter((t) => input.validTrades.has(t)) : [];
  const merged = [...new Set([...kept, ...own])];
  return { kind: "write", ...place, trades: merged.length > MAX_STORED_TRADES ? [] : merged };
}

/* ------------------------------------------------------------------ double opt-in */

export function newConfirmToken(): { token: string; hash: string } {
  const token = randomBytes(24).toString("base64url");
  return { token, hash: hashToken(token) };
}

export function hashToken(token: string): string {
  return createHash("sha256").update(`digest-confirm:${token}`).digest("hex");
}

/** The link's token matches the stored hash and the link is under 7 days old. */
export function confirmTokenValid(token: string | null | undefined, storedHash: string | null | undefined, sentAt: string | null | undefined, now = Date.now()): boolean {
  if (!token || !storedHash || !sentAt) return false;
  const sent = Date.parse(sentAt);
  if (!Number.isFinite(sent) || now - sent > CONFIRM_TTL_MS) return false;
  const a = Buffer.from(hashToken(token));
  const b = Buffer.from(storedHash);
  return a.length === b.length && timingSafeEqual(a, b);
}

/* ------------------------------------------------------------------ who gets this week's email */

export interface SendCandidate {
  status: SubscriberStatus;
  emailKey: string;
  lastSentAt: string | null;
}

/**
 * Only CONFIRMED (active) subscribers, never a suppressed address (bounce,
 * complaint, manual), never twice inside 6 days. A pending sign-up gets
 * nothing but its one confirmation email.
 */
export function isSendable(s: SendCandidate, suppressed: ReadonlySet<string>, now = Date.now()): boolean {
  if (s.status !== "active") return false;
  if (suppressed.has(s.emailKey)) return false;
  if (s.lastSentAt && now - Date.parse(s.lastSentAt) < MIN_GAP_MS) return false;
  return true;
}

/** Staggered weekly send: the cron runs at :05, :20, :35, :50 and each run takes one quarter. */
export function bucketForMinute(minute: number): number {
  return Math.min(DIGEST_BUCKETS - 1, Math.max(0, Math.floor(minute / 15)));
}
