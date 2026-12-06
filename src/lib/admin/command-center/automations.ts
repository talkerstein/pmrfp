/**
 * Automations: every scheduled job (vercel.json "crons", which
 * deploy/vps/render-cron-units.mjs turns into the server's timers), in plain
 * words, with the app-side email switches. Pure.
 *
 * What this cannot know: whether a timer is switched on. The timers live on
 * the server, outside the app; only a job's own records (feed health, email
 * send logs) show that it really ran.
 */
import vercel from "../../../../vercel.json";
import { TORONTO, zonedParts } from "./weeks";

export interface CronJob {
  path: string;
  /** Five-field cron schedule, in UTC. */
  schedule: string;
}

export const CRON_JOBS: readonly CronJob[] = (vercel as { crons?: CronJob[] }).crons ?? [];

export type JobGroup = "imports" | "emails" | "upkeep";

/** Plain-English names, by route under /api/cron/. */
export const JOB_NAMES: Record<string, { name: string; group: JobGroup }> = {
  "public-tenders": { name: "Canadian public tenders", group: "imports" },
  "canada-local-tenders": { name: "Canadian city and buyer websites", group: "imports" },
  "closed-tenders": { name: "Closed Canadian tenders (archive)", group: "imports" },
  "us-tenders": { name: "U.S. public tenders", group: "imports" },
  "sc-tenders": { name: "South Carolina tenders", group: "imports" },
  "us-state-tenders": { name: "U.S. state and local tenders", group: "imports" },
  "us-local-tenders": { name: "U.S. local tenders", group: "imports" },
  "unc-system-tenders": { name: "UNC System bids", group: "imports" },
  "periscope-tenders": { name: "Periscope and BuySpeed tenders", group: "imports" },
  "award-history/weekly": { name: "Contract awards (weekly)", group: "imports" },
  "award-history/monthly": { name: "Contract awards (monthly)", group: "imports" },
  "award-history/federal": { name: "Federal contract awards", group: "imports" },
  "open-data/weekly": { name: "Open data: permits and more (weekly)", group: "imports" },
  "open-data/monthly": { name: "Open data (monthly)", group: "imports" },
  "major-projects": { name: "Major projects", group: "imports" },
  "major-projects/funding": { name: "Major projects: funding", group: "imports" },
  "major-projects/local": { name: "Major projects: local permits", group: "imports" },
  "major-projects/corridor": { name: "Major projects: corridor", group: "imports" },
  "project-intel": { name: "Toronto project intelligence", group: "imports" },
  "rfp-alerts": { name: "Daily tender matches for paying members", group: "emails" },
  "saved-rfp-alerts": { name: "Saved-tender reminders", group: "emails" },
  "lead-alerts": { name: "Lead alerts", group: "emails" },
  "weekly-digest": { name: "Free weekly email", group: "emails" },
  "tender-digest": { name: "Monday tender roundup for free trades", group: "emails" },
  "lifecycle": { name: "New-member email series", group: "emails" },
  "insights-brief": { name: "Weekly insights brief", group: "emails" },
  "pm-job-alerts": { name: "Same-day property manager job alerts", group: "emails" },
  "buyer-follow-alerts": { name: "Same-day emails from followed buyers", group: "emails" },
  "admin-weekly": { name: "Monday numbers email to you", group: "emails" },
  "vendor-cert-reminders": { name: "Vendor insurance reminders (property managers)", group: "emails" },
  "contract-renewals": { name: "Contract renewal reminders (property managers)", group: "emails" },
  "indexnow": { name: "Tell search engines about new tenders", group: "upkeep" },
  "rfp-expiry": { name: "Close expired RFPs", group: "upkeep" },
  "bid-checks": { name: "\"Can my company bid?\" checklists", group: "upkeep" },
  "karma": { name: "Reputation scores", group: "upkeep" },
  "link-signals": { name: "Directory link pass", group: "upkeep" },
  "forum-recurring": { name: "Recurring forum threads", group: "upkeep" },
  "site-tracking-purge": { name: "Delete old tracking data", group: "upkeep" },
};

