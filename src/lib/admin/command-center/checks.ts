/**
 * "What's broken": each check is green, amber or red with one line on why and
 * one line on what to do. Pure; every threshold comes from ./thresholds.
 * "unknown" means the data could not be read, which is not the same as fine.
 */
import type { FeedHealthRow } from "@/lib/feeds/health";
import { IMPORT_JOBS } from "@/lib/feeds/schedule";
import { THRESHOLDS } from "./thresholds";
import { ago } from "./weeks";

export type CheckStatus = "green" | "amber" | "red" | "unknown";

export interface Check {
  key: string;
  title: string;
  status: CheckStatus;
  why: string;
  todo: string;
  href?: string;
}

const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;
const NOTHING = "Nothing to do.";

/** "a, b and c", at most `max` names then "and N more". */
export function nameList(names: readonly string[], max = 4): string {
  const shown = names.slice(0, max);
  const rest = names.length - shown.length;
  if (rest > 0) return `${shown.join(", ")} and ${rest} more`;
  if (shown.length <= 1) return shown.join("");
  return `${shown.slice(0, -1).join(", ")} and ${shown[shown.length - 1]}`;
}

const daysSince = (iso: string, now: Date) => Math.floor((now.getTime() - Date.parse(iso)) / DAY_MS);

/** Late = no good run within the feed's window. A switched-off ("skipped") feed is never late. */
export function feedLate(row: Pick<FeedHealthRow, "job" | "last_status" | "last_success_at">, now: Date): boolean {
  if (row.last_status === "skipped") return false;
  if (!row.last_success_at) return true;
  const hours = THRESHOLDS.feedStaleHours[IMPORT_JOBS[row.job] ?? "daily"];
  return now.getTime() - Date.parse(row.last_success_at) > hours * HOUR_MS;
}

const FEED_GROUP = { CA: "Canadian", US: "U.S." } as const;

/** One check per country; `country` null = feeds that report no country. Null rows = feed health unreadable. */
export function feedsCheck(rows: readonly FeedHealthRow[] | null, country: "CA" | "US" | null, now: Date): Check {
  const group = country ? FEED_GROUP[country] : "Other";
  const base = { key: `feeds-${country ?? "other"}`, title: `${group} data feeds`, href: "/admin/feed-health" };
  if (rows === null) {
    return { ...base, status: "unknown", why: "Feed health could not be read. The feed_health table may not exist yet.", todo: "Ask Dev to apply deploy/vps/feed-health.sql." };
  }
  const mine = rows.filter((r) => (r.country ?? null) === country);
  if (!mine.length) {
    return { ...base, status: "amber", why: `No ${group === "Other" ? "other" : group} feed has reported a run yet.`, todo: "Ask Dev whether the import timers are on." };
  }
  const late = mine.filter((r) => feedLate(r, now));
  if (late.length) {
    const names = late.map((r) => `${r.feed} (last good run ${ago(r.last_success_at, now)})`);
    return {
      ...base, status: "red",
      why: `${late.length} of ${mine.length} feeds have had no good run in time: ${nameList(names)}.`,
      todo: "Open Feed health and send Dev the names of the late feeds.",
    };
  }
  const failing = mine.filter((r) => r.last_status === "error");
  if (failing.length) {
    return {
      ...base, status: "amber",
      why: `${failing.length} of ${mine.length} feeds failed on their last run but are still inside their window: ${nameList(failing.map((r) => r.feed))}.`,
      todo: "Look again after the next run. If one fails again, tell Dev.",
    };
  }
  return { ...base, status: "green", why: `All ${mine.length} feeds had a good run in time.`, todo: NOTHING };
}

export function openTendersCheck(openCanada: number | null): Check {
  const base = { key: "open-tenders", title: "Open Canadian tenders", href: "/admin/feed-health" };
  if (openCanada === null) return { ...base, status: "unknown", why: "The board could not be read.", todo: "Refresh the page. If it stays blank, tell Dev." };
  if (openCanada < THRESHOLDS.openCanadianRed) {
    return {
      ...base, status: "red",
      why: `Only ${openCanada} Canadian tenders and RFPs are open right now (red below ${THRESHOLDS.openCanadianRed}).`,
      todo: "A thin board is hard to sell. Check the Canadian data feeds and ask Dev about the import timers.",
    };
  }
  if (openCanada < THRESHOLDS.openCanadianAmber) {
    return {
      ...base, status: "amber",
      why: `${openCanada} Canadian tenders and RFPs are open right now, under the ${THRESHOLDS.openCanadianAmber}-listing goal in GROWTH.md.`,
      todo: "Check the Canadian data feeds and add sources where the board is thin.",
    };
  }
  return { ...base, status: "green", why: `${openCanada} Canadian tenders and RFPs are open right now.`, todo: NOTHING };
}

