import { existsSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/cache", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/cache")>()),
  unstable_cache: <T,>(fn: T) => fn,
}));

import { renderToStaticMarkup } from "react-dom/server";
import { CommandCenter, LiveDatabaseOnly } from "@/components/admin/command-center/command-center";
import { CRON_JOBS, JOB_NAMES, JOB_SWITCHES, describeSchedule, jobKey, jobName } from "@/lib/admin/command-center/automations";
import { countWindows } from "@/lib/admin/command-center/board";
import { customersFor, projectRevenue } from "@/lib/admin/command-center/calculator";
import {
  checkoutCheck, emailsCheck, feedLate, feedsCheck, nameList, openTendersCheck, queuesCheck, signupsCheck,
  type Check, type QueueItem,
} from "@/lib/admin/command-center/checks";
import { biggestConstraint } from "@/lib/admin/command-center/constraint";
import { formatByCurrency, formatMoney } from "@/lib/admin/command-center/format";
import { FUNNEL_STEPS, buildFunnel } from "@/lib/admin/command-center/funnel";
import { QUEUE_DEFS, digestBucket, distinctWindows, funnelCard, personMarket } from "@/lib/admin/command-center/load";
import {
  arrOf, billingInterval, goalProgress, isTestAddress, mrrCad, summarizeSubscriptions, type SubscriptionRow,
} from "@/lib/admin/command-center/money";
import { sampleCommandCenter } from "@/lib/admin/command-center/sample";
import { THRESHOLDS } from "@/lib/admin/command-center/thresholds";
import {
  ago, change, daysLeftUntil, lastTorontoDays, torontoDate, weekWindows, zonedTime,
} from "@/lib/admin/command-center/weeks";
import type { FeedHealthRow } from "@/lib/feeds/health";
import { IMPORT_JOBS, staleAfterMs } from "@/lib/feeds/schedule";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** Wednesday Dec 9, 2026, 10:00 AM in Toronto. */
const NOW = new Date("2026-12-09T15:00:00Z");
const hoursAgo = (h: number, now = NOW) => new Date(now.getTime() - h * HOUR).toISOString();
/** Intl may put a narrow no-break space before AM/PM. */
const plain = (s: string) => s.replace(/\s/g, " ");

/* ------------------------------------------------------------------ money */

const sub = (o: Partial<SubscriptionRow> = {}): SubscriptionRow => ({
  status: "active", amount: 29, stripe_price_id: null, tier: "pro", currency: "CAD", ...o,
});

