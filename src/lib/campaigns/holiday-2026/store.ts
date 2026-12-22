/**
 * The holiday campaign on the live D1 database: the audience (with every
 * exclusion reason), the guarded batch sender, open and click tracking, and
 * the results. Nothing here runs by itself: the admin page calls it, and the
 * bulk send needs a typed confirmation (and HOLIDAY_2026_SEND not set to off).
 *
 * No duplicate sends: each person's row is written as 'sending' BEFORE the
 * email goes out (primary key campaign + user), so a double click, a retry
 * or two admins at once can never email anyone twice.
 */
import { customerAppAuthority, type D1Binding } from "@/lib/d1/contracts";
import { inList, readD1, readD1ByIds } from "@/lib/lifecycle/d1";
import { growthTablesReady, NOW, recordGrowthEvent } from "@/lib/growth/member-tables";
import { isPaidStatus } from "@/lib/access/access";
import type { ListingFields } from "@/lib/organizations/listing-steps";
import { listingPercent, CAMPAIGN, dailyCap, exclusionFor, planFor, snapshotFor, type Candidate, type ConsentMode, type TaskKey, type Variant } from "./rules";
import { directLink, renderHolidayEmail, type RenderedEmail } from "./email";

export interface CampaignDb {
  app: D1Binding;
  auth: D1Binding | null;
}

interface AppRow {
  id: string; email: string; full_name: string | null; primary_role: string; status: string; onboarding_completed: number;
  org_id: string | null; org_name: string | null; organization_type: string | null; slug: string | null; is_demo: number | null;
  org_status: string | null; profile_status: string | null;
  logo_url: string | null; short_description: string | null; full_description: string | null; website: string | null; phone: string | null;
  city: string | null; province: string | null; country: string | null; insurance_status: string | null; wsib_status: string | null;
  employee_count_range: string | null;
  sub_status: string | null; suppression: string | null; digest_status: string | null;
  lifecycle_emails: number; channel_email: number; new_rfps: string | null; marketing: number;
  photo_projects: number; badge_seen: number; send_status: Candidate["sendStatus"];
}

/** growth=false: the send log and growth counters don't exist yet, so read the audience without them. */
function audienceSql(growth: boolean) {
  return `SELECT u.id,u.email,u.full_name,u.primary_role,u.status,u.onboarding_completed,
    o.id AS org_id,o.name AS org_name,o.organization_type,o.slug,o.is_demo,o.status AS org_status,o.profile_status,
    o.logo_url,o.short_description,o.full_description,o.website,o.phone,o.city,o.province,o.country,
    o.insurance_status,o.wsib_status,o.employee_count_range,
    (SELECT s.status FROM subscriptions s WHERE s.organization_id=o.id) AS sub_status,
    (SELECT e.reason FROM email_suppressions e WHERE e.email_key=lower(trim(u.email))) AS suppression,
    (SELECT d.status FROM digest_subscribers d WHERE d.email_key=lower(trim(u.email)) ORDER BY d.updated_at DESC LIMIT 1) AS digest_status,
    coalesce(n.lifecycle_emails,1) AS lifecycle_emails,coalesce(n.channel_email,1) AS channel_email,coalesce(n.new_rfps,'daily') AS new_rfps,
    EXISTS(SELECT 1 FROM email_consents c WHERE c.user_id=u.id AND c.scope='marketing') AS marketing,
    (SELECT count(*) FROM case_studies cs WHERE cs.organization_id=o.id AND cs.status IN ('draft','pending_review','published')
      AND json_valid(cs.photos) AND json_array_length(cs.photos)>0) AS photo_projects,
    (EXISTS(SELECT 1 FROM badge_hits b WHERE b.slug=o.slug AND b.kind='listed')
      ${growth ? "OR EXISTS(SELECT 1 FROM member_growth_events g WHERE g.organization_id=o.id AND g.kind='badge_claim')" : ""}) AS badge_seen,
    ${growth ? "(SELECT x.status FROM email_campaign_sends x WHERE x.campaign=? AND x.user_id=u.id)" : "NULL"} AS send_status
  FROM users_profile u
  LEFT JOIN notification_preferences n ON n.user_id=u.id
  LEFT JOIN organization_members m ON m.id=(SELECT m2.id FROM organization_members m2 WHERE m2.user_id=u.id ORDER BY m2.created_at LIMIT 1)
  LEFT JOIN organizations o ON o.id=m.organization_id`;
}

