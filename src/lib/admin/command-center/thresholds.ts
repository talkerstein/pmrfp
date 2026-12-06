/**
 * Every threshold the command center judges by, in one place. Change a
 * number here and the checks, the biggest-drop mark and the biggest-constraint
 * rule all follow. docs/pmrfp/METRICS.md explains each one.
 */
export const THRESHOLDS = {
  /** A feed is late after this long without a good run (the same windows as /admin/feed-health, lib/feeds/schedule). */
  feedStaleHours: { daily: 36, weekly: 8 * 24, monthly: 35 * 24 },
  /** Open Canadian tenders and RFPs: red below this many. */
  openCanadianRed: 100,
  /** Amber below this many: the 200-listing gate in GROWTH.md. */
  openCanadianAmber: 200,
  /** Amber when no new account arrived in this many days. */
  noSignupsDays: 7,
  /** Amber when checkouts were started in this many days and nobody paid. */
  checkoutWithoutPaymentDays: 14,
  /** Amber when no member email was sent in this many days. */
  emailsQuietDays: 7,
  /** Amber when a review queue holds anything older than this many days. */
  queueOldestDays: 3,
  /** The biggest drop and the biggest constraint only judge a step at least this many people reached. */
  minPeopleToJudge: 10,
} as const;
