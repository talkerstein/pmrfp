/**
 * Loads the command center from the live D1 database, plus Stripe's own
 * figures (cached for 15 minutes). Read-only.
 *
 * Every card reads on its own: one failing query shows "could not load" on
 * that card and the rest of the page still renders. Tables that do not exist
 * yet are left out (their rows say "not recorded yet"), never shown as 0.
 * Our own staff and test addresses are left out of people counts (the
 * lifecycle emails' list, lib/lifecycle/rescue).
 */
import "server-only";
import { unstable_cache } from "next/cache";
import type { D1Binding, D1Statement } from "@/lib/d1/contracts";
import { vpsAppDatabase } from "@/lib/d1/http-binding";
import { listAllRfpsCached } from "@/lib/data/trade-city";
import { MEMBER_SOURCE, weeklyDigestEnabled } from "@/lib/digest/config";
import { readFeedHealth, type FeedHealthRow } from "@/lib/feeds/health";
import { IMPORT_JOBS } from "@/lib/feeds/schedule";
import { buyerFollowAlertsEnabled } from "@/lib/follows/rules";
import { LIFETIME_SUB_PREFIX } from "@/lib/founding/config";
import { insightsEmailEnabled } from "@/lib/insights/email";
import { leadAlertsEnabled } from "@/lib/leads/alerts";
import { lifecycleEnabled } from "@/lib/lifecycle/config";
import { useD1Lifecycle as d1Lifecycle } from "@/lib/lifecycle/d1";
import { listStalledSignups } from "@/lib/lifecycle/server";
import { pmJobAlertsEnabled } from "@/lib/pm-jobs/alerts";
import { fetchStripeRevenue } from "@/lib/admin/stripe-revenue";
import { getStripe } from "@/lib/stripe/server";
import { SITE_EVENTS } from "@/lib/tracking/events";
import { accountGeo, regionCountry } from "@/lib/visitor-geo";
import { CRON_JOBS, JOB_SWITCHES, describeSchedule, jobKey, jobName } from "./automations";
import { boardNumbers, countWindows, type BoardData, type WindowCounts } from "./board";
import {
  checkoutCheck, emailsCheck, feedsCheck, openTendersCheck, queuesCheck, signupsCheck,
  type Check, type QueueItem,
} from "./checks";
import { biggestConstraint } from "./constraint";
import { FUNNEL_STEPS, buildFunnel, type FunnelKey } from "./funnel";
import {
  MONEY_ROWS_SQL, MRR_GOAL, goalProgress, isTestAddress, monthlyPriceIdsFromEnv, mrrCad, summarizeSubscriptions,
  type SubscriptionRow,
} from "./money";
import {
  loaded, notLoaded,
  type AutomationRow, type CommandCenterData, type FunnelCard, type Loaded, type MoneyCard, type StripeCheck, type WeekSection,
} from "./model";
import { THRESHOLDS } from "./thresholds";
import { daysLeftUntil, lastDays, lastTorontoDays, weekWindows, type Window, type WeekWindows } from "./weeks";

type Row = Record<string, unknown>;

/** Tables that may not exist yet on a given database. Core tables (users, companies, subscriptions, RFPs) always do. */
const OPTIONAL_TABLES = [
  "feed_health", "site_events", "site_visitors", "saved_rfps", "signup_attribution", "digest_subscribers",
  "lifecycle_sends", "lead_alert_log", "notifications", "insight_brief_log",
  "winner_claims", "buyer_claims", "buyer_source_requests", "correction_requests", "contact_requests", "vendor_reviews",
] as const;

const MAX_ROWS = 5000;
const ADMINS = "('admin','super_admin')";
/**
 * A plan someone paid for: Stripe took a payment (active, a renewal failing,
 * or cancelled since) at a price above 0, or a Founding lifetime purchase.
 * "inactive" is a checkout whose first payment never went through; comped and
 * trialing plans are free.
 */
const PAID = `((s.status IN ('active','past_due','unpaid','canceled') AND CAST(s.amount AS REAL)>0)
  OR (s.status='active' AND coalesce(s.stripe_subscription_id,'') GLOB '${LIFETIME_SUB_PREFIX}*'))`;
/** Any stored timestamp (or julianday number) as "2026-12-06T15:04:05Z". */
const ts = (expr: string) => `strftime('%Y-%m-%dT%H:%M:%SZ',${expr})`;
const iso = (d: Date) => d.toISOString();

