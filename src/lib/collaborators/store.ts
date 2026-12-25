/**
 * Project collaborators: the D1 store (deploy/vps/member-growth.sql,
 * project_collaborators). Every function takes the database, so the tests run
 * it on node:sqlite. Every read and write first checks the growth tables are
 * there (growthTablesReady): until Dev applies the SQL the feature is hidden.
 *
 * Who may do what:
 *   tag / remove on the owner side   an active member of the project's company
 *   confirm / decline an existing tag an active member of the tagged company
 *   confirm an email invitation       any active member of an active company
 *                                     (not the owner's), holding the emailed link
 *   decline an email invitation       whoever holds the emailed link
 *   remove on the collaborator side   an active member of the tagged company
 * Public pages show confirmed rows only, on public published projects, and
 * link only to approved, active, real listings.
 */
import { customerAppAuthority, UUID, type D1Binding } from "@/lib/d1/contracts";
import { growthTablesReady, NOW, recordGrowthEvent } from "@/lib/growth/member-tables";
import {
  DAILY_EMAIL_CAP, MAX_NEW_PER_ORG_PER_DAY, MAX_PER_PROJECT, RESEND_AFTER_HOURS,
  cleanCompanyName, cleanInviteEmail, cleanRole, hashInviteToken, isInviteToken, likeTerm, limitProblem,
  newInviteToken, tokenExpired, type TagProblem,
} from "./rules";

export interface Scope {
  userId: string;
  orgId: string;
}

const DAY_AGO = "strftime('%Y-%m-%dT%H:%M:%fZ','now','-1 day')";
const RESEND_AGO = `strftime('%Y-%m-%dT%H:%M:%fZ','now','-${RESEND_AFTER_HOURS} hours')`;

/** An active person in an active company. Binds (orgId, userId). */
const activeMember = (org: string) => `EXISTS (SELECT 1 FROM organization_members m JOIN users_profile u ON u.id=m.user_id
  JOIN organizations mo ON mo.id=m.organization_id
  WHERE m.organization_id=${org} AND u.id=? AND u.status='active' AND mo.status='active')`;

/** A company whose public profile may be linked and tagged. Alias given. */
const listed = (a: string) => `${a}.status='active' AND ${a}.is_demo=0 AND ${a}.profile_status='approved'
  AND ${a}.merged_into IS NULL AND ${a}.organization_type IN ('trade_company','supplier')`;

/** Same rule as publicProject in src/lib/data/projects.ts (c = case study, o = its company). */
const PUBLIC_PROJECT = `c.status='published' AND c.visibility='public' AND o.status<>'suspended' AND o.is_demo=0`;

async function ready(db: D1Binding): Promise<boolean> {
  try {
    return await growthTablesReady(db);
  } catch {
    return false;
  }
}

const isUnique = (e: unknown) => /UNIQUE|constraint/i.test(e instanceof Error ? e.message : String(e));

/* ------------------------------------------------------------------ search */

export interface BusinessHit {
  id: string;
  name: string;
  slug: string;
  city: string | null;
  province: string | null;
}

/** Listed companies whose name contains `q`, not your own and none you belong to. */
export async function searchBusinesses(db: D1Binding, scope: Scope, q: string, limit = 8): Promise<BusinessHit[]> {
  if (!(await ready(db))) return [];
  const { results } = await db.prepare(`SELECT o.id,o.name,o.slug,o.city,o.province FROM organizations o
      WHERE ${listed("o")} AND o.name LIKE ? ESCAPE '\\' AND o.id<>?
        AND NOT EXISTS (SELECT 1 FROM organization_members x WHERE x.organization_id=o.id AND x.user_id=?)
        AND ${activeMember("?")} AND ${customerAppAuthority}
      ORDER BY o.name LIMIT ?`)
    .bind(likeTerm(q), scope.orgId, scope.userId, scope.orgId, scope.userId, Math.min(Math.max(limit, 1), 20))
    .all<BusinessHit>();
  return results;
}

/* ------------------------------------------------------------------ owner side */

export interface OwnProject {
  id: string;
  title: string;
  slug: string;
  status: string;
  visibility: string;
}

export interface CollaboratorRow {
  id: string;
  caseStudyId: string;
  orgId: string | null;
  orgName: string | null;
  orgSlug: string | null;
  inviteName: string | null;
  inviteEmail: string | null;
  role: string;
  status: "pending" | "confirmed" | "declined" | "removed";
  notifiedAt: string | null;
  createdAt: string;
  /** Pending, and not emailed in the last RESEND_AFTER_HOURS. */
  canResend: boolean;
}