/** App-side on/off switches (environment variables) for the jobs that have one. */
export const JOB_SWITCHES: Record<string, string> = {
  "lifecycle": "LIFECYCLE_EMAILS_ENABLED",
  "weekly-digest": "WEEKLY_DIGEST_ENABLED",
  "insights-brief": "INSIGHTS_EMAIL_ENABLED",
  "lead-alerts": "LEAD_ALERTS_ENABLED",
  "pm-job-alerts": "PM_JOB_ALERTS_ENABLED",
  "buyer-follow-alerts": "BUYER_FOLLOW_ALERTS_ENABLED",
};

/** "public-tenders" from "/api/cron/public-tenders". */
export const jobKey = (path: string) => path.replace(/^\/api\/cron\//, "");

function humanize(key: string): string {
  const text = key.replace(/[/-]+/g, " ").trim();
  return text ? text[0].toUpperCase() + text.slice(1) : key;
}

export function jobName(path: string): { name: string; group: JobGroup } {
  const key = jobKey(path);
  return JOB_NAMES[key] ?? { name: humanize(key), group: "upkeep" };
}

function numbers(field: string, min: number, max: number): number[] | null {
  if (!/^\d{1,2}(,\d{1,2})*$/.test(field)) return null;
  const list = field.split(",").map(Number);
  return list.every((n) => n >= min && n <= max) ? list : null;
}

const clock = (at: Date) => new Intl.DateTimeFormat("en-US", { timeZone: TORONTO, hour: "numeric", minute: "2-digit" }).format(at);
const weekdayName = (at: Date) => new Intl.DateTimeFormat("en-US", { timeZone: TORONTO, weekday: "long" }).format(at);

function joinWords(items: readonly string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

function ordinal(n: number): string {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  return `${n}${({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th"}`;
}

/**
 * A cron schedule (UTC) in plain words, with times in Toronto as of `now`
 * ("Every day at 7:00 AM"). Anything unusual falls back to the raw schedule.
 */
export function describeSchedule(schedule: string, now: Date = new Date()): string {
  const fields = schedule.trim().split(/\s+/);
  const raw = `${schedule.trim()} (UTC)`;
  if (fields.length !== 5) return raw;
  const [minute, hour, dayOfMonth, month, weekday] = fields;
  const minutes = numbers(minute, 0, 59);
  if (!minutes || month !== "*" || (dayOfMonth !== "*" && weekday !== "*")) return raw;

  if (hour === "*") {
    if (dayOfMonth !== "*" || weekday !== "*") return raw;
    if (minutes.length === 1) return `Every hour, at ${String(minutes[0]).padStart(2, "0")} past`;
    const sorted = [...minutes].sort((a, b) => a - b);
    const step = 60 / sorted.length;
    const even = Number.isInteger(step) && sorted.every((m, i) => i === 0 || m - sorted[i - 1] === step);
    return even ? `Every ${step} minutes` : `${sorted.length} times an hour`;
  }

  const hours = numbers(hour, 0, 23);
  if (!hours) return raw;
  // The UTC date the times are read on: today, the next matching weekday, or this month's day.
  let day = now.getUTCDate();
  if (weekday !== "*") {
    const days = numbers(weekday, 0, 6);
    if (!days || days.length !== 1) return raw;
    day += (days[0] - now.getUTCDay() + 7) % 7;
  } else if (dayOfMonth !== "*") {
    const days = numbers(dayOfMonth, 1, 28);
    if (!days || days.length !== 1) return raw;
    day = days[0];
  }
  const instants = hours.flatMap((h) => minutes.map((mm) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), day, h, mm))))
    .sort((a, b) => a.getTime() - b.getTime());
  // Name the day as Toronto sees it (an early-morning UTC run is the evening before there).
  const prefix = weekday !== "*" ? `${weekdayName(instants[0])}s`
    : dayOfMonth !== "*" ? `Monthly on the ${ordinal(zonedParts(instants[0]).day)}`
    : "Every day";
  return `${prefix} at ${joinWords(instants.map(clock))}`;
}