/** The funnel's event-based steps, by step key. Shown only when the event has rows in the window. */
const FUNNEL_EVENTS = { pricing: "pricing_viewed", checkout: "checkout_started" } as const;
/** An event name this code may read: a known site event (lib/tracking/events.ts), safe to inline. */
const knownEvent = (name: string) => (SITE_EVENTS as readonly string[]).includes(name) && /^[a-z_]+$/.test(name);

async function settle<T>(label: string, work: () => Promise<T>): Promise<Loaded<T>> {
  try {
    return loaded(await work());
  } catch (error) {
    console.warn(`[command-center] ${label} could not load:`, error instanceof Error ? error.message : String(error));
    return notLoaded;
  }
}

/** One batch, one round trip. Any failed statement fails the whole card. */
async function batchRows(db: D1Binding, statements: D1Statement[]): Promise<Row[][]> {
  if (!statements.length) return [];
  const results = await db.batch<Row>(statements);
  if (results.length !== statements.length || results.some((r) => !r?.success)) throw new Error("query failed");
  return results.map((r) => r.results);
}

async function existingTables(db: D1Binding): Promise<Set<string>> {
  try {
    const result = await db.prepare(`SELECT name FROM sqlite_schema WHERE type='table' AND name IN (${OPTIONAL_TABLES.map(() => "?").join(",")})`)
      .bind(...OPTIONAL_TABLES).all<{ name: string }>();
    if (!result.success) throw new Error("schema unreadable");
    return new Set(result.results.map((r) => r.name));
  } catch {
    // Unknown: try them all; a missing one only fails its own card.
    return new Set(OPTIONAL_TABLES);
  }
}

const str = (v: unknown) => (typeof v === "string" && v ? v : null);
const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const yes = (v: unknown) => v === 1 || v === true || v === "1";

/* ----------------------------------------------------------- people */

interface Person {
  email: string | null;
  createdAt: string | null;
  setup: boolean;
  saved: boolean;
  pricing: boolean;
  checkout: boolean;
  paid: boolean;
  market: "CA" | "US" | "other";
}

/** A new account's country: its company's province or country, else where it signed up from. */
export function personMarket(row: { province?: string | null; org_country?: string | null; signup_country?: string | null }): "CA" | "US" | "other" {
  const geo = accountGeo({ province: row.province ?? null, country: row.org_country ?? null });
  if (geo?.country === "CA" || geo?.country === "US") return geo.country;
  if (row.org_country && row.org_country.trim()) return regionCountry({ country: row.org_country });
  const signup = (row.signup_country ?? "").trim().toUpperCase();
  return signup === "CA" || signup === "US" ? signup : "other";
}

interface PeopleData {
  /** Accounts created in the last 28 days, newest first (staff and test addresses included; filter with isTestAddress). */
  recent: Person[];
  /** The newest real account ever; null = none; undefined = only test accounts among the newest 200. */
  lastAt: string | null | undefined;
}

function peopleStatements(db: D1Binding, has: Set<string>, since: Date): D1Statement[] {
  const firstOrg = (column: string) => `(SELECT o.${column} FROM organization_members m JOIN organizations o ON o.id=m.organization_id
      WHERE m.user_id=u.id ORDER BY julianday(m.created_at),m.organization_id LIMIT 1)`;
  const event = (name: string) => has.has("site_events") && knownEvent(name)
    ? `EXISTS(SELECT 1 FROM site_events e WHERE e.user_id=u.id AND e.event='${name}')` : "0";
  return [
    db.prepare(`SELECT u.email,${ts("u.created_at")} AS created_at,
        CASE WHEN u.onboarding_completed=1 AND EXISTS(SELECT 1 FROM organization_members m WHERE m.user_id=u.id) THEN 1 ELSE 0 END AS setup,
        ${firstOrg("province")} AS province,${firstOrg("country")} AS org_country,
        ${has.has("signup_attribution") ? "(SELECT a.country FROM signup_attribution a WHERE a.user_id=u.id)" : "NULL"} AS signup_country,
        ${has.has("saved_rfps") ? "EXISTS(SELECT 1 FROM saved_rfps s WHERE s.user_id=u.id)" : "0"} AS saved,
        ${event(FUNNEL_EVENTS.pricing)} AS pricing,${event(FUNNEL_EVENTS.checkout)} AS checkout,
        EXISTS(SELECT 1 FROM organization_members m JOIN organizations o ON o.id=m.organization_id
          JOIN subscriptions s ON s.organization_id=o.id WHERE m.user_id=u.id AND o.is_demo=0 AND ${PAID}) AS paid
      FROM users_profile u WHERE julianday(u.created_at)>=julianday(?) AND u.primary_role NOT IN ${ADMINS}
      ORDER BY julianday(u.created_at) DESC,u.id LIMIT ${MAX_ROWS}`).bind(iso(since)),
    db.prepare(`SELECT u.email,${ts("u.created_at")} AS created_at FROM users_profile u
      WHERE u.primary_role NOT IN ${ADMINS} ORDER BY julianday(u.created_at) DESC,u.id LIMIT 200`),
  ];
}

