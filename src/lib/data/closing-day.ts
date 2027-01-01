/**
 * Which calendar day it is where a job is, and whether a closing date has
 * passed there. The one rule for "open" and "closed" on public pages.
 *
 * Sources give us a closing DATE (the time of day is not stored), so a listing
 * stays open until that date ends in its own province or state. Deciding it on
 * the UTC date closed every listing early: 7 pm in Toronto, 5 pm in Vancouver,
 * on the closing day itself.
 *
 * A listing that names no province (a federal notice) uses Toronto, the same
 * day the "closes in N days" label counts from (lib/data/fomo).
 *
 * Pure, with an injectable clock.
 */
import { DEFAULT_TIME_ZONE, provinceTimeZone } from "@/lib/lifecycle/timezone";

/** Today (YYYY-MM-DD) in a province or state: "Ontario", "BC", "Texas", "TX". */
export type DayIn = (province: string | null | undefined) => string;

// One formatter per zone for the life of the process: building one per listing dominates a board scan.
const formatters = new Map<string, Intl.DateTimeFormat>();

function dayInZone(at: Date, timeZone: string): string {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
    formatters.set(timeZone, formatter);
  }
  return formatter.format(at);
}

/** One clock for one pass over the board: every row is judged at the same moment. */
export function localDays(now: Date = new Date()): DayIn {
  const byProvince = new Map<string, string>();
  return (province) => {
    const key = province ?? "";
    let day = byProvince.get(key);
    if (day === undefined) {
      day = dayInZone(now, provinceTimeZone(province) ?? DEFAULT_TIME_ZONE);
      byProvince.set(key, day);
    }
    return day;
  };
}

/** Has the closing date ended where the job is? No date (an ongoing list) is never past. */
export function closingDayPassed(
  deadline: string | null | undefined, province: string | null | undefined, dayIn: DayIn = localDays(),
): boolean {
  return !!deadline && deadline.slice(0, 10) < dayIn(province);
}

/** Whole days until the closing date, counted where the job is: 0 closes today, below 0 is over. Null without a date. */
export function daysLeft(
  deadline: string | null | undefined, province: string | null | undefined, dayIn: DayIn = localDays(),
): number | null {
  if (!deadline) return null;
  return Math.round((Date.parse(deadline.slice(0, 10)) - Date.parse(dayIn(province))) / 86_400_000);
}
