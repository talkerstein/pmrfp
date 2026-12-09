/**
 * Council agendas: the eScribe portals. eScribe hosts the public meeting
 * portal of many Canadian councils at pub-<city>.escribemeetings.com. Each
 * portal's calendar is one public JSON call (the same request the city's own
 * calendar page makes), and each meeting has an HTML agenda.
 *
 * ACCESS (checked Dec 9, 2026, 2:40 AM): every portal below serves the same
 * robots.txt, which bars one crawler (PetalBot) and allows everyone else.
 * eScribe's site links only a privacy policy; nothing found bars reuse. We
 * keep each item's subject, its meeting and a link to the item in the city's
 * agenda: no report text, no PDFs (Rishon's call: "build agendas", titles,
 * dates and links only).
 * Legistar portals (Calgary, Vaughan) are not here: Granicus's firewall
 * refused our requests, robots.txt included ("Access Denied").
 *
 * POLITE: robots.txt read first for every portal on every run, named
 * User-Agent with a contact address, AGENDA_DELAY_MS between two requests to
 * the same portal, a cap per portal and per run, and an agenda already read is
 * read again only in the week before its meeting (agendas gain items late).
 */
import { robotsAllows } from "@/lib/tenders/city-list";
import { sleep } from "@/lib/tenders/local-html";
import { OPEN_DATA_UA } from "@/lib/open-data/permits";

export interface Portal {
  /** Stable key, stored on every row ("escribe:ottawa"). */
  key: string;
  host: string;
  city: string;
  province: CanadianProvince;
}

export const CANADIAN_PROVINCES = [
  "Alberta", "British Columbia", "Manitoba", "New Brunswick", "Newfoundland and Labrador", "Nova Scotia",
  "Ontario", "Prince Edward Island", "Quebec", "Saskatchewan", "Northwest Territories", "Nunavut", "Yukon",
] as const;
export type CanadianProvince = (typeof CANADIAN_PROVINCES)[number];

const escribe = (slug: string, city: string, province: CanadianProvince): Portal => ({
  key: `escribe:${slug}`,
  host: `https://pub-${slug}.escribemeetings.com`,
  city,
  province,
});

/** Every portal answered with the same permissive robots.txt on Dec 9, 2026. Province first, then city. */
export const ESCRIBE_PORTALS: readonly Portal[] = [
  escribe("edmonton", "Edmonton", "Alberta"),
  escribe("victoria", "Victoria", "British Columbia"),
  escribe("halifax", "Halifax", "Nova Scotia"),
  escribe("brampton", "Brampton", "Ontario"),
  escribe("guelph", "Guelph", "Ontario"),
  escribe("hamilton", "Hamilton", "Ontario"),
  escribe("kitchener", "Kitchener", "Ontario"),
  escribe("london", "London", "Ontario"),
  escribe("markham", "Markham", "Ontario"),
  escribe("mississauga", "Mississauga", "Ontario"),
  escribe("oakville", "Oakville", "Ontario"),
  escribe("oshawa", "Oshawa", "Ontario"),
  escribe("ottawa", "Ottawa", "Ontario"),
  escribe("saskatoon", "Saskatoon", "Saskatchewan"),
];

/** Gap between two requests to the same portal. */
export const AGENDA_DELAY_MS = 1_500;
/** Agendas read per portal per run, and per run in all. */
export const AGENDAS_PER_PORTAL = 8;
export const AGENDAS_PER_RUN = 70;
/** Calendar window: this many days back (default) and ahead. */
export const DAYS_BACK = 7;
export const MAX_DAYS_BACK = 90;
export const DAYS_AHEAD = 28;
/** An agenda read before is read again only from this many days before its meeting until the meeting day. */
export const REREAD_DAYS = 7;

/** Bodies whose agendas never carry building work (or are about people): their agendas are not read. */
export const BODY_SKIP =
  /adjustment|police|board of health|health board|heritage|accessibility|public art|appeal|property standards|nominating|advisory|court of revision|licen[cs]ing|tribunal|youth|seniors|diversity|inclusion|tourism|orientation|workshop|special events|awards|striking|integrity|closed session|in camera|election/i;

export const calendarUrl = (p: Portal) => `${p.host}/MeetingsCalendarView.aspx/GetCalendarMeetings`;