interface RawRow {
  id: string;
  case_study_id: string;
  collaborator_org_id: string | null;
  org_name: string | null;
  org_slug: string | null;
  org_listed: number | null;
  invite_name: string | null;
  invite_email: string | null;
  role: string;
  status: CollaboratorRow["status"];
  notified_at: string | null;
  created_at: string;
  can_resend: number;
}

const toRow = (r: RawRow): CollaboratorRow => ({
  id: r.id,
  caseStudyId: r.case_study_id,
  orgId: r.collaborator_org_id,
  orgName: r.org_name,
  orgSlug: r.org_listed ? r.org_slug : null,
  inviteName: r.invite_name,
  inviteEmail: r.invite_email,
  role: r.role,
  status: r.status,
  notifiedAt: r.notified_at,
  createdAt: r.created_at,
  canResend: r.can_resend === 1,
});

const ROW_SELECT = `SELECT pc.id,pc.case_study_id,pc.collaborator_org_id,t.name AS org_name,t.slug AS org_slug,
    (CASE WHEN t.id IS NOT NULL AND ${listed("t")} THEN 1 ELSE 0 END) AS org_listed,
    pc.invite_name,pc.invite_email,pc.role,pc.status,pc.notified_at,pc.created_at,
    (pc.status='pending' AND (pc.notified_at IS NULL OR pc.notified_at<${RESEND_AGO})) AS can_resend
  FROM project_collaborators pc LEFT JOIN organizations t ON t.id=pc.collaborator_org_id`;

/** One of your company's projects with everyone tagged on it (removed ones left out). Null when not yours. */
export async function ownProjectCollaborators(
  db: D1Binding,
  scope: Scope,
  caseStudyId: string,
): Promise<{ project: OwnProject; collaborators: CollaboratorRow[] } | null> {
  if (!UUID.test(caseStudyId) || !(await ready(db))) return null;
  const project = await db.prepare(`SELECT c.id,c.title,c.slug,c.status,c.visibility FROM case_studies c
      WHERE c.id=? AND c.organization_id=? AND ${activeMember("c.organization_id")} AND ${customerAppAuthority}`)
    .bind(caseStudyId, scope.orgId, scope.userId).first<OwnProject>();
  if (!project) return null;
  const { results } = await db.prepare(`${ROW_SELECT} WHERE pc.case_study_id=? AND pc.owner_org_id=? AND pc.status<>'removed'
      ORDER BY pc.created_at`).bind(caseStudyId, scope.orgId).all<RawRow>();
  return { project, collaborators: results.map(toRow) };
}

export type TagInput =
  | { caseStudyId: string; role: unknown; orgId: string }
  | { caseStudyId: string; role: unknown; email: unknown; name: unknown };

export type TagResult = { ok: true; id: string } | { ok: false; problem: TagProblem };

/**
 * Tag a business on one of your projects (status pending). No email here:
 * notifyCollaborator sends it, within the site's daily email cap.
 */
