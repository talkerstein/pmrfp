/**
 * The command center's data, as the page renders it. Built from the live
 * database by ./load (server only) or from ./sample in demo mode. Pure types
 * and tiny helpers; no database.
 */
import type { WindowCounts } from "./board";
import type { Check, QueueItem } from "./checks";
import type { Constraint } from "./constraint";
import type { FunnelRow } from "./funnel";
import type { GoalProgress, MoneySummary } from "./money";
import type { JobGroup } from "./automations";

/** A card's data, or "could not load" (the rest of the page still renders). */
export type Loaded<T> = { ok: true; value: T } | { ok: false };

export const loaded = <T>(value: T): Loaded<T> => ({ ok: true, value });
export const notLoaded = { ok: false } as const;

export interface MoneyCard {
  summary: MoneySummary;
  goal: GoalProgress;
  /** Days left until the goal date (Toronto). */
  daysLeft: number;
}

/** Stripe's own figures, read for comparison. */
export type StripeCheck =
  | { state: "off" }
  | { state: "error" }
  | {
      state: "ok";
      /** When Stripe was read (the figures are cached for 15 minutes). */
      at: string;
      moneyIn30d: Record<string, number>;
      mrr: Record<string, number>;
      /** Active or trialing subscriptions in Stripe. */
      active: number;
      pastDue: number;
    };

export interface WeekRow {
  key: string;
  label: string;
  /** Counts per window; ok with null = "not recorded yet". */
  counts: Loaded<WindowCounts | null>;
  /** One short line under the label. */
  hint?: string;
}

export interface WeekSection {
  title: string;
  rows: WeekRow[];
}

export interface FunnelCard {
  markets: { market: "CA" | "US"; rows: FunnelRow[] }[];
  /** First and last Toronto day of the 28-day window. */
  window: { first: string; last: string };
  /** Visits from outside Canada and the U.S. (not in either funnel). */
  otherVisits: number;
  /** New accounts whose country is unknown (not in either funnel). */
  unknownSignups: number;
  /** Test and staff addresses left out of the sign-up counts. */
  testAccounts: number;
}

export interface AutomationRow {
  key: string;
  name: string;
  group: JobGroup;
  /** Plain-words schedule in Toronto time. */
  schedule: string;
  /** The app-side switch, when the job has one. */
  switch: { name: string; on: boolean } | null;
  /**
   * The job's last recorded run: null = this job keeps no record we can read;
   * ok with null = it keeps a record but has never written one.
   */
  lastRun: Loaded<string | null> | null;
  /** When the record is shared with another job, or needs a word of caution. */
  lastRunNote?: string;
}

export interface CalculatorStart {
  /** Paying customers today (null = could not be read). */
  payingNow: number | null;
  /** Monthly revenue today, CAD (null = could not be read). */
  mrrNow: number | null;
  /** New accounts per week, averaged over the last 4 full weeks (null = could not be read). */
  signupsPerWeek: number | null;
  /** New accounts in the last 28 days who pay, in % (null = too few to say). */
  payRatePct: number | null;
}

export interface CommandCenterData {
  mode: "live" | "demo";
  now: Date;
  money: Loaded<MoneyCard>;
  stripe: StripeCheck;
  week: WeekSection[];
  funnel: Loaded<FunnelCard>;
  checks: Check[];
  /** Checks that were skipped and why (e.g. checkouts not recorded yet). */
  skippedChecks: string[];
  queues: Loaded<QueueItem[]>;
  /** Sign-ups that stopped before finishing (the sign-up recovery list); null = not available on this server. */
  recovery: Loaded<number> | null;
  constraint: Constraint;
  automations: AutomationRow[];
  calculator: CalculatorStart;
}