describe("money", () => {
  it("reads CA$29 as monthly and everything else as yearly, and normalises MRR", () => {
    const s = summarizeSubscriptions([sub(), sub(), sub({ amount: 249 }), sub({ amount: "249" })]);
    expect(s).toMatchObject({ paying: 4, monthly: 2, yearly: 2 });
    expect(mrrCad(s)).toBe(99.5); // 2 x 29 + 2 x 249 / 12
    expect(arrOf(s)).toEqual({ CAD: 1194 });
  });

  it("keeps comped, free, lifetime, failing and trial plans out of revenue", () => {
    const s = summarizeSubscriptions([
      sub(),
      sub({ status: "comped", amount: 0 }),
      sub({ amount: 0 }),
      sub({ stripe_subscription_id: "lifetime_cs_123", amount: 250 }),
      sub({ status: "past_due" }),
      sub({ status: "unpaid" }),
      sub({ status: "trialing" }),
    ]);
    expect(s).toMatchObject({ paying: 1, monthly: 1, yearly: 0, free: 2, paymentFailing: 2, trialing: 1, withAccess: 4 });
    expect(s.lifetime).toEqual({ count: 1, amounts: { CAD: 250 } });
    expect(s.mrr).toEqual({ CAD: 29 });
  });

  it("trusts a known monthly price id over the amount and never adds currencies together", () => {
    const s = summarizeSubscriptions([
      sub({ stripe_price_id: "price_month", amount: 31 }),
      sub({ amount: 249, currency: "usd" }),
      sub({ tier: "seo", amount: 12 }),
    ], { proMonthly: "price_month" });
    expect(s.mrr).toEqual({ CAD: 43, USD: 20.75 });
    expect(s).toMatchObject({ monthly: 2, yearly: 1 });
    expect(billingInterval(sub({ amount: 30 }))).toBe("year");
    expect(formatByCurrency(s.mrr)).toBe("CA$43 and US$20.75");
  });

  it("falls back to the yearly list price when a row has no amount", () => {
    expect(summarizeSubscriptions([sub({ amount: null })]).mrr).toEqual({ CAD: 20.75 });
  });

  it("leaves staff and test purchases out, and counts them", () => {
    const s = summarizeSubscriptions([
      sub({ email: "owner@pmrfp.com" }), sub({ email: "jane+test@acme.ca" }), sub({ email: "jane@acme.ca" }), sub({ email: null }),
    ]);
    expect(s).toMatchObject({ paying: 2, testLeftOut: 2 });
    expect(isTestAddress(null)).toBe(false);
    expect(isTestAddress("  ")).toBe(false);
    expect(isTestAddress("qa@example.com")).toBe(true);
    expect(isTestAddress("jane@acme.ca")).toBe(false);
  });

  it("measures the goal gap in CA$29 monthly subscribers", () => {
    expect(goalProgress(0)).toEqual({ share: 0, gapCad: 200, monthlySubscribersNeeded: 7, reached: false });
    expect(goalProgress(145)).toMatchObject({ gapCad: 55, monthlySubscribersNeeded: 2 });
    expect(goalProgress(171)).toMatchObject({ gapCad: 29, monthlySubscribersNeeded: 1 });
    expect(goalProgress(200)).toEqual({ share: 1, gapCad: 0, monthlySubscribersNeeded: 0, reached: true });
    expect(goalProgress(250).share).toBe(1);
    expect(goalProgress(Number.NaN).gapCad).toBe(200);
  });

  it("writes money plainly", () => {
    expect(formatMoney(1234)).toBe("CA$1,234");
    expect(formatMoney(41.5)).toBe("CA$41.50");
    expect(formatMoney(20, "USD")).toBe("US$20");
    expect(formatByCurrency({})).toBe("CA$0");
  });
});

/* ------------------------------------------------------------------ weeks */