/** `lastAt` undefined = could not be read; null = no account ever. */
export function signupsCheck(lastAt: string | null | undefined, now: Date): Check {
  const base = { key: "signups", title: "New sign-ups", href: "/admin/signups" };
  if (lastAt === undefined) return { ...base, status: "unknown", why: "Accounts could not be read.", todo: "Refresh the page. If it stays blank, tell Dev." };
  const days = lastAt ? daysSince(lastAt, now) : Infinity;
  if (days >= THRESHOLDS.noSignupsDays) {
    return {
      ...base, status: "amber",
      why: lastAt ? `No new account in ${days} days (the last one ${ago(lastAt, now)}).` : "No account has signed up yet.",
      todo: "Sign up yourself in Chrome to make sure it works, then check that posts and ads are still running.",
    };
  }
  return { ...base, status: "green", why: `The last new account arrived ${ago(lastAt, now)}.`, todo: NOTHING };
}

/**
 * Checkouts started vs new paying customers over the same days. Returns null
 * (no check) while checkout starts are not recorded.
 */
export function checkoutCheck(input: { started: number | null; paid: number } | undefined): Check | null {
  const days = THRESHOLDS.checkoutWithoutPaymentDays;
  const base = { key: "checkout", title: "Checkout", href: "/admin/subscriptions" };
  if (input === undefined) return { ...base, status: "unknown", why: "Checkouts and payments could not be read.", todo: "Refresh the page. If it stays blank, tell Dev." };
  if (input.started === null) return null;
  if (input.started > 0 && input.paid === 0) {
    return {
      ...base, status: "amber",
      why: `${input.started} ${input.started === 1 ? "person" : "people"} started a checkout in the last ${days} days and nobody paid.`,
      todo: "Try the checkout yourself in Chrome (a 99%-off code works) and look for failed payments in Stripe.",
    };
  }
  return {
    ...base, status: "green",
    why: input.started === 0
      ? `No checkout was started in the last ${days} days, so there is nothing to compare.`
      : `${input.started} started a checkout and ${input.paid} paid in the last ${days} days.`,
    todo: NOTHING,
  };
}

/** `lastSentAt` undefined = no send log could be read; null = nothing ever sent. */
export function emailsCheck(lastSentAt: string | null | undefined, now: Date): Check {
  const base = { key: "emails", title: "Member emails", href: "/admin/lifecycle" };
  if (lastSentAt === undefined) return { ...base, status: "unknown", why: "The email send logs could not be read.", todo: "Refresh the page. If it stays blank, tell Dev." };
  const days = lastSentAt ? daysSince(lastSentAt, now) : Infinity;
  if (days >= THRESHOLDS.emailsQuietDays) {
    return {
      ...base, status: "amber",
      why: lastSentAt
        ? `No member email (welcome series, alerts or the weekly email) sent in ${days} days. The last one went ${ago(lastSentAt, now)}.`
        : "No member email has been recorded as sent.",
      todo: "If emails should be going out, ask Dev to turn the email timers on. The app switches are listed under Automations.",
    };
  }
  return { ...base, status: "green", why: `Member emails are going out. The last one went ${ago(lastSentAt, now)}.`, todo: NOTHING };
}

export interface QueueItem {
  key: string;
  label: string;
  href: string;
  count: number;
  /** The oldest waiting item, when the table records when it arrived. */
  oldestAt: string | null;
  /** Counts toward the "waiting too long" check (sign-up recovery does not: it is information, not a review). */
  judged: boolean;
}

export function queuesCheck(queues: readonly QueueItem[] | undefined, now: Date): Check {
  const limit = THRESHOLDS.queueOldestDays;
  const base = { key: "queues", title: "Review queues" };
  if (queues === undefined) return { ...base, status: "unknown", why: "The review queues could not be read.", todo: "Refresh the page. If it stays blank, tell Dev." };
  const overdue = queues.filter((q) => q.judged && q.count > 0 && q.oldestAt && daysSince(q.oldestAt, now) > limit);
  if (overdue.length) {
    const names = overdue.map((q) => `${q.label.toLowerCase()} (oldest ${daysSince(q.oldestAt as string, now)} days)`);
    return {
      ...base, status: "amber",
      why: `Waiting more than ${limit} days: ${nameList(names, 6)}.`,
      todo: "Clear them from the links under Needs your attention.",
    };
  }
  return { ...base, status: "green", why: `Nothing in the review queues has waited more than ${limit} days.`, todo: NOTHING };
}
