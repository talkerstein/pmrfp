/**
 * Council agendas: one import run, called by /api/cron/council-agendas (daily
 * timer, or an admin's "Run now"). Order of checks, each one ending the run:
 *   1. switched off (COUNCIL_AGENDAS_OFF=1) and not a dry run: nothing is
 *      fetched; feed_health says "skipped".
 *   2. the tables are missing (Dev has not applied the SQL) and not a dry run:
 *      nothing is fetched; "skipped".
 * Then, portal by portal: robots.txt first (a portal that bars us is skipped
 * and named in the report), the calendar, then the agendas worth reading:
 * never read before, or read before a day that falls in the week before the
 * meeting. Soonest meetings first, capped per portal, per run and by time.
 * A dry run fetches and parses but writes nothing (and reads at most
 * DRY_AGENDAS_PER_PORTAL agendas a portal).
 */
import type { D1Binding } from "@/lib/d1/contracts";
import { feedNote, recordFeedHealth } from "@/lib/feeds/health";
import { foldAgenda, parseAgenda, type AgendaItem, type AgendaMeeting, type AgendaSkip } from "./item";
import {
  AGENDA_DELAY_MS, AGENDAS_PER_PORTAL, AGENDAS_PER_RUN, BODY_SKIP, DAYS_AHEAD, DAYS_BACK, ESCRIBE_PORTALS, MAX_DAYS_BACK, REREAD_DAYS,
  defaultFetcher, portalAllowed, portalClient, readCalendar, type CalendarMeeting, type Fetcher, type Portal,
} from "./escribe";
import { countAgendaItems, daysFrom, pruneAgendas, readLog, writeAgenda } from "./store";

export const AGENDA_JOB = "council-agendas";
export const AGENDA_FEED = "council-agendas";
export const DRY_AGENDAS_PER_PORTAL = 2;
/** Stop starting new agendas after this long, so the run ends inside the route's 300 s. */
export const RUN_BUDGET_MS = 220_000;

export const agendasOff = (env: Record<string, string | undefined> = process.env) => env.COUNCIL_AGENDAS_OFF === "1";

export interface AgendaRunOpts {
  db: D1Binding | null;
  today: string;
  dry: boolean;
  days?: number;
  maxAgendas?: number;
  portals?: readonly Portal[];
  env?: Record<string, string | undefined>;
  fetcher?: Fetcher;
  delayMs?: number;
  budgetMs?: number;
  now?: () => number;
}

export interface PortalReport {
  portal: string;
  requests: number;
  meetings?: number;
  toRead?: number;
  read?: number;
  items?: number;
  kept?: number;
  blocked?: string;
  error?: string;
}

export interface AgendaRunReport {
  dry: boolean;
  skipped?: string;
  window?: { from: string; to: string };
  portals: PortalReport[];
  agendas: number;
  items: number;
  kept: number;
  added: number;
  pruned: number;
  dropped: Partial<Record<AgendaSkip, number>>;
  /** Agendas still waiting when the run hit a cap or the time budget; the next run reads them. */
  deferred: number;
  sample: { date: string; city: string; topic: string; subject: string }[];
  error?: string;
  ms: number;
}

/** Whether an agenda should be read today, given when (if ever) it was last read. */
export function shouldRead(m: CalendarMeeting, lastRead: string | undefined, today: string): boolean {
  if (!m.agendaUrl || BODY_SKIP.test(m.name)) return false;
  if (!lastRead) return true;
  return lastRead < today && m.date >= today && m.date <= daysFrom(today, REREAD_DAYS);
}

/** Soonest first: upcoming meetings by date, then past ones newest first. */
export const readOrder = (today: string) => (a: CalendarMeeting, b: CalendarMeeting) => {
  const fa = a.date >= today, fb = b.date >= today;
  if (fa !== fb) return fa ? -1 : 1;
  return fa ? a.date.localeCompare(b.date) : b.date.localeCompare(a.date);
};