describe("Toronto weeks", () => {
  const iso = (d: Date) => d.toISOString();

  it("runs Monday 00:00 to now, against the same point last week", () => {
    const w = weekWindows(NOW);
    expect(iso(w.thisWeek.from)).toBe("2026-12-07T05:00:00.000Z");
    expect(w.thisWeek.to).toBe(NOW);
    expect(iso(w.lastWeek.from)).toBe("2026-11-30T05:00:00.000Z");
    expect(iso(w.lastWeek.to)).toBe("2026-12-07T05:00:00.000Z");
    expect(iso(w.lastWeekSoFar.to)).toBe("2026-12-02T15:00:00.000Z");
  });

  it("uses the Toronto date, not the UTC date", () => {
    // Tuesday 03:00 UTC is still Monday evening in Toronto.
    expect(iso(weekWindows(new Date("2026-12-08T03:00:00Z")).thisWeek.from)).toBe("2026-12-07T05:00:00.000Z");
    // Sunday 11:30 PM in Toronto still belongs to the week that started Monday.
    expect(iso(weekWindows(new Date("2026-12-14T04:30:00Z")).thisWeek.from)).toBe("2026-12-07T05:00:00.000Z");
  });

  it("starts a fresh week at Monday midnight with an empty comparison window", () => {
    const monday = new Date("2026-12-07T05:00:00Z");
    const w = weekWindows(monday);
    expect(w.thisWeek.from.getTime()).toBe(monday.getTime());
    expect(w.lastWeekSoFar.to.getTime()).toBe(w.lastWeekSoFar.from.getTime());
  });

  it("is a 169-hour week when the clocks fall back (Nov 1, 2026)", () => {
    const w = weekWindows(new Date("2026-11-03T15:00:00Z"));
    expect(iso(w.thisWeek.from)).toBe("2026-11-02T05:00:00.000Z");
    expect(iso(w.lastWeek.from)).toBe("2026-10-26T04:00:00.000Z");
    expect(w.lastWeek.to.getTime() - w.lastWeek.from.getTime()).toBe(7 * DAY + HOUR);
    expect(iso(w.lastWeekSoFar.to)).toBe("2026-10-27T14:00:00.000Z"); // 10:00 AM daylight time
  });

  it("is a 167-hour week when the clocks spring forward (Mar 8, 2026)", () => {
    const w = weekWindows(new Date("2026-03-11T14:00:00Z"));
    expect(iso(w.thisWeek.from)).toBe("2026-03-09T04:00:00.000Z");
    expect(iso(w.lastWeek.from)).toBe("2026-03-02T05:00:00.000Z");
    expect(w.lastWeek.to.getTime() - w.lastWeek.from.getTime()).toBe(7 * DAY - HOUR);
    expect(iso(w.lastWeekSoFar.to)).toBe("2026-03-04T15:00:00.000Z"); // 10:00 AM standard time
  });

  it("handles the missing and the repeated hour", () => {
    expect(iso(zonedTime(2026, 3, 8, 2, 30))).toBe("2026-03-08T06:30:00.000Z"); // 1:30 AM standard time
    expect(iso(zonedTime(2026, 11, 1, 1, 30))).toBe("2026-11-01T05:30:00.000Z"); // the first 1:30 AM
  });

  it("names the 28 Toronto days of the funnel", () => {
    expect(lastTorontoDays(NOW, 28)).toEqual({ first: "2026-11-12", last: "2026-12-09" });
    expect(lastTorontoDays(new Date("2026-11-03T15:00:00Z"), 28)).toEqual({ first: "2026-10-07", last: "2026-11-03" });
    expect(torontoDate(new Date("2026-12-07T03:00:00Z"))).toBe("2026-12-06");
  });

  it("counts days left to the goal date in Toronto", () => {
    expect(daysLeftUntil("2026-12-31", new Date("2026-12-06T17:00:00Z"))).toBe(25);
    expect(daysLeftUntil("2026-12-31", new Date("2026-12-07T03:00:00Z"))).toBe(25);
    expect(daysLeftUntil("2026-12-31", new Date("2026-12-31T23:00:00Z"))).toBe(0);
    expect(daysLeftUntil("2026-12-31", new Date("2027-01-01T06:00:00Z"))).toBe(-1);
  });

  it("writes changes and ages plainly", () => {
    expect([change(5, 2), change(2, 5), change(3, 3)]).toEqual(["+3", "-3", "same"]);
    expect(ago(null, NOW)).toBe("never");
    expect(ago("not a date", NOW)).toBe("unknown");
    expect(ago(hoursAgo(0.01), NOW)).toBe("just now");
    expect(ago(hoursAgo(1.5), NOW)).toBe("90 minutes ago");
    expect(ago(hoursAgo(30), NOW)).toBe("30 hours ago");
    expect(ago(hoursAgo(80), NOW)).toBe("3 days ago");
  });

  it("counts rows and distinct people per window", () => {
    const w = weekWindows(NOW);
    const at = ["2026-12-08T10:00:00Z", "2026-12-01T10:00:00Z", "2026-12-03T10:00:00Z", null, "garbage"];
    expect(countWindows(at, w)).toEqual({ thisWeek: 1, lastWeekSoFar: 1, lastWeek: 2 });
    expect(distinctWindows([
      { actor: "a", at: "2026-12-08T10:00:00Z" },
      { actor: "a", at: "2026-12-08T11:00:00Z" },
      { actor: "b", at: "2026-12-08T12:00:00Z" },
      { actor: "a", at: "2026-12-01T10:00:00Z" },
      { actor: "c", at: null },
    ], w)).toEqual({ thisWeek: 2, lastWeekSoFar: 1, lastWeek: 1 });
  });
});