export async function tagCollaborator(db: D1Binding, scope: Scope, input: TagInput): Promise<TagResult> {
  if (!(await ready(db))) return { ok: false, problem: "unavailable" };
  const role = cleanRole(input.role);
  if (!UUID.test(input.caseStudyId) || !role) return { ok: false, problem: "invalid" };
  const existing = "orgId" in input;
  const orgId = existing ? input.orgId : null;
  const email = existing ? null : cleanInviteEmail(input.email);
  const name = existing ? null : cleanCompanyName(input.name);
  if (existing ? !UUID.test(orgId ?? "") : !email || !name) return { ok: false, problem: "invalid" };

  const project = await db.prepare(`SELECT c.status FROM case_studies c
      WHERE c.id=? AND c.organization_id=? AND ${activeMember("c.organization_id")} AND ${customerAppAuthority}`)
    .bind(input.caseStudyId, scope.orgId, scope.userId).first<{ status: string }>();
  if (!project) return { ok: false, problem: "not_found" };
  if (project.status === "archived" || project.status === "rejected") return { ok: false, problem: "closed" };

  if (orgId) {
    if (orgId === scope.orgId) return { ok: false, problem: "own_org" };
    const target = await db.prepare(`SELECT o.id,
        EXISTS (SELECT 1 FROM organization_members x WHERE x.organization_id=o.id AND x.user_id=?) AS mine
        FROM organizations o WHERE o.id=? AND ${listed("o")}`).bind(scope.userId, orgId).first<{ id: string; mine: number }>();
    if (!target) return { ok: false, problem: "target_unavailable" };
    if (target.mine) return { ok: false, problem: "member_of_target" };
  } else {
    const me = await db.prepare("SELECT email FROM users_profile WHERE id=?").bind(scope.userId).first<{ email: string }>();
    if (me?.email && me.email.trim().toLowerCase() === email) return { ok: false, problem: "own_org" };
  }

  const counts = await db.prepare(`SELECT
      (SELECT count(*) FROM project_collaborators WHERE case_study_id=? AND status IN ('pending','confirmed')) AS on_project,
      (SELECT count(*) FROM project_collaborators WHERE owner_org_id=? AND created_at>=${DAY_AGO}) AS new_today,
      (SELECT count(*) FROM project_collaborators WHERE case_study_id=? AND status IN ('pending','confirmed')
        AND ((? IS NOT NULL AND collaborator_org_id=?) OR (? IS NOT NULL AND collaborator_org_id IS NULL AND invite_email=?))) AS dupes`)
    .bind(input.caseStudyId, scope.orgId, input.caseStudyId, orgId, orgId, email, email)
    .first<{ on_project: number; new_today: number; dupes: number }>();
  if (Number(counts?.dupes ?? 0) > 0) return { ok: false, problem: "duplicate" };
  const limit = limitProblem({ onProject: Number(counts?.on_project ?? 0), newToday: Number(counts?.new_today ?? 0) });
  if (limit) return { ok: false, problem: limit };

  const id = crypto.randomUUID();
  try {
    // The guards again, in the write itself, so two quick clicks can't pass the limits together.
    const result = await db.prepare(`INSERT INTO project_collaborators(id,case_study_id,owner_org_id,collaborator_org_id,invite_name,invite_email,role,created_by)
        SELECT ?,c.id,c.organization_id,?,?,?,?,? FROM case_studies c
        WHERE c.id=? AND c.organization_id=? AND c.status NOT IN ('archived','rejected')
          AND ${activeMember("c.organization_id")} AND ${customerAppAuthority}
          AND (SELECT count(*) FROM project_collaborators WHERE case_study_id=c.id AND status IN ('pending','confirmed'))<?
          AND (SELECT count(*) FROM project_collaborators WHERE owner_org_id=c.organization_id AND created_at>=${DAY_AGO})<?`)
      .bind(id, orgId, name, email, role, scope.userId, input.caseStudyId, scope.orgId, scope.userId, MAX_PER_PROJECT, MAX_NEW_PER_ORG_PER_DAY)
      .run();
    if (Number(result.meta.changes ?? 0) !== 1) return { ok: false, problem: "unavailable" };
  } catch (e) {
    return { ok: false, problem: isUnique(e) ? "duplicate" : "unavailable" };
  }
  await recordGrowthEvent({ kind: "collaborator_invited", userId: scope.userId, organizationId: scope.orgId, detail: orgId ? "existing" : "email" }, db);
  return { ok: true, id };
}

/** Take a tag off, from either side. Pending ones are cancelled the same way. */
export async function removeCollaborator(db: D1Binding, scope: Scope, id: string): Promise<boolean> {
  if (!UUID.test(id) || !(await ready(db))) return false;
  const result = await db.prepare(`UPDATE project_collaborators SET status='removed',responded_by=?,responded_at=${NOW}
      WHERE id=? AND status IN ('pending','confirmed') AND (owner_org_id=? OR collaborator_org_id=?)
        AND ${activeMember("?")} AND ${customerAppAuthority}`)
    .bind(scope.userId, id, scope.orgId, scope.orgId, scope.orgId, scope.userId).run();
  return Number(result.meta.changes ?? 0) === 1;
}

/* ------------------------------------------------------------------ the tagged side */

export type Answer = "confirm" | "decline";
export type AnswerResult = "confirmed" | "declined" | "not_found" | "expired" | "answered" | "not_allowed" | "duplicate" | "unavailable";

export interface Actor {
  userId: string;
  orgId: string | null;
}

interface PendingRow {
  id: string;
  owner_org_id: string;
  collaborator_org_id: string | null;
  status: string;
  notified_at: string | null;
}