async function loadPeople(db: D1Binding, has: Set<string>, since: Date): Promise<PeopleData> {
  const [recent, latest] = await batchRows(db, peopleStatements(db, has, since));
  const real = latest.filter((r) => !isTestAddress(str(r.email)));
  return {
    recent: recent.map((r) => ({
      email: str(r.email), createdAt: str(r.created_at),
      setup: yes(r.setup), saved: yes(r.saved), pricing: yes(r.pricing), checkout: yes(r.checkout), paid: yes(r.paid),
      market: personMarket({ province: str(r.province), org_country: str(r.org_country), signup_country: str(r.signup_country) }),
    })),
    lastAt: real.length ? str(real[0].created_at) : latest.length >= 200 ? undefined : null,
  };
}

/* ----------------------------------------------------------- traffic (visits + which events are recorded) */

interface TrafficData {
  /** Visits by market over the 28 Toronto days; null = no visitor table. */
  visits: { CA: number; US: number; other: number } | null;
  /** Funnel event steps that have any rows in the window. */
  recorded: Record<keyof typeof FUNNEL_EVENTS, boolean>;
}

async function loadTraffic(db: D1Binding, has: Set<string>, days: { first: string; last: string }, since: Date): Promise<TrafficData> {
  const names = Object.values(FUNNEL_EVENTS).filter(knownEvent);
  const statements: D1Statement[] = [];
  if (has.has("site_visitors")) {
    statements.push(db.prepare(`SELECT CASE country WHEN 'CA' THEN 'CA' WHEN 'US' THEN 'US' ELSE 'other' END AS market,count(*) AS n
      FROM site_visitors WHERE day BETWEEN ? AND ? GROUP BY 1`).bind(days.first, days.last));
  }
  if (has.has("site_events") && names.length) {
    statements.push(db.prepare(`SELECT event,count(*) AS n FROM site_events WHERE event IN (${names.map(() => "?").join(",")})
      AND julianday(created_at)>=julianday(?) GROUP BY event`).bind(...names, iso(since)));
  }
  const results = await batchRows(db, statements);
  const visitRows = has.has("site_visitors") ? results.shift() ?? [] : null;
  const eventRows = has.has("site_events") && names.length ? results.shift() ?? [] : [];
  const counted = new Map(eventRows.map((r) => [String(r.event), num(r.n)]));
  const visits = visitRows ? { CA: 0, US: 0, other: 0 } : null;
  for (const r of visitRows ?? []) {
    const market = r.market === "CA" || r.market === "US" ? r.market : "other";
    if (visits) visits[market] += num(r.n);
  }
  return {
    visits,
    recorded: {
      pricing: (counted.get(FUNNEL_EVENTS.pricing) ?? 0) > 0,
      checkout: (counted.get(FUNNEL_EVENTS.checkout) ?? 0) > 0,
    },
  };
}

/* ----------------------------------------------------------- week rows from their own tables */

interface Dated { email: string | null; at: string | null }

async function loadSetupsAndPaying(db: D1Binding, since: Date): Promise<{ setups: Dated[]; paying: Dated[] }> {
  const [setups, paying] = await batchRows(db, [
    db.prepare(`SELECT u.email,${ts("min(julianday(m.created_at))")} AS at FROM organization_members m JOIN users_profile u ON u.id=m.user_id
      WHERE u.onboarding_completed=1 AND u.primary_role NOT IN ${ADMINS}
      GROUP BY m.user_id HAVING min(julianday(m.created_at))>=julianday(?) LIMIT ${MAX_ROWS}`).bind(iso(since)),
    db.prepare(`SELECT (SELECT u.email FROM users_profile u WHERE u.id=s.user_id) AS email,${ts("s.created_at")} AS at
      FROM subscriptions s JOIN organizations o ON o.id=s.organization_id
      WHERE o.is_demo=0 AND ${PAID} AND julianday(s.created_at)>=julianday(?) LIMIT ${MAX_ROWS}`).bind(iso(since)),
  ]);
  const dated = (rows: Row[]) => rows.map((r) => ({ email: str(r.email), at: str(r.at) }));
  return { setups: dated(setups), paying: dated(paying) };
}