/* ------------------------------------------------------------------ funnel */

const steps = (n: (number | null)[]) => FUNNEL_STEPS.map((s, i) => ({ key: s.key, label: s.label, n: n[i] }));

describe("funnel", () => {
  it("gives each step's share of the step before, skipping steps not recorded", () => {
    const rows = buildFunnel(steps([1000, 50, 30, null, 12, null, 3]));
    expect(rows.map((r) => r.n)).toEqual([1000, 50, 30, null, 12, null, 3]);
    expect(rows.map((r) => r.share)).toEqual([null, 0.05, 0.6, null, 0.4, null, 0.25]);
    expect(rows[4]).toMatchObject({ prevKey: "setup", prevN: 30 });
    expect(rows[6]).toMatchObject({ prevKey: "pricing", prevN: 12 });
    expect(rows.filter((r) => r.biggestDrop).map((r) => r.key)).toEqual(["signups"]);
  });

  it("only judges steps at least 10 people reached", () => {
    const rows = buildFunnel(steps([100, 90, 9, 0, null, null, null]));
    expect(rows.find((r) => r.biggestDrop)?.key).toBe("setup"); // 9 of 90; 0 of 9 is too few to judge
  });

  it("gives a tie to the earlier step", () => {
    const rows = buildFunnel(steps([100, 50, 25, 20, null, null, null]));
    expect(rows.find((r) => r.biggestDrop)?.key).toBe("signups");
  });

  it("marks nothing when no step reached 10 people, and gives no share after a 0", () => {
    const rows = buildFunnel(steps([8, 2, 0, 0, null, null, 0]));
    expect(rows.some((r) => r.biggestDrop)).toBe(false);
    expect(rows[3].share).toBeNull();
  });

  it("rounds counts and never goes below 0", () => {
    expect(buildFunnel(steps([10.4, -3, null, null, null, null, null])).map((r) => r.n).slice(0, 2)).toEqual([10, 0]);
  });
});

/* ------------------------------------------------------------------ checks */

const feed = (o: Partial<FeedHealthRow> = {}): FeedHealthRow => ({
  feed: "canadabuys", job: "public-tenders", country: "CA", last_run_at: hoursAgo(2), last_status: "ok",
  last_success_at: hoursAgo(2), rows_seen: 0, rows_added: 0, rows_updated: 0, rows_removed: 0,
  last_note: null, last_error: null, last_error_at: null, consecutive_failures: 0, duration_ms: 0, ...o,
});

const queue = (o: Partial<QueueItem> = {}): QueueItem => ({
  key: "profiles", label: "New company profiles to approve", href: "/admin/organizations", count: 1, oldestAt: hoursAgo(24), judged: true, ...o,
});