export async function runAgendaImport(opts: AgendaRunOpts): Promise<AgendaRunReport> {
  const now = opts.now ?? Date.now;
  const started = now();
  const report: AgendaRunReport = { dry: opts.dry, portals: [], agendas: 0, items: 0, kept: 0, added: 0, pruned: 0, dropped: {}, deferred: 0, sample: [], ms: 0 };
  const done = () => ({ ...report, ms: now() - started });
  const db = opts.dry ? null : opts.db;
  const health = async (status: "ok" | "partial" | "error" | "skipped", note: string | null, extra: { seen?: number; added?: number; updated?: number; removed?: number } = {}) => {
    if (opts.db) await recordFeedHealth(opts.db, [{ feed: AGENDA_FEED, job: AGENDA_JOB, country: "CA", ms: now() - started, status, note, ...extra }]);
  };

  if (agendasOff(opts.env) && !opts.dry) {
    report.skipped = "switched off: COUNCIL_AGENDAS_OFF=1";
    await health("skipped", report.skipped);
    return done();
  }
  if (!opts.dry && !db) {
    report.skipped = "no database";
    return done();
  }
  if (db && (await countAgendaItems(db)) === null) {
    report.skipped = "tables_missing: apply deploy/vps/council-agendas.sql";
    await health("skipped", report.skipped);
    return done();
  }

  const back = Math.min(Math.max(opts.days ?? DAYS_BACK, 1), MAX_DAYS_BACK);
  const from = daysFrom(opts.today, -back);
  const to = daysFrom(opts.today, DAYS_AHEAD);
  report.window = { from, to };
  const perPortal = opts.dry ? DRY_AGENDAS_PER_PORTAL : AGENDAS_PER_PORTAL;
  const perRun = Math.min(opts.maxAgendas ?? AGENDAS_PER_RUN, AGENDAS_PER_RUN);
  const budget = opts.budgetMs ?? RUN_BUDGET_MS;
  const fetcher = opts.fetcher ?? defaultFetcher;
  const delay = opts.delayMs ?? AGENDA_DELAY_MS;

  try {
    const log = db ? await readLog(db, from) : new Map<string, string>();
    for (const p of opts.portals ?? ESCRIBE_PORTALS) {
      const client = portalClient(fetcher, delay);
      const pr: PortalReport = { portal: p.key, requests: 0 };
      report.portals.push(pr);
      try {
        if (!(await portalAllowed(client, p))) {
          pr.blocked = "robots.txt disallows the calendar or agendas";
          continue;
        }
        const meetings = await readCalendar(client, p, from, to);
        pr.meetings = meetings.length;
        const due = meetings.filter((m) => shouldRead(m, log.get(`${p.key}|${m.id}`), opts.today)).sort(readOrder(opts.today));
        pr.toRead = due.length;
        pr.read = pr.items = pr.kept = 0;
        for (const m of due) {
          if (pr.read >= perPortal || report.agendas >= perRun || now() - started > budget) {
            report.deferred += due.length - pr.read;
            break;
          }
          const res = await client.call(m.agendaUrl!);
          if (!res.ok) throw new Error(`${p.city} agenda ${m.date}: HTTP ${res.status}`);
          const meeting: AgendaMeeting = { portal: p.key, city: p.city, province: p.province, meeting_id: m.id, meeting_date: m.date, meeting_name: m.name, agenda_url: m.agendaUrl! };
          const fold = foldAgenda(meeting, parseAgenda(await res.text()), opts.today);
          pr.read++;
          report.agendas++;
          pr.items += fold.read;
          pr.kept += fold.items.length;
          report.items += fold.read;
          report.kept += fold.items.length;
          for (const [k, v] of Object.entries(fold.skipped)) report.dropped[k as AgendaSkip] = (report.dropped[k as AgendaSkip] ?? 0) + v;
          for (const it of fold.items) if (report.sample.length < 8) report.sample.push(sampleOf(it));
          if (db) report.added += await writeAgenda(db, meeting, fold.items, fold.read, opts.today);
        }
      } catch (e) {
        pr.error = e instanceof Error ? e.message : String(e);
      } finally {
        pr.requests = client.requests;
      }
    }
    if (db) report.pruned = await pruneAgendas(db, opts.today);

    const failed = report.portals.filter((x) => x.error || x.blocked);
    const note = failed.length ? failed.map((x) => `${x.portal}: ${x.error ?? x.blocked}`).join("; ") : report.deferred ? `${report.deferred} agendas left for the next run` : null;
    const status = failed.length === report.portals.length && report.portals.length ? "error" : failed.length ? "partial" : "ok";
    await health(status, feedNote(note), { seen: report.kept, added: report.added, updated: Math.max(0, report.kept - report.added), removed: report.pruned });
    if (status === "error") report.error = note ?? "every portal failed";
    return done();
  } catch (e) {
    report.error = e instanceof Error ? e.message : String(e);
    await health("error", feedNote(e));
    return done();
  }
}

const sampleOf = (it: AgendaItem) => ({ date: it.meeting_date, city: it.city, topic: it.topic, subject: it.subject });
