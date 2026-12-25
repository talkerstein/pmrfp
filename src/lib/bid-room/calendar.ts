/**
 * The calendar file for a tender's closing date (iCalendar, RFC 5545).
 *
 * The closing day is an all-day event: PMRFP holds the day, not the hour, and
 * the text says to check the notice for the time. Three heads-up events come
 * before it, as events of their own: Google Calendar drops the alarms inside
 * an imported file, so an alarm alone would never reach half the people who
 * use this. Times carry no zone on purpose: 9:00 is 9:00 wherever the phone is.
 */
export const HEADS_UP_DAYS = [7, 3, 1] as const;

export interface CalendarCopy {
  /** "Bid closes: {title}" */
  closes: string;
  /** "Closes in {n} days: {title}" / "Closes tomorrow: {title}" */
  inDays: string;
  tomorrow: string;
  /** "Check the official notice for the exact time. {url}" */
  note: string;
}

const DAY = 86_400_000;
const stamp = (d: Date) => d.toISOString().slice(0, 10).replace(/-/g, "");
const noon = (day: string) => new Date(`${day}T12:00:00Z`);
const escape = (s: string) => s.replace(/\\/g, "\\\\").replace(/[;,]/g, (c) => `\\${c}`).replace(/\r?\n/g, "\\n");
const fill = (s: string, vars: Record<string, string>) => s.replace(/\{(\w+)\}/g, (m, k: string) => vars[k] ?? m);

/** A line of at most 75 bytes, continued on the next with a leading space, never cutting a letter in two. */
function fold(line: string): string {
  const encoder = new TextEncoder();
  const out: string[] = [];
  let part = "";
  let size = 0;
  for (const ch of line) {
    const bytes = encoder.encode(ch).length;
    if (size + bytes > (out.length ? 74 : 75)) {
      out.push(part);
      part = "";
      size = 0;
    }
    part += ch;
    size += bytes;
  }
  out.push(part);
  return out.join("\r\n ");
}

/**
 * The .ics text, or null when the tender has no closing date or it has
 * passed. `today` is the bidder's day, YYYY-MM-DD (Toronto): a heads-up that
 * would fall today or earlier is left out.
 */
export function closingCalendar(a: { slug: string; title: string; deadline: string | null; url: string; today: string; copy: CalendarCopy }): string | null {
  const day = a.deadline?.slice(0, 10) ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(noon(day).getTime()) || day < a.today) return null;
  const closing = noon(day);
  const title = a.title.replace(/\s+/g, " ").trim();
  const note = fill(a.copy.note, { url: a.url });
  const event = (id: string, when: string[], summary: string, alarm: string | null) => [
    "BEGIN:VEVENT",
    `UID:${id}-${a.slug}@pmrfp.com`,
    `DTSTAMP:${stamp(noon(a.today))}T120000Z`,
    ...when,
    `SUMMARY:${escape(summary)}`,
    `DESCRIPTION:${escape(note)}`,
    `URL:${a.url}`,
    "TRANSP:TRANSPARENT",
    ...(alarm ? ["BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${escape(summary)}`, `TRIGGER:${alarm}`, "END:VALARM"] : []),
    "END:VEVENT",
  ];
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//PMRFP//Bid Room//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    ...HEADS_UP_DAYS.flatMap((n) => {
      const at = new Date(closing.getTime() - n * DAY);
      if (at.toISOString().slice(0, 10) <= a.today) return [];
      const summary = n === 1 ? fill(a.copy.tomorrow, { title }) : fill(a.copy.inDays, { n: String(n), title });
      return event(`closes-${n}`, [`DTSTART:${stamp(at)}T090000`, `DTEND:${stamp(at)}T091500`], summary, "PT0M");
    }),
    ...event("closes", [`DTSTART;VALUE=DATE:${stamp(closing)}`, `DTEND;VALUE=DATE:${stamp(new Date(closing.getTime() + DAY))}`], fill(a.copy.closes, { title }), null),
    "END:VCALENDAR",
  ];
  return lines.map(fold).join("\r\n") + "\r\n";
}