describe("what's broken", () => {
  it("judges feeds by the same late windows as Feed health", () => {
    for (const job of [...Object.keys(IMPORT_JOBS), "not-a-known-job"]) {
      expect(THRESHOLDS.feedStaleHours[IMPORT_JOBS[job] ?? "daily"] * HOUR).toBe(staleAfterMs(job));
    }
  });

  it("calls a feed late after its window, never when it is switched off", () => {
    expect(feedLate(feed({ last_success_at: hoursAgo(35) }), NOW)).toBe(false);
    expect(feedLate(feed({ last_success_at: hoursAgo(37) }), NOW)).toBe(true);
    expect(feedLate(feed({ last_success_at: null }), NOW)).toBe(true);
    expect(feedLate(feed({ last_success_at: null, last_status: "skipped" }), NOW)).toBe(false);
    expect(feedLate(feed({ job: "closed-tenders", last_success_at: hoursAgo(5 * 24) }), NOW)).toBe(false);
  });

  it("checks Canadian and U.S. feeds apart", () => {
    const rows = [feed(), feed({ feed: "sam", job: "us-tenders", country: "US", last_success_at: hoursAgo(40) })];
    expect(feedsCheck(rows, "CA", NOW).status).toBe("green");
    const us = feedsCheck(rows, "US", NOW);
    expect(us.status).toBe("red");
    expect(us.why).toContain("sam (last good run 40 hours ago)");
    expect(feedsCheck([feed({ last_status: "error" })], "CA", NOW).status).toBe("amber");
    expect(feedsCheck([], "US", NOW).status).toBe("amber");
    expect(feedsCheck(null, "CA", NOW).status).toBe("unknown");
  });

  it("grades open Canadian tenders at 100 and 200", () => {
    expect([99, 100, 199, 200].map((n) => openTendersCheck(n).status)).toEqual(["red", "amber", "amber", "green"]);
    expect(openTendersCheck(null).status).toBe("unknown");
  });

  it("goes amber after 7 days without a sign-up", () => {
    expect(signupsCheck(hoursAgo(6.9 * 24), NOW).status).toBe("green");
    expect(signupsCheck(hoursAgo(7 * 24), NOW).status).toBe("amber");
    expect(signupsCheck(null, NOW).status).toBe("amber");
    expect(signupsCheck(undefined, NOW).status).toBe("unknown");
  });

  it("skips the checkout check while checkout starts are not recorded", () => {
    expect(checkoutCheck({ started: null, paid: 0 })).toBeNull();
    expect(checkoutCheck({ started: 3, paid: 0 })?.status).toBe("amber");
    expect(checkoutCheck({ started: 3, paid: 1 })?.status).toBe("green");
    expect(checkoutCheck({ started: 0, paid: 0 })?.status).toBe("green");
    expect(checkoutCheck(undefined)?.status).toBe("unknown");
  });

  it("goes amber after 7 quiet days of member email", () => {
    expect(emailsCheck(hoursAgo(20), NOW).status).toBe("green");
    expect(emailsCheck(hoursAgo(8 * 24), NOW).status).toBe("amber");
    expect(emailsCheck(null, NOW).status).toBe("amber");
    expect(emailsCheck(undefined, NOW).status).toBe("unknown");
  });

  it("flags review queues waiting more than 3 whole days", () => {
    expect(queuesCheck([queue({ oldestAt: hoursAgo(3.9 * 24) })], NOW).status).toBe("green");
    const late = queuesCheck([queue({ oldestAt: hoursAgo(4 * 24) }), queue({ key: "x", count: 0, oldestAt: hoursAgo(30 * 24) })], NOW);
    expect(late.status).toBe("amber");
    expect(late.why).toBe("Waiting more than 3 days: new company profiles to approve (oldest 4 days).");
    expect(queuesCheck([queue({ oldestAt: hoursAgo(30 * 24), judged: false })], NOW).status).toBe("green");
    expect(queuesCheck(undefined, NOW).status).toBe("unknown");
  });

  it("lists names in plain English", () => {
    expect(nameList(["a"])).toBe("a");
    expect(nameList(["a", "b", "c"])).toBe("a, b and c");
    expect(nameList(["a", "b", "c", "d", "e", "f"])).toBe("a, b, c, d and 2 more");
  });
});

/* ------------------------------------------------------------------ biggest constraint */

const check = (o: Partial<Check> = {}): Check => ({ key: "k", title: "Thing", status: "green", why: "Fine.", todo: "Nothing to do.", ...o });

