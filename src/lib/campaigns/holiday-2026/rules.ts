/**
 * The 2026 holiday email ("A little holiday homework from PMRFP"): who gets
 * it, why everyone else doesn't, and what each person's copy shows. Pure
 * (unit-tested); the database reads are in ./store, the email in ./email.
 *
 * Only real account data is used: the profile percentage is the same
 * "Finish your listing" score the dashboard shows, tasks already done are
 * hidden, and nothing is invented when a field is missing.
 */
import { isInternalEmail } from "@/lib/lifecycle/rescue";
import { FINISH_PATH, isStepDone, stepsFor, type ListingFields } from "@/lib/organizations/listing-steps";

export const CAMPAIGN = "holiday-2026";
export const SUBJECT = "A little holiday homework from PMRFP 🎄";
export const PREHEADER = "Five simple ways to get more out of PMRFP in 2027.";
/** Display name on the From line; the address is always info@pmrfp.com. */
export const FROM_NAME = "PMRFP";

/**
 * The bulk send is on unless this env var is set to an off value (0, false,
 * off, no, disabled). Rishon said `launch holiday` on Dec 18, 2026; the server
 * switch waited on Dev for three days, so it is switched on in code (Dec 21),
 * the same way as the condo pilot (PR 369). Every batch still needs an admin
 * to type "SEND <n>" on the page, and the daily cap still applies.
 */
export const SEND_FLAG = "HOLIDAY_2026_SEND";
/** info@pmrfp.com sends 100 a day, shared with sign-in and sign-up links: the campaign takes at most this many. */
export const DAILY_CAP_DEFAULT = 40;
export const DAILY_CAP_MAX = 60;

export function dailyCap(env: Record<string, string | undefined> = process.env): number {
  const n = Number(env.HOLIDAY_2026_DAILY_CAP);
  return Number.isInteger(n) && n > 0 ? Math.min(n, DAILY_CAP_MAX) : DAILY_CAP_DEFAULT;
}

export function sendEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return !/^(0|false|off|no|disabled)$/i.test((env[SEND_FLAG] ?? "").trim());
}

/**
 * Consent basis. "notice": the account holder was told at sign-up that PMRFP
 * emails "tips for getting set up on PMRFP" (the lifecycle emails' basis, with
 * the same opt-out). "opted_in": only people who ticked the optional
 * marketing box. The admin page shows both counts; notice is the default.
 */
export type ConsentMode = "notice" | "opted_in";

export type Variant = "business" | "pm" | "other";
export type TaskKey = "profile" | "photos" | "badge" | "refer" | "collaborators" | "post";

export interface Candidate extends ListingFields {
  userId: string;
  email: string;
  fullName: string | null;
  role: string;
  status: string;
  onboardingCompleted: boolean;
  /** Auth record says the address was confirmed. null = unknown (not read). */
  emailVerified: boolean | null;
  banned: boolean;
  orgId: string | null;
  orgName: string | null;
  orgType: string | null;
  orgSlug: string | null;
  orgDemo: boolean;
  orgStatus: string | null;
  profileStatus: string | null;
  /** subscriptions.status for the org, if any. */
  subStatus: string | null;
  /** email_suppressions.reason, if the address is suppressed. */
  suppression: string | null;
  /** digest_subscribers.status for the address, if any. */
  digestStatus: string | null;
  lifecycleEmails: boolean;
  channelEmail: boolean;
  newRfps: string | null;
  marketingConsent: boolean;
  /** Projects with at least one photo. */
  photoProjects: number;
  /** The company's badge was claimed or seen on a website. */
  badgeSeen: boolean;
  /** This campaign's send-log status for the person, if any. */
  sendStatus: "sending" | "sent" | "failed" | null;
}

export const EXCLUSIONS = [
  "inactive",
  "admin",
  "invalid_email",
  "internal",
  "unverified",
  "paying",
  "bounced",
  "unsubscribed",
  "no_marketing_consent",
  "already_sent",
] as const;
export type Exclusion = (typeof EXCLUSIONS)[number];

export const EXCLUSION_LABEL: Record<Exclusion, string> = {
  inactive: "Suspended, deleted or banned account",
  admin: "Admin account",
  invalid_email: "Invalid email address",
  internal: "Internal, test or demo account",
  unverified: "Email address never confirmed",
  paying: "Paying subscriber (active, comped, past due or unpaid)",
  bounced: "Bounced or complained",
  unsubscribed: "Unsubscribed or opted out of tips emails",
  no_marketing_consent: "No marketing opt-in (strict mode only)",
  already_sent: "Already sent this campaign",
};

const EMAIL_RE = /^[^\s@<>()[\],;:"]+@[^\s@<>()[\],;:"]+\.[a-z]{2,}$/i;
const PAYING = new Set(["active", "comped", "past_due", "unpaid"]);