function toCandidate(r: AppRow, auth: Map<string, { verified: boolean; banned: boolean }> | null): Candidate {
  const a = auth ? auth.get(r.id) : undefined;
  return {
    userId: r.id, email: r.email, fullName: r.full_name, role: r.primary_role, status: r.status,
    onboardingCompleted: Number(r.onboarding_completed) === 1,
    // Missing from the auth database = no confirmed address. Auth not read at all = unknown.
    emailVerified: auth ? Boolean(a?.verified) : null,
    banned: Boolean(a?.banned),
    orgId: r.org_id, orgName: r.org_name, orgType: r.organization_type, orgSlug: r.slug, orgDemo: Number(r.is_demo) === 1,
    orgStatus: r.org_status, profileStatus: r.profile_status,
    logo_url: r.logo_url, short_description: r.short_description, full_description: r.full_description, website: r.website,
    phone: r.phone, city: r.city, province: r.province, country: r.country, insurance_status: r.insurance_status,
    wsib_status: r.wsib_status, employee_count_range: r.employee_count_range,
    subStatus: r.sub_status, suppression: r.suppression, digestStatus: r.digest_status,
    lifecycleEmails: Number(r.lifecycle_emails) === 1, channelEmail: Number(r.channel_email) === 1, newRfps: r.new_rfps,
    marketingConsent: Number(r.marketing) === 1, photoProjects: Number(r.photo_projects) || 0, badgeSeen: Number(r.badge_seen) === 1,
    sendStatus: r.send_status ?? null,
  };
}

/** Everyone with an account, with what the rules need. Auth facts (confirmed address, ban) come from the auth database. */
export async function loadCandidates(db: CampaignDb): Promise<{ candidates: Candidate[]; growth: boolean; authRead: boolean }> {
  const growth = await growthTablesReady(db.app).catch(() => false);
  const rows = await readD1<AppRow>(db.app, audienceSql(growth), ...(growth ? [CAMPAIGN] : []));
  let auth: Map<string, { verified: boolean; banned: boolean }> | null = null;
  if (db.auth && rows.length) {
    try {
      const authRows = await readD1ByIds<{ id: string; verified: number; banned: number }>(db.auth, rows.map((r) => r.id),
        `SELECT id,emailVerified AS verified,
           CASE WHEN banned=1 AND (banExpires IS NULL OR julianday(banExpires)>julianday('now')) THEN 1 ELSE 0 END AS banned
         FROM user WHERE id ${inList}`);
      auth = new Map(authRows.map((r) => [r.id, { verified: Number(r.verified) === 1, banned: Number(r.banned) === 1 }]));
    } catch {
      auth = null;
    }
  }
  return { candidates: rows.map((r) => toCandidate(r, auth)), growth, authRead: auth !== null };
}

const VARIANT_ORDER: Record<Variant, number> = { business: 0, pm: 1, other: 2 };

/** Who is next in line: eligible people, businesses first, then property managers, then everyone else. */
export function sendQueue(candidates: Candidate[], mode: ConsentMode): Candidate[] {
  return candidates
    .filter((c) => !exclusionFor(c, mode))
    .sort((a, b) => VARIANT_ORDER[planFor(a).variant] - VARIANT_ORDER[planFor(b).variant] || a.userId.localeCompare(b.userId));
}

/* ------------------------------------------------------------------ links */

const REF_RE = /^[A-Za-z0-9_-]{22}$/;

export function newSendRef(random: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n))): string {
  return Buffer.from(random(16)).toString("base64url").slice(0, 22);
}

export function isSendRef(v: unknown): v is string {
  return typeof v === "string" && REF_RE.test(v);
}

export function trackedLink(base: string, ref: string, key: TaskKey): string {
  return `${base.replace(/\/$/, "")}/api/campaign/c/${ref}/${key}`;
}

export function openPixelUrl(base: string, ref: string): string {
  return `${base.replace(/\/$/, "")}/api/campaign/o/${ref}`;
}

/** Where a task button lands. The refer page differs for property managers. */
export function taskPath(key: TaskKey, variant: Variant | null): string | null {
  switch (key) {
    case "profile": return variant === "business" ? "/dashboard/company/finish" : "/onboarding";
    case "photos": return "/dashboard/projects/new";
    case "badge": return "/dashboard/badge";
    case "refer": return variant === "pm" ? "/pm-dashboard/refer" : "/dashboard/refer";
    case "collaborators": return "/dashboard/collaborators";
    case "post": return "/pm-dashboard/rfps/new";
    default: return null;
  }
}