describe("biggest constraint", () => {
  const ca = { market: "CA" as const, rows: buildFunnel(steps([1000, 50, 30, 20, null, null, 2])) };
  const us = { market: "US" as const, rows: buildFunnel(steps([400, 4, 2, 1, null, null, 0])) };

  it("names the first red check before anything else", () => {
    const c = biggestConstraint({
      checks: [check({ status: "amber" }), check({ status: "red", title: "U.S. data feeds", why: "Two feeds are late.", href: "/admin/feed-health" }), check({ status: "red", title: "Later" })],
      funnels: [ca, us],
      visits: { CA: 1000, US: 400 },
    });
    expect(c).toEqual({ kind: "check", sentence: "U.S. data feeds: two feeds are late.", href: "/admin/feed-health" });
  });

  it("otherwise names the weakest funnel step in either market", () => {
    const c = biggestConstraint({ checks: [check({ status: "amber" })], funnels: [ca, us], visits: { CA: 1000, US: 400 } });
    expect(c.kind).toBe("funnel");
    expect(c.sentence).toBe("The weakest step in the U.S. is \"Visits\" to \"Signed up\": 4 of 400 (1%) in the last 28 days.");
    expect(c.href).toBe("/admin/analytics");
  });

  it("gives a tie to Canada", () => {
    const tie = { market: "US" as const, rows: buildFunnel(steps([200, 10, 8, 8, null, null, 8])) };
    expect(biggestConstraint({ checks: [], funnels: [ca, tie], visits: { CA: 1000, US: 200 } }).sentence).toContain("in Canada");
  });

  it("says when there is not enough traffic to tell", () => {
    const small = { market: "CA" as const, rows: buildFunnel(steps([1, 1, 0, 0, null, null, 0])) };
    expect(biggestConstraint({ checks: [], funnels: [small], visits: { CA: 1, US: 0 } }).sentence)
      .toBe("Not enough traffic to tell yet: 1 visit from Canada and 0 from the U.S. in 28 days.");
    expect(biggestConstraint({ checks: [], funnels: [], visits: null }).sentence).toBe("Not enough data to tell yet: visits could not be read.");
  });
});

/* ------------------------------------------------------------------ calculator */

const flat = { payingNow: 2, mrrNow: 58, signupsPerWeek: 0, payRatePct: 0, churnPct: 0, yearlySharePct: 0, monthlyPrice: 29, yearlyPrice: 249 };

describe("revenue calculator", () => {
  it("stays flat with no new payers and no cancellations", () => {
    const r = projectRevenue(flat);
    expect(r.points).toEqual([1, 3, 6, 12].map((months) => ({ months, mrr: 58, customers: 2 })));
    expect(r.monthsToGoal).toBeNull();
  });

  it("adds new payers each month and takes cancellations off", () => {
    const r = projectRevenue({ ...flat, signupsPerWeek: 12, payRatePct: 25, churnPct: 10 });
    expect(r.newPayersPerMonth).toBe(13); // 12 a week x 52/12 x 25%
    expect(r.points[0].mrr).toBeCloseTo(58 * 0.9 + 13 * 29, 2);
    expect(r.points[0].customers).toBeCloseTo(2 * 0.9 + 13, 2);
    expect(r.monthsToGoal).toBe(1);
  });

  it("blends the yearly price by the share who pick it", () => {
    expect(projectRevenue({ ...flat, yearlySharePct: 50 }).blendedPrice).toBe(24.88); // (29 + 249 / 12) / 2
  });

  it("says 0 months when already at the goal, and null when it is never reached", () => {
    expect(projectRevenue({ ...flat, mrrNow: 250 }).monthsToGoal).toBe(0);
    // Steady state: 0.13 new payers x CA$29 / 10% cancellations = CA$37.70, under CA$200.
    expect(projectRevenue({ ...flat, signupsPerWeek: 1, payRatePct: 3, churnPct: 10 }).monthsToGoal).toBeNull();
  });

  it("clamps nonsense input", () => {
    const r = projectRevenue({ ...flat, signupsPerWeek: Number.NaN, payRatePct: 150, churnPct: -5 });
    expect(r.newPayersPerMonth).toBe(0);
    expect(r.points[3].mrr).toBe(58);
    expect(projectRevenue({ ...flat, signupsPerWeek: 3, payRatePct: 150 }).newPayersPerMonth).toBe(13);
  });

  it("counts customers needed at today's prices", () => {
    expect(customersFor(200, 29)).toBe(7);
    expect(customersFor(290, 29)).toBe(10);
    expect(customersFor(200, 0)).toBe(0);
    expect(projectRevenue(flat).needed).toEqual([
      { target: 200, allMonthly: 7, allYearly: 10 },
      { target: 1000, allMonthly: 35, allYearly: 49 },
      { target: 10000, allMonthly: 345, allYearly: 482 },
    ]);
  });
});