/**
 * Confirm or decline. `via` is the emailed token, or the row id from the
 * dashboard (existing companies only: email invitations need the link).
 * A signed-out person (actor null) can only decline an email invitation.
 */
export async function answerInvitation(
  db: D1Binding,
  actor: Actor | null,
  via: { token: string } | { id: string },
  answer: Answer,
  now = Date.now(),
): Promise<AnswerResult> {
  if (!(await ready(db))) return "unavailable";
  const byToken = "token" in via;
  if (byToken ? !isInviteToken(via.token) : !UUID.test(via.id)) return "not_found";
  const row = await db.prepare(`SELECT id,owner_org_id,collaborator_org_id,status,notified_at FROM project_collaborators
      WHERE ${byToken ? "token_hash" : "id"}=? AND ${customerAppAuthority}`)
    .bind(byToken ? hashInviteToken(via.token) : via.id).first<PendingRow>();
  if (!row) return "not_found";
  if (row.status !== "pending") return "answered";
  if (byToken && tokenExpired(row.notified_at, now)) return "expired";

  let orgForConfirm: string | null = null;
  if (row.collaborator_org_id) {
    // A tag of an existing company: one of its members answers.
    if (!actor || actor.orgId !== row.collaborator_org_id) return "not_allowed";
    const ok = await db.prepare(`SELECT 1 AS ok WHERE ${activeMember("?")}`).bind(row.collaborator_org_id, actor.userId).first();
    if (!ok) return "not_allowed";
    orgForConfirm = row.collaborator_org_id;
  } else {
    if (!byToken) return "not_allowed";
    if (answer === "confirm") {
      if (!actor?.orgId || actor.orgId === row.owner_org_id) return "not_allowed";
      const ok = await db.prepare(`SELECT 1 AS ok WHERE ${activeMember("?")}
          AND NOT EXISTS (SELECT 1 FROM organization_members x WHERE x.organization_id=? AND x.user_id=?)`)
        .bind(actor.orgId, actor.userId, row.owner_org_id, actor.userId).first();
      if (!ok) return "not_allowed";
      orgForConfirm = actor.orgId;
    }
  }

  try {
    const result = answer === "confirm"
      ? await db.prepare(`UPDATE project_collaborators SET status='confirmed',collaborator_org_id=?,responded_by=?,responded_at=${NOW}
          WHERE id=? AND status='pending' AND (collaborator_org_id IS NULL OR collaborator_org_id=?) AND ? <> owner_org_id
            AND ${customerAppAuthority}`)
        .bind(orgForConfirm, actor?.userId ?? null, row.id, orgForConfirm, orgForConfirm).run()
      : await db.prepare(`UPDATE project_collaborators SET status='declined',responded_by=?,responded_at=${NOW}
          WHERE id=? AND status='pending' AND ${customerAppAuthority}`)
        .bind(actor?.userId ?? null, row.id).run();
    if (Number(result.meta.changes ?? 0) !== 1) return "answered";
  } catch (e) {
    return isUnique(e) ? "duplicate" : "unavailable";
  }
  if (answer === "confirm") {
    await recordGrowthEvent({ kind: "collaborator_confirmed", userId: actor?.userId ?? null, organizationId: orgForConfirm }, db);
    return "confirmed";
  }
  return "declined";
}

export interface InvitationView {
  state: "open" | "expired" | "answered" | "missing";
  id: string | null;
  kind: "existing" | "email";
  status: string | null;
  projectTitle: string | null;
  projectSlug: string | null;
  projectPublic: boolean;
  ownerOrgId: string | null;
  ownerName: string | null;
  ownerSlug: string | null;
  role: string | null;
  targetOrgId: string | null;
  targetName: string | null;
  inviteName: string | null;
  createdBy: string | null;
}

const MISSING: InvitationView = {
  state: "missing", id: null, kind: "email", status: null, projectTitle: null, projectSlug: null, projectPublic: false,
  ownerOrgId: null, ownerName: null, ownerSlug: null, role: null, targetOrgId: null, targetName: null, inviteName: null, createdBy: null,
};