async function loadFirstSaves(db: D1Binding, since: Date): Promise<Dated[]> {
  const [rows] = await batchRows(db, [
    db.prepare(`SELECT u.email,${ts("min(julianday(s.created_at))")} AS at FROM saved_rfps s JOIN users_profile u ON u.id=s.user_id
      WHERE u.primary_role NOT IN ${ADMINS} GROUP BY s.user_id HAVING min(julianday(s.created_at))>=julianday(?) LIMIT ${MAX_ROWS}`).bind(iso(since)),
  ]);
  return rows.map((r) => ({ email: str(r.email), at: str(r.at) }));
}

type DigestBucket = "supplier" | "trade" | "otherCanada" | "us";

/** Which line an email sign-up counts on: the two Toronto boxes by their source tag, then the rest by country. */
export function digestBucket(row: { country?: string | null; source?: string | null }): DigestBucket {
  if ((row.country ?? "").toUpperCase() === "US") return "us";
  if (row.source === "bid-alert-supplier") return "supplier";
  if (row.source === "bid-alert-trade") return "trade";
  return "otherCanada";
}

async function loadEmailSignups(db: D1Binding, since: Date): Promise<(Dated & { bucket: DigestBucket })[]> {
  const [rows] = await batchRows(db, [
    db.prepare(`SELECT email,country,source,${ts("created_at")} AS at FROM digest_subscribers
      WHERE julianday(created_at)>=julianday(?) AND coalesce(source,'')<>? LIMIT ${MAX_ROWS}`).bind(iso(since), MEMBER_SOURCE),
  ]);
  return rows.map((r) => ({ email: str(r.email), at: str(r.at), bucket: digestBucket({ country: str(r.country), source: str(r.source) }) }));
}

interface CheckoutRow extends Dated { actor: string; staff: boolean }

async function loadCheckouts(db: D1Binding, since: Date): Promise<CheckoutRow[]> {
  const [rows] = await batchRows(db, [
    db.prepare(`SELECT coalesce(e.user_id,e.anon_hash,CAST(e.id AS TEXT)) AS actor,${ts("e.created_at")} AS at,coalesce(e.role,'') AS role,
        (SELECT u.email FROM users_profile u WHERE u.id=e.user_id) AS email
      FROM site_events e WHERE e.event=? AND julianday(e.created_at)>=julianday(?) LIMIT ${MAX_ROWS}`).bind(FUNNEL_EVENTS.checkout, iso(since)),
  ]);
  return rows.map((r) => ({
    actor: String(r.actor ?? ""), at: str(r.at), email: str(r.email),
    staff: r.role === "admin" || r.role === "super_admin",
  }));
}

/** Distinct people per window (one person checking out twice counts once). */
export function distinctWindows(rows: readonly { actor: string; at: string | null }[], w: WeekWindows): WindowCounts {
  const people = (window: Window) => new Set(rows.filter((r) => {
    const t = r.at ? Date.parse(r.at) : NaN;
    return Number.isFinite(t) && t >= window.from.getTime() && t < window.to.getTime();
  }).map((r) => r.actor)).size;
  return { thisWeek: people(w.thisWeek), lastWeekSoFar: people(w.lastWeekSoFar), lastWeek: people(w.lastWeek) };
}

/* ----------------------------------------------------------- last recorded runs (email jobs) */

interface LastRuns {
  /** By cron key: the last recorded send. */
  byJob: Record<string, string | null>;
  /** The newest of every member email log. */
  lastEmail: string | null;
}

const latest = (values: readonly (string | null | undefined)[]) =>
  values.filter((v): v is string => Boolean(v)).sort((a, b) => Date.parse(b) - Date.parse(a))[0] ?? null;