/* ------------------------------------------------------------------ automations */

describe("automations", () => {
  const winter = new Date("2026-12-09T15:00:00Z");
  const summer = new Date("2026-07-08T15:00:00Z");

  it("has a plain name for every scheduled job and a job for every switch", () => {
    expect(CRON_JOBS.length).toBeGreaterThan(20);
    for (const job of CRON_JOBS) expect(JOB_NAMES[jobKey(job.path)], job.path).toBeDefined();
    const keys = new Set(CRON_JOBS.map((j) => jobKey(j.path)));
    for (const key of Object.keys(JOB_SWITCHES)) expect(keys.has(key), key).toBe(true);
    for (const key of Object.keys(IMPORT_JOBS)) expect(JOB_NAMES[key]?.group, key).toBe("imports");
  });

  it("describes every schedule in plain words, winter and summer", () => {
    for (const job of CRON_JOBS) {
      for (const at of [winter, summer]) expect(describeSchedule(job.schedule, at), job.schedule).not.toContain("(UTC)");
    }
  });

  it("gives times in Toronto, daylight time included", () => {
    expect(plain(describeSchedule("0 12 * * *", winter))).toBe("Every day at 7:00 AM");
    expect(plain(describeSchedule("0 12 * * *", summer))).toBe("Every day at 8:00 AM");
    expect(plain(describeSchedule("30 13 * * 1", winter))).toBe("Mondays at 8:30 AM");
    expect(plain(describeSchedule("0 3 * * 1", winter))).toBe("Sundays at 10:00 PM");
    expect(plain(describeSchedule("25 11,23 * * *", winter))).toBe("Every day at 6:25 AM and 6:25 PM");
    expect(plain(describeSchedule("20 10 3 * *", winter))).toBe("Monthly on the 3rd at 5:20 AM");
    expect(describeSchedule("7,22,37,52 * * * *", winter)).toBe("Every 15 minutes");
    expect(describeSchedule("33 * * * *", winter)).toBe("Every hour, at 33 past");
  });

  it("falls back to the raw schedule when it is unusual", () => {
    expect(describeSchedule("*/15 * * * *", winter)).toBe("*/15 * * * * (UTC)");
    expect(describeSchedule("0 12 1 * 1", winter)).toBe("0 12 1 * 1 (UTC)");
    expect(jobName("/api/cron/some-new-job")).toEqual({ name: "Some new job", group: "upkeep" });
  });
});

/* ------------------------------------------------------------------ people and email sign-ups */

type People = Parameters<typeof funnelCard>[0];
type Person = People["recent"][number];
const person = (o: Partial<Person> = {}): Person => ({
  email: "owner@acme.ca", createdAt: "2026-12-08T10:00:00Z", setup: false, saved: false, pricing: false, checkout: false, paid: false, market: "CA", ...o,
});