/** Why this person doesn't get the email, or null when they do. The first reason that applies wins. */
export function exclusionFor(c: Candidate, mode: ConsentMode = "notice"): Exclusion | null {
  if (c.status !== "active" || c.banned) return "inactive";
  if (c.role === "admin" || c.role === "super_admin") return "admin";
  if (!EMAIL_RE.test(c.email.trim())) return "invalid_email";
  if (isInternalEmail(c.email) || c.orgDemo) return "internal";
  if (c.emailVerified === false) return "unverified";
  if (c.subStatus && PAYING.has(c.subStatus)) return "paying";
  if (c.suppression === "bounce" || c.suppression === "complaint" || c.digestStatus === "bounced") return "bounced";
  if (c.suppression || c.digestStatus === "unsubscribed" || !c.lifecycleEmails || !c.channelEmail || c.newRfps === "off") return "unsubscribed";
  if (mode === "opted_in" && !c.marketingConsent) return "no_marketing_consent";
  if (c.sendStatus) return "already_sent";
  return null;
}

const BUSINESS_ORGS = new Set(["trade_company", "supplier"]);

export function variantFor(c: Pick<Candidate, "role" | "orgId" | "orgType">): Variant {
  if ((c.role === "trade" || c.role === "supplier") && c.orgId && c.orgType && BUSINESS_ORGS.has(c.orgType)) return "business";
  if (c.role === "property_manager" || c.role === "real_estate_agent") return "pm";
  return "other";
}

/** The company's "Finish your listing" score, 0-100 (same steps as the dashboard card). */
export function listingPercent(org: ListingFields): number {
  const steps = stepsFor(org);
  return steps.length ? Math.round((steps.filter((s) => isStepDone(s, org)).length / steps.length) * 100) : 0;
}

/** First name for the greeting, only when it plainly is one. */
export function firstName(fullName: string | null | undefined): string | null {
  const first = (fullName ?? "").trim().split(/\s+/)[0] ?? "";
  if (!/^[\p{L}][\p{L}'-]{0,29}$/u.test(first)) return null;
  return first === first.toLowerCase() ? first.charAt(0).toUpperCase() + first.slice(1) : first;
}

export interface Task {
  key: TaskKey;
  /** Path on pmrfp.com the button opens (through the tracked link). */
  path: string;
}

export interface Plan {
  variant: Variant;
  greetingName: string | null;
  /** Shown as "You're X% ready for 2027." for businesses with an unfinished listing. */
  percent: number | null;
  tasks: Task[];
}

/** What this person's email shows: tasks they have already done are left out. */
export function planFor(c: Candidate): Plan {
  const variant = variantFor(c);
  const tasks: Task[] = [];
  let percent: number | null = null;
  if (variant === "business") {
    percent = listingPercent(c);
    if (percent < 100) tasks.push({ key: "profile", path: FINISH_PATH });
    if (c.photoProjects === 0) tasks.push({ key: "photos", path: "/dashboard/projects/new" });
    if (c.profileStatus === "approved" && c.orgSlug && !c.badgeSeen) tasks.push({ key: "badge", path: "/dashboard/badge" });
    tasks.push({ key: "refer", path: "/dashboard/refer" });
    tasks.push({ key: "collaborators", path: "/dashboard/collaborators" });
    if (percent >= 100) percent = null;
  } else if (variant === "pm") {
    if (!c.onboardingCompleted || !c.orgId) tasks.push({ key: "profile", path: "/onboarding" });
    tasks.push({ key: "post", path: "/pm-dashboard/rfps/new" });
    tasks.push({ key: "refer", path: "/pm-dashboard/refer" });
  } else {
    if (!c.onboardingCompleted) tasks.push({ key: "profile", path: "/onboarding" });
    tasks.push({ key: "refer", path: "/dashboard/refer" });
  }
  return { variant, greetingName: firstName(c.fullName), percent, tasks };
}

/** Small JSON kept with each send, so results can count what changed after the email. */
export function snapshotFor(c: Candidate, plan: Plan): string {
  return JSON.stringify({
    v: plan.variant,
    pct: plan.variant === "business" ? listingPercent(c) : null,
    photos: c.photoProjects,
    badge: c.badgeSeen,
    tasks: plan.tasks.map((t) => t.key),
  });
}

export interface AudienceSummary {
  total: number;
  eligible: number;
  eligibleOptedIn: number;
  byExclusion: Record<Exclusion, number>;
  byVariant: Record<Variant, number>;
  byCountry: { CA: number; US: number; unknown: number };
}

const US_RE = /^(US|USA|United States)$/i;

/** Counts for the admin page: everyone, who is left out and why, and how the eligible split. */
export function summarize(candidates: Candidate[], mode: ConsentMode = "notice"): AudienceSummary {
  const byExclusion = Object.fromEntries(EXCLUSIONS.map((e) => [e, 0])) as Record<Exclusion, number>;
  const byVariant: Record<Variant, number> = { business: 0, pm: 0, other: 0 };
  const byCountry = { CA: 0, US: 0, unknown: 0 };
  let eligible = 0;
  let eligibleOptedIn = 0;
  for (const c of candidates) {
    const why = exclusionFor(c, mode);
    if (why) {
      byExclusion[why]++;
      continue;
    }
    eligible++;
    if (c.marketingConsent) eligibleOptedIn++;
    byVariant[variantFor(c)]++;
    if (!c.country && !c.orgId) byCountry.unknown++;
    else if (US_RE.test(c.country ?? "")) byCountry.US++;
    else if (c.country) byCountry.CA++;
    else byCountry.unknown++;
  }
  return { total: candidates.length, eligible, eligibleOptedIn, byExclusion, byVariant, byCountry };
}