async function loadLastRuns(db: D1Binding, has: Set<string>): Promise<LastRuns> {
  const plan: { table: string; sql: string }[] = [
    { table: "lifecycle_sends", sql: `SELECT ${ts("max(julianday(sent_at))")} AS lifecycle FROM lifecycle_sends WHERE status='sent'` },
    { table: "digest_subscribers", sql: `SELECT ${ts("max(julianday(last_sent_at))")} AS "weekly-digest" FROM digest_subscribers` },
    { table: "insight_brief_log", sql: `SELECT ${ts("max(julianday(sent_at))")} AS "insights-brief" FROM insight_brief_log WHERE status='sent'` },
    {
      table: "lead_alert_log",
      sql: `SELECT ${ts("max(CASE WHEN lead_key GLOB 'pmjob:*' THEN julianday(sent_at) END)")} AS "pm-job-alerts",
        ${ts("max(CASE WHEN lead_key GLOB 'follow:*' THEN julianday(sent_at) END)")} AS "buyer-follow-alerts",
        ${ts("max(CASE WHEN lead_key GLOB 'rfp:*' OR lead_key GLOB 'mp:*' THEN julianday(sent_at) END)")} AS "lead-alerts"
        FROM lead_alert_log`,
    },
    {
      table: "notifications",
      sql: `SELECT ${ts("max(CASE WHEN type='rfp_alert' THEN julianday(created_at) END)")} AS "rfp-alerts",
        ${ts("max(CASE WHEN type='tender_digest' THEN julianday(created_at) END)")} AS "tender-digest",
        ${ts("max(CASE WHEN type GLOB 'saved_*' THEN julianday(created_at) END)")} AS "saved-rfp-alerts"
        FROM notifications WHERE type IN ('rfp_alert','tender_digest') OR type GLOB 'saved_*'`,
    },
  ].filter((p) => has.has(p.table));
  const results = await batchRows(db, plan.map((p) => db.prepare(p.sql)));
  const byJob: Record<string, string | null> = {};
  for (const rows of results) for (const [key, value] of Object.entries(rows[0] ?? {})) byJob[key] = str(value);
  return { byJob, lastEmail: latest(Object.values(byJob)) };
}

/** Jobs whose last run can be read, and from where. */
const RUN_RECORDS: Record<string, { table: string; note?: string }> = {
  "lifecycle": { table: "lifecycle_sends" },
  "weekly-digest": { table: "digest_subscribers" },
  "insights-brief": { table: "insight_brief_log" },
  "pm-job-alerts": { table: "lead_alert_log" },
  "buyer-follow-alerts": { table: "lead_alert_log" },
  "lead-alerts": { table: "lead_alert_log", note: "Shared record: the weekly insights brief writes the same kind of entry." },
  "rfp-alerts": { table: "notifications", note: "Shared record: same-day property manager job alerts and followed-buyer emails write the same kind of entry." },
  "tender-digest": { table: "notifications" },
  "saved-rfp-alerts": { table: "notifications" },
};

/** App-side switches, read the way each job reads them. */
const SWITCH_STATE: Record<string, () => boolean> = {
  "lifecycle": () => lifecycleEnabled(),
  "weekly-digest": () => weeklyDigestEnabled(),
  "insights-brief": () => insightsEmailEnabled(),
  "lead-alerts": () => leadAlertsEnabled(),
  "pm-job-alerts": () => pmJobAlertsEnabled(),
  "buyer-follow-alerts": () => buyerFollowAlertsEnabled(),
};

/* ----------------------------------------------------------- review queues */

interface QueueDef {
  key: string;
  label: string;
  href: string;
  table: string;
  where: string;
  /** The column that says when an item arrived (null = not recorded). */
  since: string | null;
}

export const QUEUE_DEFS: readonly QueueDef[] = [
  { key: "profiles", label: "New company profiles to approve", href: "/admin/organizations", table: "organizations", where: "profile_status='pending_review' AND status<>'deleted' AND is_demo=0", since: "created_at" },
  { key: "profile-edits", label: "Approved profiles with edits to check", href: "/admin/organizations", table: "organizations", where: "profile_status='approved' AND review_flagged_at IS NOT NULL AND status<>'deleted' AND is_demo=0", since: "review_flagged_at" },
  { key: "profiles-held", label: "Profiles held by the risk check", href: "/admin/organizations", table: "organizations", where: "profile_status='approved' AND risk_flagged=1 AND status<>'deleted' AND is_demo=0", since: null },
  { key: "rfps", label: "Posted RFPs to approve", href: "/admin/rfps", table: "rfp_posts", where: "status='pending_review'", since: "created_at" },
  { key: "winner-claims", label: "Contract winner claims", href: "/admin/winner-claims", table: "winner_claims", where: "status='pending'", since: "created_at" },
  { key: "buyer-claims", label: "Buyer page claims", href: "/admin/buyer-sources", table: "buyer_claims", where: "status='pending'", since: "created_at" },
  { key: "buyer-sources", label: "Requests to list a buyer's tenders", href: "/admin/buyer-sources", table: "buyer_source_requests", where: "status='new'", since: "created_at" },
  { key: "corrections", label: "Correction requests", href: "/admin/corrections", table: "correction_requests", where: "status IN ('new','in_review')", since: "created_at" },
  { key: "contacts", label: "Contact requests", href: "/admin/contact-requests", table: "contact_requests", where: "status='new'", since: "created_at" },
  { key: "reviews", label: "Reviews to moderate", href: "/admin/reviews", table: "vendor_reviews", where: "status='pending_review'", since: "created_at" },
];

