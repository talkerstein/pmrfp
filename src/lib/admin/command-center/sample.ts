/**
 * Made-up numbers for demo mode (no database), so the page can be previewed.
 * The page labels every one of them as a sample. Built with the same
 * functions as the live page, so the demo also exercises the real rules.
 * Pure.
 */
import type { FeedHealthRow } from "@/lib/feeds/health";
import { CRON_JOBS, JOB_SWITCHES, describeSchedule, jobKey, jobName } from "./automations";
import { emailsCheck, feedsCheck, openTendersCheck, queuesCheck, signupsCheck, type QueueItem } from "./checks";
import { biggestConstraint } from "./constraint";
import { FUNNEL_STEPS, buildFunnel, type FunnelKey } from "./funnel";
import { MRR_GOAL, goalProgress, mrrCad, summarizeSubscriptions, type SubscriptionRow } from "./money";
import { loaded, type AutomationRow, type CommandCenterData, type WeekRow } from "./model";
import { daysLeftUntil, lastTorontoDays } from "./weeks";

const pro = (amount: number, n: number, extra: Partial<SubscriptionRow> = {}): SubscriptionRow[] =>
  Array.from({ length: n }, () => ({ status: "active", amount, stripe_price_id: null, tier: "pro", currency: "CAD", ...extra }));

const SAMPLE_SUBSCRIPTIONS: SubscriptionRow[] = [
  ...pro(29, 3),
  ...pro(249, 2),
  { status: "comped", amount: 0, stripe_price_id: null, tier: "pro", currency: "CAD" },
  { status: "active", amount: 250, stripe_price_id: null, stripe_subscription_id: "lifetime_sample", tier: "pro", currency: "CAD" },
  { status: "past_due", amount: 29, stripe_price_id: null, tier: "pro", currency: "CAD" },
];

const counts = (thisWeek: number, lastWeekSoFar: number, lastWeek: number) => loaded({ thisWeek, lastWeekSoFar, lastWeek });