describe("people", () => {
  it("places an account by its company first, then where it signed up from", () => {
    expect(personMarket({ province: "ON" })).toBe("CA");
    expect(personMarket({ province: "TX" })).toBe("US");
    expect(personMarket({ org_country: "USA" })).toBe("US");
    expect(personMarket({ org_country: "Canada" })).toBe("CA");
    expect(personMarket({ province: "ON", signup_country: "US" })).toBe("CA");
    expect(personMarket({ signup_country: "us" })).toBe("US");
    expect(personMarket({ signup_country: "GB" })).toBe("other");
    expect(personMarket({})).toBe("other");
  });

  it("counts the two Toronto boxes by source tag and the rest by country", () => {
    expect(digestBucket({ country: "CA", source: "bid-alert-supplier" })).toBe("supplier");
    expect(digestBucket({ country: "CA", source: "bid-alert-trade" })).toBe("trade");
    expect(digestBucket({ country: "CA", source: "site" })).toBe("otherCanada");
    expect(digestBucket({ country: "US", source: "bid-alert-supplier" })).toBe("us");
  });

  it("builds each market's funnel from the same 28-day sign-ups, test accounts left out", () => {
    const people: People = {
      recent: [
        person({ setup: true, saved: true, pricing: true, paid: true }),
        person({ email: "b@acme.ca" }),
        person({ email: "c@acme.com", market: "US", setup: true }),
        person({ email: "d@acme.com", market: "other" }),
        person({ email: "qa@pmrfp.com", setup: true }),
      ],
      lastAt: "2026-12-08T10:00:00Z",
    };
    const days = { first: "2026-11-12", last: "2026-12-09" };
    const card = funnelCard(people, { visits: { CA: 100, US: 40, other: 7 }, recorded: { pricing: true, checkout: false } }, new Set(["saved_rfps"]), days);
    const counts = Object.fromEntries(card.markets.map((m) => [m.market, m.rows.map((r) => r.n)]));
    expect(counts).toEqual({ CA: [100, 2, 1, 1, 1, null, 1], US: [40, 1, 1, 0, 0, null, 0] });
    expect(card).toMatchObject({ otherVisits: 7, unknownSignups: 1, testAccounts: 1, window: days });

    const bare = funnelCard(people, { visits: null, recorded: { pricing: false, checkout: false } }, new Set(), days);
    expect(bare.markets[0].rows.map((r) => r.n)).toEqual([null, 2, 1, null, null, null, 1]);
  });
});

/* ------------------------------------------------------------------ links and the page */

describe("the page", () => {
  it("links only to admin pages that exist", () => {
    const hrefs = new Set([
      ...QUEUE_DEFS.map((q) => q.href), ...FUNNEL_STEPS.map((s) => s.href),
      "/admin/feed-health", "/admin/signups", "/admin/subscriptions", "/admin/lifecycle", "/admin/signup-recovery",
    ]);
    for (const href of hrefs) expect(existsSync(`src/app/[lang]${href}/page.tsx`), href).toBe(true);
  });

  it("renders every section from the sample data, labelled as a sample", () => {
    const data = sampleCommandCenter(NOW);
    expect(data.mode).toBe("demo");
    expect(data.checks.some((c) => c.key === "checkout")).toBe(false);
    expect(data.automations).toHaveLength(CRON_JOBS.length);
    const html = renderToStaticMarkup(<CommandCenter data={data} />);
    for (const id of ["money", "week", "funnel", "broken", "attention", "constraint", "automations", "calculator", "costs"]) {
      expect(html, id).toContain(`id="${id}"`);
    }
    expect(html).toContain("Sample numbers");
    expect(html).toContain("not recorded yet");
    expect(html).toContain("CA$200");
    expect(html).toContain("Starting point, from the sample:");
    expect(html).not.toContain("from the live numbers");
    expect(html).not.toMatch(/NaN|undefined|Infinity|\[object Object\]/);
  });

  it("shows could-not-load cards instead of numbers when the data is missing", () => {
    const data = sampleCommandCenter(NOW);
    const html = renderToStaticMarkup(<CommandCenter data={{
      ...data, mode: "live", money: { ok: false }, funnel: { ok: false }, queues: { ok: false }, recovery: null,
      calculator: { payingNow: null, mrrNow: null, signupsPerWeek: null, payRatePct: null },
    }} />);
    expect(html).not.toContain("Sample numbers");
    expect(html.match(/[Cc]ould not load/g)?.length).toBeGreaterThanOrEqual(3);
    // A failed money read never becomes "0 paying customers" in the calculator.
    expect(html).toContain("could not be read, so this starts from zero");
    expect(html).not.toMatch(/Starting point, from the live numbers: 0 paying/);
    expect(html).not.toMatch(/NaN|undefined|Infinity/);
    expect(renderToStaticMarkup(<LiveDatabaseOnly />)).toContain("live database");
  });
});