const CORE_TABLES = new Set(["organizations", "rfp_posts"]);

async function loadQueues(db: D1Binding, has: Set<string>): Promise<QueueItem[]> {
  const defs = QUEUE_DEFS.filter((q) => CORE_TABLES.has(q.table) || has.has(q.table));
  const results = await batchRows(db, defs.map((q) => db.prepare(
    `SELECT count(*) AS n,${q.since ? ts(`min(julianday(${q.since}))`) : "NULL"} AS oldest FROM ${q.table} WHERE ${q.where}`,
  )));
  return defs.map((q, i) => ({
    key: q.key, label: q.label, href: q.href,
    count: num(results[i][0]?.n), oldestAt: str(results[i][0]?.oldest), judged: true,
  }));
}

/* ----------------------------------------------------------- Stripe (cached) */

const stripeFigures = unstable_cache(async () => {
  const revenue = await fetchStripeRevenue(getStripe());
  // Throwing keeps a failed read out of the cache.
  if (!revenue) throw new Error("Stripe read failed");
  return {
    at: new Date().toISOString(),
    moneyIn30d: revenue.moneyIn30d,
    mrr: revenue.mrr,
    active: revenue.active.length,
    pastDue: revenue.pastDue.length,
  };
}, ["command-center-stripe-v1"], { revalidate: 900 });

async function loadStripe(): Promise<StripeCheck> {
  if (!process.env.STRIPE_SECRET_KEY) return { state: "off" };
  try {
    return { state: "ok", ...(await stripeFigures()) };
  } catch {
    return { state: "error" };
  }
}

/* ----------------------------------------------------------- assembly */

const real = <T extends { email: string | null }>(rows: readonly T[]) => rows.filter((r) => !isTestAddress(r.email));
const round1 = (n: number) => Math.round(n * 10) / 10;

function inWindow(at: string | null, w: Window): boolean {
  const t = at ? Date.parse(at) : NaN;
  return Number.isFinite(t) && t >= w.from.getTime() && t < w.to.getTime();
}

export function funnelCard(people: PeopleData, traffic: TrafficData, has: Set<string>, days: { first: string; last: string }): FunnelCard {
  const cohort = real(people.recent);
  const label = (key: FunnelKey) => FUNNEL_STEPS.find((s) => s.key === key)?.label ?? key;
  const markets = (["CA", "US"] as const).map((market) => {
    const mine = cohort.filter((p) => p.market === market);
    const count = (pick: (p: Person) => boolean) => mine.filter(pick).length;
    return {
      market,
      rows: buildFunnel([
        { key: "visits", label: label("visits"), n: traffic.visits ? traffic.visits[market] : null },
        { key: "signups", label: label("signups"), n: mine.length },
        { key: "setup", label: label("setup"), n: count((p) => p.setup) },
        { key: "saved", label: label("saved"), n: has.has("saved_rfps") ? count((p) => p.saved) : null },
        { key: "pricing", label: label("pricing"), n: traffic.recorded.pricing ? count((p) => p.pricing) : null },
        { key: "checkout", label: label("checkout"), n: traffic.recorded.checkout ? count((p) => p.checkout) : null },
        { key: "paid", label: label("paid"), n: count((p) => p.paid) },
      ]),
    };
  });
  return {
    markets,
    window: days,
    otherVisits: traffic.visits?.other ?? 0,
    unknownSignups: cohort.filter((p) => p.market === "other").length,
    testAccounts: people.recent.length - cohort.length,
  };
}