const TASK_KEYS: readonly TaskKey[] = ["profile", "photos", "badge", "refer", "collaborators", "post"];
export function isTaskKey(v: unknown): v is TaskKey {
  return typeof v === "string" && (TASK_KEYS as readonly string[]).includes(v);
}

/* ------------------------------------------------------------------ sending */

export interface Sender {
  (p: { to: string; subject: string; text: string; html: string; unsubscribeUrl: string }): Promise<{ ok: boolean; invalidRecipient?: boolean }>;
}

export interface BatchResult {
  attempted: number;
  sent: number;
  failed: number;
  skipped: number;
  capLeft: number;
  stoppedReason: string | null;
}

/** Sends (sent, failed or still sending) in the last 24 hours: what counts against the daily cap. */
export async function sentLast24h(app: D1Binding, now = Date.now()): Promise<number> {
  const row = await app.prepare("SELECT count(*) AS n FROM email_campaign_sends WHERE campaign=? AND sent_at>=?")
    .bind(CAMPAIGN, new Date(now - 86_400_000).toISOString()).first<{ n: number }>();
  return Number(row?.n ?? 0);
}

/**
 * Send to the next people in line, at most `limit` and never past the daily
 * cap. Each person: claim the row ('sending'), re-check the address is still
 * confirmed and not suppressed, send, then mark sent or failed. A rejected
 * address is suppressed so nothing goes to it again.
 */
export async function sendBatch(opts: {
  db: CampaignDb;
  limit: number;
  mode: ConsentMode;
  base: string;
  unsubscribeFor: (userId: string) => string | null;
  send: Sender;
  gapMs?: number;
  now?: () => number;
  random?: (n: number) => Uint8Array;
}): Promise<BatchResult> {
  const { db, base } = opts;
  const now = opts.now ?? Date.now;
  const result: BatchResult = { attempted: 0, sent: 0, failed: 0, skipped: 0, capLeft: 0, stoppedReason: null };
  if (!(await growthTablesReady(db.app))) return { ...result, stoppedReason: "tables_missing" };
  if (!db.auth) return { ...result, stoppedReason: "auth_unavailable" };
  const capLeft = Math.max(0, dailyCap() - (await sentLast24h(db.app, now())));
  const limit = Math.min(Math.max(0, Math.trunc(opts.limit)), capLeft);
  result.capLeft = capLeft;
  if (limit === 0) return { ...result, stoppedReason: capLeft === 0 ? "daily_cap" : "nothing_requested" };

  const { candidates, authRead } = await loadCandidates(db);
  if (!authRead) return { ...result, stoppedReason: "auth_unavailable" };
  const queue = sendQueue(candidates, opts.mode);
  for (const c of queue) {
    if (result.attempted >= limit) break;
    const unsubscribeUrl = opts.unsubscribeFor(c.userId);
    if (!unsubscribeUrl) return { ...result, stoppedReason: "unsubscribe_unavailable" };
    const plan = planFor(c);
    const ref = newSendRef(opts.random);
    const claimed = await db.app.prepare(`INSERT INTO email_campaign_sends(campaign,user_id,organization_id,email,ref,status,snapshot,sent_at)
        SELECT ?,u.id,(SELECT id FROM organizations WHERE id=?),u.email,?,'sending',?,?
        FROM users_profile u
        WHERE u.id=? AND u.email=? AND u.status='active'
          AND NOT EXISTS(SELECT 1 FROM email_suppressions e WHERE e.email_key=lower(trim(u.email)))
          AND ${customerAppAuthority}
        ON CONFLICT(campaign,user_id) DO NOTHING`)
      .bind(CAMPAIGN, c.orgId, ref, snapshotFor(c, plan), new Date(now()).toISOString(), c.userId, c.email).run();
    if (Number(claimed.meta.changes ?? 0) !== 1) {
      result.skipped++;
      continue;
    }
    result.attempted++;
    const verified = await db.auth.prepare(`SELECT id FROM user WHERE id=? AND lower(trim(email))=? AND emailVerified=1
        AND (banned=0 OR (banned=1 AND julianday(banExpires)<=julianday('now')))`)
      .bind(c.userId, c.email.trim().toLowerCase()).first().catch(() => null);
    if (!verified) {
      await finish(db.app, c.userId, "failed", "Address not confirmed at send time");
      result.failed++;
      continue;
    }
    const email = renderHolidayEmail(plan, {
      base,
      task: (key) => trackedLink(base, ref, key),
      unsubscribe: unsubscribeUrl,
      openPixel: openPixelUrl(base, ref),
    });
    let outcome: { ok: boolean; invalidRecipient?: boolean };
    try {
      outcome = await opts.send({ to: c.email, subject: email.subject, text: email.text, html: email.html, unsubscribeUrl });
    } catch {
      outcome = { ok: false };
    }
    if (outcome.ok) {
      await finish(db.app, c.userId, "sent", null);
      result.sent++;
    } else {
      await finish(db.app, c.userId, "failed", outcome.invalidRecipient ? "Mailbox rejected the address" : "Delivery failed");
      if (outcome.invalidRecipient) {
        await db.app.prepare(`INSERT INTO email_suppressions(email_key,reason,detail) SELECT lower(trim(?)),'bounce','Hostinger SMTP rejected the recipient address (holiday-2026)'
            WHERE ${customerAppAuthority} ON CONFLICT(email_key) DO NOTHING`).bind(c.email).run().catch(() => undefined);
      }
      result.failed++;
    }
    if (opts.gapMs) await new Promise((r) => setTimeout(r, opts.gapMs));
  }
  return result;
}