/** What /collaborations/<token> shows. The invite email address is never part of it. */
export async function invitationByToken(db: D1Binding, token: string, now = Date.now()): Promise<InvitationView> {
  if (!isInviteToken(token) || !(await ready(db))) return MISSING;
  const r = await db.prepare(`SELECT pc.id,pc.status,pc.role,pc.notified_at,pc.collaborator_org_id,pc.invite_name,pc.created_by,
      pc.owner_org_id,(pc.invite_email IS NULL) AS is_existing,c.title,c.slug,(CASE WHEN ${PUBLIC_PROJECT} THEN 1 ELSE 0 END) AS is_public,
      o.name AS owner_name,(CASE WHEN ${listed("o")} THEN o.slug END) AS owner_slug,t.name AS target_name
      FROM project_collaborators pc JOIN case_studies c ON c.id=pc.case_study_id
      JOIN organizations o ON o.id=pc.owner_org_id LEFT JOIN organizations t ON t.id=pc.collaborator_org_id
      WHERE pc.token_hash=? AND ${customerAppAuthority}`)
    .bind(hashInviteToken(token))
    .first<{ id: string; status: string; role: string; notified_at: string | null; collaborator_org_id: string | null; invite_name: string | null;
      created_by: string | null; owner_org_id: string; is_existing: number; title: string; slug: string; is_public: number; owner_name: string; owner_slug: string | null; target_name: string | null }>();
  if (!r) return MISSING;
  const state = r.status !== "pending" ? "answered" : tokenExpired(r.notified_at, now) ? "expired" : "open";
  return {
    state, id: r.id, kind: r.is_existing ? "existing" : "email",
    status: r.status, projectTitle: r.title, projectSlug: r.slug, projectPublic: r.is_public === 1,
    ownerOrgId: r.owner_org_id, ownerName: r.owner_name, ownerSlug: r.owner_slug, role: r.role,
    targetOrgId: r.collaborator_org_id, targetName: r.target_name, inviteName: r.invite_name, createdBy: r.created_by,
  };
}

/* ------------------------------------------------------------------ dashboard */

export interface OrgCollaborations {
  /** Other companies tagged yours and are waiting for your answer. */
  waiting: (CollaboratorRow & { projectTitle: string; ownerName: string })[];
  /** Companies you tagged on your projects (not removed). */
  tagged: (CollaboratorRow & { projectTitle: string })[];
  /** Projects of other companies you confirmed you worked on. */
  workedOn: (CollaboratorRow & { projectTitle: string; ownerName: string; ownerSlug: string | null })[];
}

const EMPTY: OrgCollaborations = { waiting: [], tagged: [], workedOn: [] };

export async function orgCollaborations(db: D1Binding, scope: Scope): Promise<OrgCollaborations> {
  if (!(await ready(db))) return EMPTY;
  const member = await db.prepare(`SELECT 1 AS ok WHERE ${activeMember("?")} AND ${customerAppAuthority}`)
    .bind(scope.orgId, scope.userId).first();
  if (!member) return EMPTY;
  const withProject = `${ROW_SELECT.replace("FROM project_collaborators pc", `,c.title AS project_title,o.name AS owner_name,
      (CASE WHEN ${listed("o")} THEN o.slug END) AS owner_slug
    FROM project_collaborators pc JOIN case_studies c ON c.id=pc.case_study_id JOIN organizations o ON o.id=pc.owner_org_id`)}`;
  type Joined = RawRow & { project_title: string; owner_name: string; owner_slug: string | null };
  const [waiting, tagged, worked] = await Promise.all([
    db.prepare(`${withProject} WHERE pc.collaborator_org_id=? AND pc.status='pending' ORDER BY pc.created_at DESC LIMIT 100`).bind(scope.orgId).all<Joined>(),
    db.prepare(`${withProject} WHERE pc.owner_org_id=? AND pc.status<>'removed' ORDER BY pc.created_at DESC LIMIT 200`).bind(scope.orgId).all<Joined>(),
    db.prepare(`${withProject} WHERE pc.collaborator_org_id=? AND pc.status='confirmed' ORDER BY pc.responded_at DESC LIMIT 200`).bind(scope.orgId).all<Joined>(),
  ]);
  return {
    waiting: waiting.results.map((r) => ({ ...toRow(r), projectTitle: r.project_title, ownerName: r.owner_name })),
    tagged: tagged.results.map((r) => ({ ...toRow(r), projectTitle: r.project_title })),
    workedOn: worked.results.map((r) => ({ ...toRow(r), projectTitle: r.project_title, ownerName: r.owner_name, ownerSlug: r.owner_slug })),
  };
}

