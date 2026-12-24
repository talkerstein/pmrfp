/**
 * Toronto calendar weeks for the command center: Monday 00:00 to Sunday
 * 23:59 in America/Toronto, safe across the daylight-saving changes. Pure
 * (Intl only), client-safe.
 */

export const TORONTO = "America/Toronto";

const DAY_MS = 86_400_000;

export interface ZonedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  /** 0 = Monday ... 6 = Sunday. */
  weekday: number;
}

const WEEKDAY: Record<string, number> = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 };
const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(timeZone: string): Intl.DateTimeFormat {
  let f = formatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone, hourCycle: "h23", weekday: "short",
      year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
    });
    formatters.set(timeZone, f);
  }
  return f;
}

/** The wall clock in a time zone at an instant. */
export function zonedParts(at: Date, timeZone: string = TORONTO): ZonedParts {
  const parts = Object.fromEntries(formatter(timeZone).formatToParts(at).map((p) => [p.type, p.value]));
  return {
    year: Number(parts.year), month: Number(parts.month), day: Number(parts.day),
    hour: Number(parts.hour) % 24, minute: Number(parts.minute), second: Number(parts.second),
    weekday: WEEKDAY[parts.weekday] ?? 0,
  };
}

/** Minutes the zone is ahead of UTC at an instant (Toronto: -300 in winter, -240 in summer). */
export function zoneOffsetMinutes(at: Date, timeZone: string = TORONTO): number {
  const p = zonedParts(at, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return Math.round((asUtc - Math.floor(at.getTime() / 1000) * 1000) / 60_000);
}

/**
 * The instant the zone's wall clock shows this date and time. Month and day
 * may overflow (day 0, day 32): they roll like Date.UTC. A time inside the
 * spring-forward gap (2:00 to 2:59 that Sunday) lands an hour earlier; a
 * repeated fall-back time gets its first (daylight) instant. Midnight, where
 * every week starts, is never affected.
 */
export function zonedTime(year: number, month: number, day: number, hour = 0, minute = 0, second = 0, timeZone: string = TORONTO): Date {
  const wall = Date.UTC(year, month - 1, day, hour, minute, second);
  // Guess with the offset at the wall time read as UTC, then correct with the
  // offset at the guess (they differ only near a daylight-saving change).
  const guess = wall - zoneOffsetMinutes(new Date(wall), timeZone) * 60_000;
  return new Date(wall - zoneOffsetMinutes(new Date(guess), timeZone) * 60_000);
}

/** "2026-12-06" in Toronto. */
export function torontoDate(at: Date): string {
  const p = zonedParts(at);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

/** A half-open window [from, to). */
export interface Window {
  from: Date;
  to: Date;
}

export interface WeekWindows {
  /** Monday 00:00 Toronto of this week, up to now. */
  thisWeek: Window;
  /** Last Monday 00:00 up to the same weekday and time last week: the fair comparison. */
  lastWeekSoFar: Window;
  /** All of last week, Monday 00:00 to Monday 00:00. */
  lastWeek: Window;
}

export function weekWindows(now: Date): WeekWindows {
  const p = zonedParts(now);
  const monday = zonedTime(p.year, p.month, p.day - p.weekday);
  const lastMonday = zonedTime(p.year, p.month, p.day - p.weekday - 7);
  const sameTimeLastWeek = zonedTime(p.year, p.month, p.day - 7, p.hour, p.minute, p.second);
  return {
    thisWeek: { from: monday, to: now },
    lastWeekSoFar: { from: lastMonday, to: sameTimeLastWeek },
    lastWeek: { from: lastMonday, to: monday },
  };
}

/** The last `days` days up to now, as instants. */
export function lastDays(now: Date, days: number): Window {
  return { from: new Date(now.getTime() - days * DAY_MS), to: now };
}

/** The Toronto calendar days covering the last `days` days, today included: [first, last]. */
export function lastTorontoDays(now: Date, days: number): { first: string; last: string } {
  const p = zonedParts(now);
  const first = zonedTime(p.year, p.month, p.day - (days - 1), 12);
  return { first: torontoDate(first), last: torontoDate(now) };
}

/** Whole days from now until the end of a Toronto date (0 on the day itself, negative after it). */
export function daysLeftUntil(date: string, now: Date): number {
  const [y, m, d] = date.split("-").map(Number);
  const today = zonedParts(now);
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(today.year, today.month - 1, today.day)) / DAY_MS);
}

/** "+3", "-2" or "same". */
export function change(now: number, before: number): string {
  const d = now - before;
  return d > 0 ? `+${d}` : d < 0 ? `-${-d}` : "same";
}

/** "Mon Dec 1" in Toronto. */
export function shortDay(at: Date): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: TORONTO, weekday: "short", month: "short", day: "numeric" }).format(at);
}

/** "10:42 AM" in Toronto. */
export function clockTime(at: Date): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: TORONTO, hour: "numeric", minute: "2-digit" }).format(at);
}

/** "3 hours ago", "2 days ago", "just now". */
export function ago(iso: string | null | undefined, now: Date): string {
  if (!iso) return "never";
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "unknown";
  const minutes = Math.floor((now.getTime() - t) / 60_000);
  if (minutes < 2) return "just now";
  if (minutes < 120) return `${minutes} minutes ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours} hours ago`;
  return `${Math.floor(hours / 24)} days ago`;
}