async function finish(app: D1Binding, userId: string, status: "sent" | "failed", detail: string | null) {
  await app.prepare(`UPDATE email_campaign_sends SET status=?,detail=? WHERE campaign=? AND user_id=? AND status='sending' AND ${customerAppAuthority}`)
    .bind(status, detail, CAMPAIGN, userId).run();
}

/** The email as one person would get it, with direct links and no tracking (admin preview and test send). */
export function previewFor(c: Candidate, base: string): RenderedEmail {
  return renderHolidayEmail(planFor(c), { base, task: (key, path) => directLink(base, path, key), unsubscribe: null, openPixel: null });
}

/* ------------------------------------------------------------------ tracking */

export interface SendLookup {
  userId: string;
  organizationId: string | null;
  variant: Variant | null;
}

export async function sendByRef(app: D1Binding, ref: string): Promise<SendLookup | null> {
  if (!isSendRef(ref)) return null;
  const row = await app.prepare("SELECT user_id,organization_id,snapshot FROM email_campaign_sends WHERE ref=? AND campaign=?")
    .bind(ref, CAMPAIGN).first<{ user_id: string; organization_id: string | null; snapshot: string }>();
  if (!row) return null;
  let variant: Variant | null = null;
  try {
    const v = JSON.parse(row.snapshot)?.v;
    variant = v === "business" || v === "pm" || v === "other" ? v : null;
  } catch {
    variant = null;
  }
  return { userId: row.user_id, organizationId: row.organization_id, variant };
}

export async function recordOpen(app: D1Binding, ref: string): Promise<void> {
  if (!isSendRef(ref)) return;
  await app.prepare(`UPDATE email_campaign_sends SET opened_at=coalesce(opened_at,${NOW}) WHERE ref=? AND campaign=? AND ${customerAppAuthority}`)
    .bind(ref, CAMPAIGN).run();
}

/** A button press: first click (and open, since a click means it was opened), plus one counter row naming the button. */
export async function recordClick(app: D1Binding, send: SendLookup, ref: string, key: TaskKey): Promise<void> {
  await app.prepare(`UPDATE email_campaign_sends SET clicked_at=coalesce(clicked_at,${NOW}),opened_at=coalesce(opened_at,${NOW})
      WHERE ref=? AND campaign=? AND ${customerAppAuthority}`).bind(ref, CAMPAIGN).run();
  await recordGrowthEvent({ kind: "campaign_click", userId: send.userId, organizationId: send.organizationId, campaign: CAMPAIGN, detail: key }, app);
}

/* ------------------------------------------------------------------ results */

export interface CampaignResults {
  sent: number;
  failed: number;
  sending: number;
  uniqueOpens: number;
  uniqueClicks: number;
  clicksByTask: Record<string, number>;
  /** Among people sent the email, after their send time. */
  after: {
    profilesCompleted: number;
    photoProjects: number;
    badgesClaimed: number;
    referralShares: number;
    referralSignups: number;
    collaboratorsAdded: number;
    paid: number;
  };
  firstSentAt: string | null;
  lastSentAt: string | null;
}