export function sampleCommandCenter(now: Date): CommandCenterData {
  const hoursAgo = (h: number) => new Date(now.getTime() - h * 3_600_000).toISOString();
  const summary = summarizeSubscriptions(SAMPLE_SUBSCRIPTIONS);

  const feed = (name: string, job: string, country: "CA" | "US", lastGood: number, status: FeedHealthRow["last_status"] = "ok"): FeedHealthRow => ({
    feed: name, job, country, last_run_at: hoursAgo(Math.min(lastGood, 6)), last_status: status, last_success_at: hoursAgo(lastGood),
    rows_seen: 0, rows_added: 0, rows_updated: 0, rows_removed: 0, last_note: null, last_error: null, last_error_at: null,
    consecutive_failures: status === "error" ? 1 : 0, duration_ms: 0,
  });
  const feeds: FeedHealthRow[] = [
    feed("canadabuys", "public-tenders", "CA", 7),
    feed("seao", "public-tenders", "CA", 7),
    feed("toronto-bids", "canada-local-tenders", "CA", 6),
    feed("sam", "us-tenders", "US", 7),
    feed("sc-bids", "sc-tenders", "US", 30, "error"),
  ];

  const label = (key: FunnelKey) => FUNNEL_STEPS.find((s) => s.key === key)?.label ?? key;
  const funnel = (market: "CA" | "US", n: Record<FunnelKey, number | null>) => ({
    market,
    rows: buildFunnel(FUNNEL_STEPS.map((s) => ({ key: s.key, label: label(s.key), n: n[s.key] }))),
  });
  const markets = [
    funnel("CA", { visits: 1840, signups: 46, setup: 29, saved: 17, pricing: 11, checkout: null, paid: 2 }),
    funnel("US", { visits: 610, signups: 9, setup: 5, saved: 2, pricing: 1, checkout: null, paid: 0 }),
  ];

  const queues: QueueItem[] = [
    { key: "profiles", label: "New company profiles to approve", href: "/admin/organizations", count: 3, oldestAt: hoursAgo(5 * 24), judged: true },
    { key: "profile-edits", label: "Approved profiles with edits to check", href: "/admin/organizations", count: 1, oldestAt: hoursAgo(20), judged: true },
    { key: "profiles-held", label: "Profiles held by the risk check", href: "/admin/organizations", count: 0, oldestAt: null, judged: true },
    { key: "rfps", label: "Posted RFPs to approve", href: "/admin/rfps", count: 1, oldestAt: hoursAgo(26), judged: true },
    { key: "winner-claims", label: "Contract winner claims", href: "/admin/winner-claims", count: 0, oldestAt: null, judged: true },
    { key: "buyer-claims", label: "Buyer page claims", href: "/admin/buyer-sources", count: 0, oldestAt: null, judged: true },
    { key: "buyer-sources", label: "Requests to list a buyer's tenders", href: "/admin/buyer-sources", count: 1, oldestAt: hoursAgo(40), judged: true },
    { key: "corrections", label: "Correction requests", href: "/admin/corrections", count: 0, oldestAt: null, judged: true },
    { key: "contacts", label: "Contact requests", href: "/admin/contact-requests", count: 2, oldestAt: hoursAgo(30), judged: true },
    { key: "reviews", label: "Reviews to moderate", href: "/admin/reviews", count: 0, oldestAt: null, judged: true },
  ];

  // Checkout starts are "not recorded yet" in the sample, so that check is skipped (as on the live page).
  const checks = [
    feedsCheck(feeds, "CA", now),
    feedsCheck(feeds, "US", now),
    openTendersCheck(512),
    signupsCheck(hoursAgo(9), now),
    emailsCheck(hoursAgo(3), now),
    queuesCheck(queues, now),
  ];

  const week: WeekRow[][] = [
    [
      { key: "accounts", label: "New accounts", counts: counts(12, 9, 14) },
      { key: "setup", label: "Finished company set-up", counts: counts(7, 6, 9), hint: "Dated by when they joined their company." },
      { key: "saved", label: "Saved their first tender", counts: counts(4, 4, 6) },
    ],
    [
      { key: "alert-supplier", label: "Toronto supplier pages box", counts: counts(3, 0, 1), hint: "Source tag bid-alert-supplier." },
      { key: "alert-trade", label: "Toronto trade and city pages box", counts: counts(2, 0, 0), hint: "Source tag bid-alert-trade." },
      { key: "alert-other-ca", label: "Every other sign-up form, Canada", counts: counts(5, 7, 8) },
      { key: "alert-us", label: "Every sign-up form, U.S.", counts: counts(1, 2, 2) },
    ],
    [
      { key: "checkouts", label: "Started a checkout", counts: loaded(null), hint: "Distinct people." },
      { key: "paying", label: "New paying customers", counts: counts(1, 0, 1) },
    ],
    [
      { key: "tenders-ca", label: "New tenders and RFPs, Canada", counts: counts(131, 118, 164), hint: "By the date they were published." },
      { key: "tenders-us", label: "New tenders and RFPs, U.S.", counts: counts(402, 377, 455) },
    ],
  ];
  const titles = ["People", "Email alert sign-ups", "Money", "Board"];

  const sampleRuns: Record<string, string | null> = {
    "lifecycle": hoursAgo(3), "weekly-digest": null, "insights-brief": null, "pm-job-alerts": hoursAgo(50),
    "buyer-follow-alerts": hoursAgo(26), "lead-alerts": hoursAgo(20), "rfp-alerts": hoursAgo(21),
    "tender-digest": hoursAgo(5 * 24), "saved-rfp-alerts": hoursAgo(22),
  };
  const switchesOn = new Set(["lifecycle", "lead-alerts", "pm-job-alerts", "buyer-follow-alerts"]);
  const automations: AutomationRow[] = CRON_JOBS.map((job) => {
    const key = jobKey(job.path);
    const { name, group } = jobName(job.path);
    const fed = feeds.filter((f) => f.job === key);
    return {
      key, name, group,
      schedule: describeSchedule(job.schedule, now),
      switch: JOB_SWITCHES[key] ? { name: JOB_SWITCHES[key], on: switchesOn.has(key) } : null,
      lastRun: key in sampleRuns ? loaded(sampleRuns[key]) : fed.length ? loaded(fed[0].last_success_at) : group === "imports" ? loaded(null) : null,
    };
  });

  return {
    mode: "demo",
    now,
    money: loaded({ summary, goal: goalProgress(mrrCad(summary)), daysLeft: daysLeftUntil(MRR_GOAL.by, now) }),
    stripe: { state: "off" },
    week: week.map((rows, i) => ({ title: titles[i], rows })),
    funnel: loaded({ markets, window: lastTorontoDays(now, 28), otherVisits: 212, unknownSignups: 2, testAccounts: 3 }),
    checks,
    skippedChecks: ["Checkout is not checked yet: checkout starts are not recorded."],
    queues: loaded(queues),
    recovery: loaded(7),
    constraint: biggestConstraint({ checks, funnels: markets, visits: { CA: 1840, US: 610 } }),
    automations,
    calculator: { payingNow: summary.paying, mrrNow: mrrCad(summary), signupsPerWeek: 11.5, payRatePct: 4.3 },
  };
}