export interface CalendarMeeting {
  id: string;
  name: string;
  /** YYYY-MM-DD, the portal's local date. */
  date: string;
  /** Absolute URL of the English HTML agenda, or null when the meeting has none. */
  agendaUrl: string | null;
}

interface RawMeeting {
  ID?: string;
  MeetingName?: string;
  StartDate?: string;
  MeetingDocumentLink?: { Format?: string; Type?: string; Url?: string; LanguageId?: number }[] | null;
}

const isoDay = (s: string | undefined) => {
  const m = (s ?? "").match(/^(\d{4})[/-](\d{2})[/-](\d{2})/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
};

/** The English HTML agenda among a meeting's documents (the post-meeting agenda if there is no other). */
export function agendaLink(links: RawMeeting["MeetingDocumentLink"], host: string): string | null {
  const html = (links ?? []).filter((d) => d.Format === "HTML" && d.Url && /^(?:Agenda|PostAgenda)$/.test(d.Type ?? ""));
  const english = html.filter((d) => /lang=English/i.test(d.Url!) || (!/lang=/i.test(d.Url!) && d.LanguageId !== 12));
  const best = english.find((d) => d.Type === "Agenda") ?? english[0];
  if (!best) return null;
  const url = new URL(best.Url!, host);
  return url.origin === new URL(host).origin && url.protocol === "https:" ? url.toString() : null;
}

/** The calendar call's answer as meetings. Pure; ignores anything malformed. */
export function parseCalendar(json: string, host: string): CalendarMeeting[] {
  let d: unknown;
  try {
    d = (JSON.parse(json) as { d?: unknown }).d;
  } catch {
    return [];
  }
  if (!Array.isArray(d)) return [];
  const out: CalendarMeeting[] = [];
  for (const m of d as RawMeeting[]) {
    const date = isoDay(m.StartDate);
    const id = (m.ID ?? "").trim().toLowerCase();
    const name = (m.MeetingName ?? "").replace(/\s+/g, " ").trim();
    if (!date || !/^[0-9a-f-]{36}$/.test(id) || !name) continue;
    out.push({ id, name, date, agendaUrl: agendaLink(m.MeetingDocumentLink, host) });
  }
  return out;
}

export type Fetcher = (
  url: string,
  init?: { method: "POST"; body: string },
) => Promise<{ ok: boolean; status: number; text(): Promise<string> }>;

export const defaultFetcher: Fetcher = (url, init) =>
  fetch(url, {
    method: init?.method ?? "GET",
    body: init?.body,
    cache: "no-store",
    signal: AbortSignal.timeout(30_000),
    headers: {
      "User-Agent": OPEN_DATA_UA,
      ...(init ? { "Content-Type": "application/json; charset=utf-8", Accept: "application/json" } : { Accept: url.endsWith("robots.txt") ? "text/plain" : "text/html" }),
    },
  });

/** One portal's requests, spaced AGENDA_DELAY_MS apart (the first goes at once). */
export function portalClient(fetcher: Fetcher, delayMs: number) {
  let first = true;
  let requests = 0;
  return {
    get requests() {
      return requests;
    },
    async call(url: string, init?: { method: "POST"; body: string }) {
      if (!first) await sleep(delayMs);
      first = false;
      requests++;
      return fetcher(url, init);
    },
  };
}

/** robots.txt for the portal, then whether it lets us read the calendar and agendas. */
export async function portalAllowed(client: ReturnType<typeof portalClient>, p: Portal): Promise<boolean> {
  const res = await client.call(`${p.host}/robots.txt`);
  const txt = res.ok ? await res.text() : null;
  return robotsAllows(txt, calendarUrl(p)) && robotsAllows(txt, `${p.host}/Meeting.aspx?Id=00000000-0000-0000-0000-000000000000&Agenda=Agenda&lang=English`);
}

/** The portal's meetings between two days (inclusive). Throws on an HTTP error. */
export async function readCalendar(client: ReturnType<typeof portalClient>, p: Portal, from: string, to: string): Promise<CalendarMeeting[]> {
  const res = await client.call(calendarUrl(p), { method: "POST", body: JSON.stringify({ calendarStartDate: from, calendarEndDate: to }) });
  if (!res.ok) throw new Error(`${p.city} calendar: HTTP ${res.status}`);
  return parseCalendar(await res.text(), p.host);
}