export async function campaignResults(app: D1Binding): Promise<CampaignResults> {
  const [statusRows, opens, clicks, byTask, recipients, photos, badges, shares, signups, collabs] = await Promise.all([
    readD1<{ status: string; n: number; first: string; last: string }>(app,
      "SELECT status,count(*) AS n,min(sent_at) AS first,max(sent_at) AS last FROM email_campaign_sends WHERE campaign=? GROUP BY status", CAMPAIGN),
    app.prepare("SELECT count(*) AS n FROM email_campaign_sends WHERE campaign=? AND opened_at IS NOT NULL").bind(CAMPAIGN).first<{ n: number }>(),
    app.prepare("SELECT count(*) AS n FROM email_campaign_sends WHERE campaign=? AND clicked_at IS NOT NULL").bind(CAMPAIGN).first<{ n: number }>(),
    readD1<{ detail: string; n: number }>(app,
      "SELECT detail,count(DISTINCT user_id) AS n FROM member_growth_events WHERE kind='campaign_click' AND campaign=? GROUP BY detail", CAMPAIGN),
    readD1<{ user_id: string; snapshot: string; sub_status: string | null } & ListingFields>(app,
      `SELECT x.user_id,x.snapshot,s.status AS sub_status,o.logo_url,o.short_description,o.full_description,o.website,o.phone,o.city,
         o.province,o.country,o.insurance_status,o.wsib_status,o.employee_count_range
       FROM email_campaign_sends x LEFT JOIN organizations o ON o.id=x.organization_id
       LEFT JOIN subscriptions s ON s.organization_id=x.organization_id
       WHERE x.campaign=? AND x.status='sent'`, CAMPAIGN),
    app.prepare(`SELECT count(DISTINCT x.user_id) AS n FROM email_campaign_sends x JOIN case_studies cs ON cs.organization_id=x.organization_id
        WHERE x.campaign=? AND x.status='sent' AND cs.created_at>x.sent_at AND json_valid(cs.photos) AND json_array_length(cs.photos)>0`)
      .bind(CAMPAIGN).first<{ n: number }>(),
    app.prepare(`SELECT count(DISTINCT x.user_id) AS n FROM email_campaign_sends x JOIN member_growth_events g
        ON (g.user_id=x.user_id OR g.organization_id=x.organization_id) AND g.kind='badge_claim' AND g.created_at>x.sent_at
        WHERE x.campaign=? AND x.status='sent'`).bind(CAMPAIGN).first<{ n: number }>(),
    app.prepare(`SELECT count(DISTINCT x.user_id) AS n FROM email_campaign_sends x JOIN member_growth_events g
        ON g.user_id=x.user_id AND g.kind='referral_share' AND g.created_at>x.sent_at
        WHERE x.campaign=? AND x.status='sent'`).bind(CAMPAIGN).first<{ n: number }>(),
    app.prepare(`SELECT count(*) AS n FROM email_campaign_sends x JOIN referrals r ON r.referrer_user_id=x.user_id AND r.created_at>x.sent_at AND r.flag IS NULL
        WHERE x.campaign=? AND x.status='sent'`).bind(CAMPAIGN).first<{ n: number }>(),
    app.prepare(`SELECT count(*) AS n FROM email_campaign_sends x JOIN project_collaborators pc ON pc.created_by=x.user_id AND pc.created_at>x.sent_at
        WHERE x.campaign=? AND x.status='sent'`).bind(CAMPAIGN).first<{ n: number }>(),
  ]);
  const byStatus = Object.fromEntries(statusRows.map((r) => [r.status, Number(r.n)]));
  let profilesCompleted = 0;
  let paid = 0;
  for (const r of recipients) {
    let snap: { v?: string; pct?: number | null } = {};
    try {
      snap = JSON.parse(r.snapshot);
    } catch {
      snap = {};
    }
    if (snap.v === "business" && typeof snap.pct === "number" && snap.pct < 100 && listingPercent(r) >= 100) profilesCompleted++;
    // Paying people never get the email, so anyone paying now converted after it.
    if (isPaidStatus(r.sub_status)) paid++;
  }
  const times = statusRows.flatMap((r) => [r.first, r.last]).filter(Boolean).sort();
  return {
    sent: byStatus.sent ?? 0,
    failed: byStatus.failed ?? 0,
    sending: byStatus.sending ?? 0,
    uniqueOpens: Number(opens?.n ?? 0),
    uniqueClicks: Number(clicks?.n ?? 0),
    clicksByTask: Object.fromEntries(byTask.map((r) => [r.detail, Number(r.n)])),
    after: {
      profilesCompleted,
      photoProjects: Number(photos?.n ?? 0),
      badgesClaimed: Number(badges?.n ?? 0),
      referralShares: Number(shares?.n ?? 0),
      referralSignups: Number(signups?.n ?? 0),
      collaboratorsAdded: Number(collabs?.n ?? 0),
      paid,
    },
    firstSentAt: times[0] ?? null,
    lastSentAt: times[times.length - 1] ?? null,
  };
}