function weekSections(input: {
  w: WeekWindows;
  people: Loaded<PeopleData>;
  setupsPaying: Loaded<{ setups: Dated[]; paying: Dated[] }>;
  saves: Loaded<Dated[]> | null;
  emails: Loaded<(Dated & { bucket: DigestBucket })[]> | null;
  checkouts: Loaded<CheckoutRow[]> | null;
  board: Loaded<BoardData>;
}): WeekSection[] {
  const { w } = input;
  const times = (rows: readonly Dated[]) => countWindows(real(rows).map((r) => r.at), w);
  const from = <T>(source: Loaded<T> | null, pick: (value: T) => WindowCounts | null): Loaded<WindowCounts | null> =>
    source === null ? loaded(null) : source.ok ? loaded(pick(source.value)) : notLoaded;
  const bucket = (key: DigestBucket) => from(input.emails, (rows) => times(rows.filter((r) => r.bucket === key)));
  return [
    {
      title: "People",
      rows: [
        { key: "accounts", label: "New accounts", counts: from(input.people, (p) => countWindows(real(p.recent).map((r) => r.createdAt), w)) },
        { key: "setup", label: "Finished company set-up", counts: from(input.setupsPaying, (v) => times(v.setups)), hint: "Dated by when they joined their company." },
        { key: "saved", label: "Saved their first tender", counts: from(input.saves, times) },
      ],
    },
    {
      title: "Email alert sign-ups",
      rows: [
        { key: "alert-supplier", label: "Toronto supplier pages box", counts: bucket("supplier"), hint: "Source tag bid-alert-supplier." },
        { key: "alert-trade", label: "Toronto trade and city pages box", counts: bucket("trade"), hint: "Source tag bid-alert-trade." },
        { key: "alert-other-ca", label: "Every other sign-up form, Canada", counts: bucket("otherCanada") },
        { key: "alert-us", label: "Every sign-up form, U.S.", counts: bucket("us") },
      ],
    },
    {
      title: "Money",
      rows: [
        {
          key: "checkouts", label: "Started a checkout",
          counts: input.checkouts === null ? loaded(null) : !input.checkouts.ok ? notLoaded
            : input.checkouts.value.length === 0 ? loaded(null)
            : loaded(distinctWindows(input.checkouts.value.filter((r) => !r.staff && !isTestAddress(r.email)), w)),
          hint: "Distinct people.",
        },
        { key: "paying", label: "New paying customers", counts: from(input.setupsPaying, (v) => times(v.paying)) },
      ],
    },
    {
      title: "Board",
      rows: [
        { key: "tenders-ca", label: "New tenders and RFPs, Canada", counts: from(input.board, (b) => b.posted.CA), hint: "By the date they were published." },
        { key: "tenders-us", label: "New tenders and RFPs, U.S.", counts: from(input.board, (b) => b.posted.US) },
      ],
    },
  ];
}

function automationRows(now: Date, feeds: Loaded<FeedHealthRow[]> | null, runs: Loaded<LastRuns>, has: Set<string>): AutomationRow[] {
  return CRON_JOBS.map((job): AutomationRow => {
    const key = jobKey(job.path);
    const { name, group } = jobName(job.path);
    const switchName = JOB_SWITCHES[key];
    const readSwitch = SWITCH_STATE[key];
    let lastRun: AutomationRow["lastRun"] = null;
    let lastRunNote: string | undefined;
    const record = RUN_RECORDS[key];
    if (record) {
      lastRunNote = record.note;
      lastRun = !has.has(record.table) ? null : runs.ok ? loaded(runs.value.byJob[key] ?? null) : notLoaded;
    } else if (group === "imports") {
      if (feeds === null) lastRun = null;
      else if (!feeds.ok) lastRun = notLoaded;
      else {
        const mine = feeds.value.filter((r) => r.job === key);
        lastRun = mine.length || IMPORT_JOBS[key] ? loaded(latest(mine.map((r) => r.last_success_at))) : null;
        if (mine.length) lastRunNote = `Last good run of its ${mine.length === 1 ? "feed" : `${mine.length} feeds`}.`;
      }
    }
    return {
      key, name, group,
      schedule: describeSchedule(job.schedule, now),
      switch: switchName && readSwitch ? { name: switchName, on: readSwitch() } : null,
      lastRun, lastRunNote,
    };
  });
}

