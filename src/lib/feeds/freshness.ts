/**
 * When PMRFP last read a public source, for public pages: "CanadaBuys: last
 * read Dec 31". Only the feed's key and the time of its last good run ever
 * leave this file. Error text, notes and row counts stay on the admin page
 * (/admin/feed-health).
 *
 * Kept in memory for ten minutes per server process rather than in Next's data
 * cache, so using it on a cached page does not shorten that page's life. When
 * the dates can't be read the answer is null and the page says nothing about
 * freshness: it never guesses a date, and never fails because of this.
 */
import { createSingleFlight } from "@/lib/concurrency";
import type { D1Binding } from "@/lib/d1/contracts";
import { vpsAppDatabase } from "@/lib/d1/http-binding";
import { isVpsLiveCustomerAuth } from "@/lib/d1/staging-config";

/** Feed key → ISO time of its last good run. */
export type FeedDates = ReadonlyMap<string, string>;

const KEEP_MS = 10 * 60_000;
/** After a failed read, leave the database alone for a minute instead of asking on every request. */
const RETRY_MS = 60_000;
const TIMEOUT_MS = 2_000;

let held: { dates: FeedDates | null; until: number } | null = null;
const singleFlight = createSingleFlight();

/** Only the two public columns; throws when the table can't be read. */
export async function queryFeedDates(db: D1Binding): Promise<FeedDates> {
  const result = await db.prepare("SELECT feed,last_success_at FROM feed_health WHERE last_success_at IS NOT NULL")
    .all<{ feed: string; last_success_at: string }>();
  if (!result.success) throw new Error("feed_health unavailable");
  return new Map(result.results
    .filter((row) => Number.isFinite(Date.parse(row.last_success_at)))
    .map((row) => [row.feed, row.last_success_at]));
}

async function withDeadline<T>(task: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("feed dates timed out")), ms); });
  try {
    return await Promise.race([task, late]);
  } finally {
    clearTimeout(timer);
  }
}

/** Every feed's last good run, or null when it can't be read (or off the live database). Never throws. */
export async function publicFeedDates(): Promise<FeedDates | null> {
  if (!isVpsLiveCustomerAuth()) return null;
  if (held && held.until > Date.now()) return held.dates;
  return singleFlight("feed-dates", async () => {
    try {
      const dates = await withDeadline(queryFeedDates(vpsAppDatabase()), TIMEOUT_MS);
      held = { dates, until: Date.now() + KEEP_MS };
    } catch {
      // Keep showing the last dates we had: they are still true, only older.
      held = { dates: held?.dates ?? null, until: Date.now() + RETRY_MS };
    }
    return held.dates;
  });
}

/** Tests only. */
export function forgetFeedDates(): void {
  held = null;
}

const torontoDay = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto", year: "numeric", month: "2-digit", day: "2-digit" });

/** The day (YYYY-MM-DD, Toronto) a feed was last read, or null when unknown. Pure. */
export function lastReadOn(key: string, dates: FeedDates | null): string | null {
  const at = dates?.get(key);
  return at ? torontoDay.format(new Date(at)) : null;
}

/**
 * The oldest "last read" day among some feeds: the one date that is true of all
 * of them. Null when any of them is unknown, so a page can't imply that a
 * source was read when we don't know that it was. Pure.
 */
export function allReadSince(keys: readonly string[], dates: FeedDates | null): string | null {
  const days = [...new Set(keys)].map((key) => lastReadOn(key, dates));
  if (!days.length || days.some((day) => day === null)) return null;
  return (days as string[]).sort()[0];
}