/* ------------------------------------------------------------------ email bookkeeping */

export interface Recipient {
  id: string;
  kind: "existing" | "email";
  email: string;
  projectTitle: string;
  ownerName: string;
  inviterName: string | null;
  role: string;
  /** The tagged company's name, or the name typed for an invitation. */
  targetName: string | null;
}

/** Who the email for a pending tag goes to: the tagged company's owner, or the invited address. */
export async function recipientFor(db: D1Binding, id: string): Promise<Recipient | null> {
  if (!UUID.test(id) || !(await ready(db))) return null;
  const r = await db.prepare(`SELECT pc.id,pc.collaborator_org_id,pc.role,pc.invite_name,c.title,o.name AS owner_name,
      (SELECT full_name FROM users_profile WHERE id=pc.created_by) AS inviter_name,
      t.name AS target_name,
      CASE WHEN pc.collaborator_org_id IS NULL THEN pc.invite_email ELSE
        (SELECT u.email FROM organization_members m JOIN users_profile u ON u.id=m.user_id
          WHERE m.organization_id=pc.collaborator_org_id AND u.status='active'
          ORDER BY CASE m.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END,m.created_at LIMIT 1) END AS email
      FROM project_collaborators pc JOIN case_studies c ON c.id=pc.case_study_id JOIN organizations o ON o.id=pc.owner_org_id
      LEFT JOIN organizations t ON t.id=pc.collaborator_org_id
      WHERE pc.id=? AND pc.status='pending' AND ${customerAppAuthority}
        AND NOT EXISTS (SELECT 1 FROM email_suppressions s WHERE s.email_key=lower(trim(
          CASE WHEN pc.collaborator_org_id IS NULL THEN pc.invite_email ELSE
            (SELECT u.email FROM organization_members m JOIN users_profile u ON u.id=m.user_id
              WHERE m.organization_id=pc.collaborator_org_id AND u.status='active'
              ORDER BY CASE m.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END,m.created_at LIMIT 1) END)))`)
    .bind(id)
    .first<{ id: string; collaborator_org_id: string | null; role: string; invite_name: string | null; title: string; owner_name: string;
      inviter_name: string | null; target_name: string | null; email: string | null }>();
  if (!r?.email) return null;
  return {
    id: r.id, kind: r.collaborator_org_id ? "existing" : "email", email: r.email.trim(), projectTitle: r.title,
    ownerName: r.owner_name, inviterName: r.inviter_name?.trim() || null, role: r.role, targetName: r.target_name ?? r.invite_name,
  };
}

export type ClaimResult = { ok: true; token: string } | { ok: false; reason: "cap" | "too_soon" | "not_pending" | "unavailable" };

/**
 * Reserve one email for a pending tag: a fresh link (the old one stops
 * working) and notified_at = now, but only while the site is under
 * DAILY_EMAIL_CAP for 24 hours and this tag was not emailed in the last day.
 * Claimed before sending, so a failed send still counts.
 */
export async function claimNotification(db: D1Binding, id: string, random?: (n: number) => Buffer): Promise<ClaimResult> {
  if (!UUID.test(id) || !(await ready(db))) return { ok: false, reason: "unavailable" };
  const token = newInviteToken(random);
  const result = await db.prepare(`UPDATE project_collaborators SET token_hash=?,notified_at=${NOW}
      WHERE id=? AND status='pending' AND (notified_at IS NULL OR notified_at<${RESEND_AGO})
        AND (SELECT count(*) FROM project_collaborators WHERE notified_at>=${DAY_AGO})<? AND ${customerAppAuthority}`)
    .bind(hashInviteToken(token), id, DAILY_EMAIL_CAP).run();
  if (Number(result.meta.changes ?? 0) === 1) return { ok: true, token };
  const why = await db.prepare(`SELECT status,(notified_at IS NOT NULL AND notified_at>=${RESEND_AGO}) AS recent,
      (SELECT count(*) FROM project_collaborators WHERE notified_at>=${DAY_AGO}) AS today
      FROM project_collaborators WHERE id=?`).bind(id).first<{ status: string; recent: number; today: number }>();
  if (!why || why.status !== "pending") return { ok: false, reason: "not_pending" };
  if (why.recent) return { ok: false, reason: "too_soon" };
  return { ok: false, reason: Number(why.today) >= DAILY_EMAIL_CAP ? "cap" : "unavailable" };
}