/** Everything the command center shows, from the live database. */
export async function loadCommandCenter(now: Date = new Date()): Promise<CommandCenterData> {
  let db: D1Binding | null = null;
  try {
    db = vpsAppDatabase();
  } catch {
    db = null;
  }
  // No database: every card says "could not load" (not "not recorded yet").
  const has = db ? await existingTables(db) : new Set<string>(OPTIONAL_TABLES);
  const run = <T>(label: string, work: (d: D1Binding) => Promise<T>): Promise<Loaded<T>> =>
    db ? settle(label, () => work(db as D1Binding)) : Promise.resolve(notLoaded);
  /** A card that reads an optional table: null (not recorded yet) when the table does not exist. */
  const maybe = <T>(table: string, label: string, work: (d: D1Binding) => Promise<T>): Promise<Loaded<T> | null> =>
    has.has(table) ? run(label, work) : Promise.resolve(null);

  const w = weekWindows(now);
  const month = lastDays(now, 28);
  const fortnight = lastDays(now, THRESHOLDS.checkoutWithoutPaymentDays);
  const since = fortnight.from < w.lastWeek.from ? fortnight.from : w.lastWeek.from;
  const days = lastTorontoDays(now, 28);

  const [moneyRows, people, traffic, setupsPaying, saves, emails, checkouts, feeds, runs, queues, recovery, board, stripe] = await Promise.all([
    run("money", async (d) => {
      const result = await d.prepare(MONEY_ROWS_SQL).all<SubscriptionRow>();
      if (!result.success) throw new Error("query failed");
      return result.results;
    }),
    run("people", (d) => loadPeople(d, has, month.from)),
    run("traffic", (d) => loadTraffic(d, has, days, month.from)),
    run("set-ups and payments", (d) => loadSetupsAndPaying(d, since)),
    maybe("saved_rfps", "saved tenders", (d) => loadFirstSaves(d, since)),
    maybe("digest_subscribers", "email sign-ups", (d) => loadEmailSignups(d, since)),
    knownEvent(FUNNEL_EVENTS.checkout) ? maybe("site_events", "checkouts", (d) => loadCheckouts(d, since)) : Promise.resolve(null),
    maybe("feed_health", "feed health", (d) => readFeedHealth(d)),
    run("last runs", (d) => loadLastRuns(d, has)),
    run("queues", (d) => loadQueues(d, has)),
    d1Lifecycle()
      ? settle("sign-up recovery", async () => {
        const { rows, error } = await listStalledSignups(now);
        if (error) throw new Error(error);
        return rows.length;
      })
      : Promise.resolve(null),
    settle("board", async () => boardNumbers(await listAllRfpsCached(), w)),
    loadStripe(),
  ]);

  const money: Loaded<MoneyCard> = moneyRows.ok
    ? (() => {
      const summary = summarizeSubscriptions(moneyRows.value, monthlyPriceIdsFromEnv());
      return loaded({ summary, goal: goalProgress(mrrCad(summary)), daysLeft: daysLeftUntil(MRR_GOAL.by, now) });
    })()
    : notLoaded;

  const funnel: Loaded<FunnelCard> = people.ok && traffic.ok ? loaded(funnelCard(people.value, traffic.value, has, days)) : notLoaded;

  const feedRows = feeds && feeds.ok ? feeds.value : null;
  const checks: Check[] = [
    feedsCheck(feedRows, "CA", now),
    feedsCheck(feedRows, "US", now),
    ...(feedRows?.some((r) => r.country !== "CA" && r.country !== "US") ? [feedsCheck(feedRows, null, now)] : []),
    openTendersCheck(board.ok ? board.value.open.CA : null),
    signupsCheck(people.ok ? people.value.lastAt : undefined, now),
  ];
  const skippedChecks: string[] = [];
  let checkoutInput: { started: number | null; paid: number } | undefined;
  if (setupsPaying.ok && (checkouts === null || checkouts.ok)) {
    const starts = checkouts?.ok ? checkouts.value : [];
    checkoutInput = {
      // No checkout_started row at all in the window = not recorded yet, never 0.
      started: starts.length === 0 ? null
        : new Set(starts.filter((r) => !r.staff && !isTestAddress(r.email) && inWindow(r.at, fortnight)).map((r) => r.actor)).size,
      paid: real(setupsPaying.value.paying).filter((r) => inWindow(r.at, fortnight)).length,
    };
  }
  const checkout = checkoutCheck(checkoutInput);
  if (checkout) checks.push(checkout);
  else skippedChecks.push("Checkout is not checked yet: checkout starts are not recorded.");
  checks.push(emailsCheck(runs.ok ? runs.value.lastEmail : undefined, now));
  checks.push(queuesCheck(queues.ok ? queues.value : undefined, now));

  const visits = traffic.ok && traffic.value.visits ? { CA: traffic.value.visits.CA, US: traffic.value.visits.US } : null;
  const constraint = biggestConstraint({
    checks,
    funnels: funnel.ok ? funnel.value.markets : [],
    visits,
  });

  const cohort = people.ok ? real(people.value.recent) : [];
  return {
    mode: "live",
    now,
    money,
    stripe,
    week: weekSections({ w, people, setupsPaying, saves, emails, checkouts, board }),
    funnel,
    checks,
    skippedChecks,
    queues,
    recovery,
    constraint,
    automations: automationRows(now, feeds, runs, has),
    calculator: {
      payingNow: money.ok ? money.value.summary.paying : null,
      mrrNow: money.ok ? mrrCad(money.value.summary) : null,
      signupsPerWeek: people.ok ? round1(cohort.length / 4) : null,
      payRatePct: cohort.length >= THRESHOLDS.minPeopleToJudge ? round1((cohort.filter((p) => p.paid).length / cohort.length) * 100) : null,
    },
  };
}