/** A rejected address goes on the do-not-contact list, like the other senders do. */
export async function suppressBounce(db: D1Binding, email: string): Promise<void> {
  try {
    await db.prepare(`INSERT INTO email_suppressions(email_key,reason,detail) SELECT lower(trim(?)),'bounce','Hostinger SMTP rejected a collaborator email'
        WHERE ${customerAppAuthority} ON CONFLICT(email_key) DO NOTHING`).bind(email).run();
  } catch {
    // Best effort.
  }
}

/** The unsubscribe link's write: this tag's address on the do-not-contact list. */
export async function suppressForCollaborator(db: D1Binding, id: string): Promise<boolean> {
  if (!UUID.test(id) || !(await ready(db))) return false;
  const r = await recipientEmailAny(db, id);
  if (!r) return false;
  const result = await db.prepare(`INSERT INTO email_suppressions(email_key,reason,detail) SELECT lower(trim(?)),'unsubscribe','collaborator emails'
      WHERE ${customerAppAuthority} ON CONFLICT(email_key) DO UPDATE SET email_key=excluded.email_key`).bind(r).run();
  return Number(result.meta.changes ?? 0) >= 1;
}

/** The address a tag was (or would be) emailed at, whatever its status. */
async function recipientEmailAny(db: D1Binding, id: string): Promise<string | null> {
  const r = await db.prepare(`SELECT CASE WHEN pc.invite_email IS NOT NULL THEN pc.invite_email ELSE
      (SELECT u.email FROM organization_members m JOIN users_profile u ON u.id=m.user_id
        WHERE m.organization_id=pc.collaborator_org_id ORDER BY CASE m.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END,m.created_at LIMIT 1) END AS email
      FROM project_collaborators pc WHERE pc.id=?`).bind(id).first<{ email: string | null }>();
  return r?.email ?? null;
}

/* ------------------------------------------------------------------ public profile */

export interface PublicCollaboration {
  projectSlug: string;
  projectTitle: string;
  /** The other company: the collaborator on your project, or the owner of theirs. */
  orgName: string;
  orgSlug: string | null;
  role: string;
}

/** Confirmed collaborations for a company's public profile. Empty before the SQL, or on any error. */
export async function publicCollaborations(db: D1Binding, orgId: string): Promise<{ onOwn: PublicCollaboration[]; workedOn: PublicCollaboration[] }> {
  const none = { onOwn: [], workedOn: [] };
  if (!UUID.test(orgId) || !(await ready(db))) return none;
  try {
    const [own, worked] = await Promise.all([
      db.prepare(`SELECT c.slug AS project_slug,c.title AS project_title,t.name AS org_name,t.slug AS org_slug,pc.role
          FROM project_collaborators pc JOIN case_studies c ON c.id=pc.case_study_id
          JOIN organizations o ON o.id=c.organization_id JOIN organizations t ON t.id=pc.collaborator_org_id
          WHERE pc.owner_org_id=? AND c.organization_id=pc.owner_org_id AND pc.status='confirmed'
            AND ${PUBLIC_PROJECT} AND ${listed("t")} AND ${customerAppAuthority}
          ORDER BY c.published_at DESC,t.name LIMIT 60`).bind(orgId)
        .all<{ project_slug: string; project_title: string; org_name: string; org_slug: string; role: string }>(),
      db.prepare(`SELECT c.slug AS project_slug,c.title AS project_title,o.name AS org_name,o.slug AS org_slug,pc.role
          FROM project_collaborators pc JOIN case_studies c ON c.id=pc.case_study_id
          JOIN organizations o ON o.id=c.organization_id
          WHERE pc.collaborator_org_id=? AND c.organization_id=pc.owner_org_id AND pc.status='confirmed'
            AND ${PUBLIC_PROJECT} AND ${listed("o")} AND ${customerAppAuthority}
          ORDER BY c.published_at DESC LIMIT 30`).bind(orgId)
        .all<{ project_slug: string; project_title: string; org_name: string; org_slug: string; role: string }>(),
    ]);
    const map = (r: { project_slug: string; project_title: string; org_name: string; org_slug: string; role: string }) => ({
      projectSlug: r.project_slug, projectTitle: r.project_title, orgName: r.org_name, orgSlug: r.org_slug, role: r.role,
    });
    return { onOwn: own.results.map(map), workedOn: worked.results.map(map) };
  } catch {
    return none;
  }
}
