import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { D1Binding, D1Statement } from "@/lib/d1/contracts";
import { resetGrowthTablesReady } from "@/lib/growth/member-tables";
import {
  answerInvitation, claimNotification, invitationByToken, orgCollaborations, ownProjectCollaborators, publicCollaborations,
  recipientFor, removeCollaborator, searchBusinesses, suppressForCollaborator, tagCollaborator, type Scope,
} from "@/lib/collaborators/store";
import { notifyCollaborator } from "@/lib/collaborators/email";
import { DAILY_EMAIL_CAP, MAX_NEW_PER_ORG_PER_DAY, MAX_PER_PROJECT } from "@/lib/collaborators/rules";
import { HostingerDeliveryError, type SmtpMessage } from "@/lib/email/smtp";

const u = (n: string) => `00000000-0000-4000-8000-0000000000${n}`;
const OWNER = u("a1"); // Bright Electric
const COLLEAGUE = u("a2"); // also Bright Electric
const B_OWNER = u("b1"); // Oak Joinery
const C_OWNER = u("c1"); // Pending Plumbing (not approved)
const NEW_OWNER = u("d1"); // Fresh Supply, joins through an email invitation
const A = u("f1");
const B = u("f2");
const C = u("f3");
const DEMO = u("f4");
const FRESH = u("f5");
const PROJECT = u("e1");
const ARCHIVED = u("e2");
const DRAFT = u("e3");

const owner: Scope = { userId: OWNER, orgId: A };
const bScope: Scope = { userId: B_OWNER, orgId: B };

function binding(sqlite: DatabaseSync): D1Binding {
  const prepare = (sql: string, params: (string | number | null)[] = []): D1Statement => ({
    bind: (...values) => prepare(sql, values),
    first: async <T>() => (sqlite.prepare(sql).get(...params) ?? null) as T | null,
    all: async <T>() => {
      const results = sqlite.prepare(sql).all(...params) as T[];
      return { success: true, results, meta: { changes: 0 } };
    },
    run: async () => ({ success: true, results: [], meta: { changes: Number(sqlite.prepare(sql).run(...params).changes) } }),
  });
  return {
    prepare,
    async batch<T>(statements: D1Statement[]) {
      const out = [];
      for (const statement of statements) out.push(await statement.all<T>());
      return out;
    },
  };
}

let sqlite: DatabaseSync;
let db: D1Binding;

function seed(withGrowth = true) {
  sqlite.exec(readFileSync("d1/production-staging-copy-2026-11-05.sql", "utf8"));
  sqlite.exec(readFileSync("deploy/vps/customer-app-authority.sql", "utf8"));
  sqlite.exec("INSERT INTO _customer_app_authority VALUES(1,'native-v1')");
  const people: [string, string][] = [
    [OWNER, "dana@brightelectric.ca"], [COLLEAGUE, "sam@brightelectric.ca"], [B_OWNER, "lee@oakjoinery.ca"],
    [C_OWNER, "kim@pendingplumbing.ca"], [NEW_OWNER, "ops@freshsupply.ca"],
  ];
  for (const [id, email] of people) {
    sqlite.prepare("INSERT INTO _auth_users(id) VALUES(?)").run(id);
    sqlite.prepare("INSERT INTO users_profile(id,email,primary_role,full_name) VALUES(?,?,'trade',?)").run(id, email, `Person ${id.slice(-2)}`);
  }
  const org = sqlite.prepare("INSERT INTO organizations(id,name,slug,organization_type,profile_status,is_demo) VALUES(?,?,?,?,?,?)");
  org.run(A, "Bright Electric", "bright-electric", "trade_company", "approved", 0);
  org.run(B, "Oak Joinery", "oak-joinery", "trade_company", "approved", 0);
  org.run(C, "Pending Plumbing", "pending-plumbing", "trade_company", "pending_review", 0);
  org.run(DEMO, "Demo Bright Roofing", "demo-bright-roofing", "trade_company", "approved", 1);
  org.run(FRESH, "Fresh Supply", "fresh-supply", "supplier", "approved", 0);
  const member = sqlite.prepare("INSERT INTO organization_members(id,organization_id,user_id,role) VALUES(?,?,?,?)");
  member.run("m1", A, OWNER, "owner");
  member.run("m2", A, COLLEAGUE, "member");
  member.run("m3", B, B_OWNER, "owner");
  member.run("m4", C, C_OWNER, "owner");
  const study = sqlite.prepare(`INSERT INTO case_studies(id,organization_id,title,slug,challenge,approach,outcome,status,visibility,published_at)
    VALUES(?,?,?,?,'c','a','o',?,'public',?)`);
  study.run(PROJECT, A, "Harbour Tower lobby", "harbour-tower-lobby", "published", "2026-11-01T00:00:00.000Z");
  study.run(ARCHIVED, A, "Old job", "old-job", "archived", null);
  study.run(DRAFT, A, "Draft job", "draft-job", "draft", null);
  if (withGrowth) sqlite.exec(readFileSync("deploy/vps/member-growth.sql", "utf8"));
}

const count = (sql: string, ...params: (string | number)[]) => Number((sqlite.prepare(sql).get(...params) as { n: number }).n);
const status = (id: string) => (sqlite.prepare("SELECT status FROM project_collaborators WHERE id=?").get(id) as { status: string }).status;

async function tagB(caseStudyId = PROJECT) {
  const r = await tagCollaborator(db, owner, { caseStudyId, role: "Millwork", orgId: B });
  if (!r.ok) throw new Error(r.problem);
  return r.id;
}

async function tokenFor(id: string) {
  const c = await claimNotification(db, id);
  if (!c.ok) throw new Error(c.reason);
  return c.token;
}

beforeEach(() => {
  sqlite = new DatabaseSync(":memory:");
  db = binding(sqlite);
  resetGrowthTablesReady();
});
afterEach(() => sqlite.close());

describe("project collaborators", () => {
  it("stays switched off until member-growth.sql is applied", async () => {
    seed(false);
    expect(await tagCollaborator(db, owner, { caseStudyId: PROJECT, role: "Millwork", orgId: B })).toEqual({ ok: false, problem: "unavailable" });
    expect(await publicCollaborations(db, A)).toEqual({ onOwn: [], workedOn: [] });
    expect(await searchBusinesses(db, owner, "oak")).toEqual([]);
    expect(await invitationByToken(db, "a".repeat(43))).toMatchObject({ state: "missing" });
  });

  it("tags an existing business, shows nothing until it confirms, then shows it on both profiles", async () => {
    seed();
    const id = await tagB();
    expect(status(id)).toBe("pending");
    expect(await publicCollaborations(db, A)).toEqual({ onOwn: [], workedOn: [] });
    expect(await publicCollaborations(db, B)).toEqual({ onOwn: [], workedOn: [] });

    const recipient = await recipientFor(db, id);
    expect(recipient).toMatchObject({ kind: "existing", email: "lee@oakjoinery.ca", projectTitle: "Harbour Tower lobby", role: "Millwork" });
    const token = await tokenFor(id);
    expect(sqlite.prepare("SELECT token_hash FROM project_collaborators WHERE id=?").get(id)).not.toEqual({ token_hash: token });
    expect(await invitationByToken(db, token)).toMatchObject({ state: "open", kind: "existing", ownerName: "Bright Electric", targetName: "Oak Joinery" });

    // Signed out, or signed in with another company: refused.
    expect(await answerInvitation(db, null, { token }, "confirm")).toBe("not_allowed");
    expect(await answerInvitation(db, { userId: C_OWNER, orgId: C }, { token }, "confirm")).toBe("not_allowed");
    expect(await answerInvitation(db, { userId: OWNER, orgId: B }, { token }, "confirm")).toBe("not_allowed"); // claims an org it isn't in
    expect(await answerInvitation(db, { userId: B_OWNER, orgId: B }, { token }, "confirm")).toBe("confirmed");
    expect(await answerInvitation(db, { userId: B_OWNER, orgId: B }, { token }, "decline")).toBe("answered");

    const a = await publicCollaborations(db, A);
    expect(a.onOwn).toEqual([{ projectSlug: "harbour-tower-lobby", projectTitle: "Harbour Tower lobby", orgName: "Oak Joinery", orgSlug: "oak-joinery", role: "Millwork" }]);
    const b = await publicCollaborations(db, B);
    expect(b.workedOn).toEqual([{ projectSlug: "harbour-tower-lobby", projectTitle: "Harbour Tower lobby", orgName: "Bright Electric", orgSlug: "bright-electric", role: "Millwork" }]);
    expect(count("SELECT count(*) AS n FROM member_growth_events WHERE kind='collaborator_invited' AND detail='existing'")).toBe(1);
    expect(count("SELECT count(*) AS n FROM member_growth_events WHERE kind='collaborator_confirmed' AND organization_id=?", B)).toBe(1);
  });

  it("keeps a confirmed tag off public pages while the project is not public", async () => {
    seed();
    const id = await tagB(DRAFT);
    expect(await answerInvitation(db, { userId: B_OWNER, orgId: B }, { id }, "confirm")).toBe("confirmed");
    expect(await publicCollaborations(db, A)).toEqual({ onOwn: [], workedOn: [] });
    sqlite.prepare("UPDATE case_studies SET status='published',visibility='unlisted' WHERE id=?").run(DRAFT);
    expect((await publicCollaborations(db, A)).onOwn).toHaveLength(0);
    sqlite.prepare("UPDATE case_studies SET visibility='public' WHERE id=?").run(DRAFT);
    expect((await publicCollaborations(db, A)).onOwn).toHaveLength(1);
    // The collaborator's listing stops being approved: no link to it, so it leaves the owner's profile.
    sqlite.prepare("UPDATE organizations SET profile_status='suspended' WHERE id=?").run(B);
    expect((await publicCollaborations(db, A)).onOwn).toHaveLength(0);
  });

  it("refuses other companies' projects, your own company, and unlisted targets", async () => {
    seed();
    expect(await tagCollaborator(db, bScope, { caseStudyId: PROJECT, role: "x", orgId: C })).toEqual({ ok: false, problem: "not_found" });
    expect(await tagCollaborator(db, { userId: B_OWNER, orgId: A }, { caseStudyId: PROJECT, role: "x", orgId: FRESH })).toEqual({ ok: false, problem: "not_found" });
    expect(await tagCollaborator(db, owner, { caseStudyId: PROJECT, role: "x", orgId: A })).toEqual({ ok: false, problem: "own_org" });
    expect(await tagCollaborator(db, owner, { caseStudyId: PROJECT, role: "x", orgId: C })).toEqual({ ok: false, problem: "target_unavailable" });
    expect(await tagCollaborator(db, owner, { caseStudyId: PROJECT, role: "x", orgId: DEMO })).toEqual({ ok: false, problem: "target_unavailable" });
    expect(await tagCollaborator(db, owner, { caseStudyId: ARCHIVED, role: "x", orgId: B })).toEqual({ ok: false, problem: "closed" });
    expect(await tagCollaborator(db, owner, { caseStudyId: PROJECT, role: "", orgId: B })).toEqual({ ok: false, problem: "invalid" });
    expect(await tagCollaborator(db, owner, { caseStudyId: PROJECT, role: "x", email: "dana@brightelectric.ca", name: "Me" })).toEqual({ ok: false, problem: "own_org" });
    sqlite.prepare("INSERT INTO organization_members(id,organization_id,user_id,role) VALUES('m9',?,?,'member')").run(B, OWNER);
    expect(await tagCollaborator(db, owner, { caseStudyId: PROJECT, role: "x", orgId: B })).toEqual({ ok: false, problem: "member_of_target" });
    // A suspended member can't tag even on their own company's project.
    sqlite.prepare("UPDATE users_profile SET status='suspended' WHERE id=?").run(COLLEAGUE);
    expect(await tagCollaborator(db, { userId: COLLEAGUE, orgId: A }, { caseStudyId: PROJECT, role: "x", orgId: FRESH })).toEqual({ ok: false, problem: "not_found" });
    expect(count("SELECT count(*) AS n FROM project_collaborators")).toBe(0);
  });

  it("allows one live tag per business per project, and a re-tag after a decline", async () => {
    seed();
    const id = await tagB();
    expect(await tagCollaborator(db, owner, { caseStudyId: PROJECT, role: "Again", orgId: B })).toEqual({ ok: false, problem: "duplicate" });
    // The database index holds even if the check above were skipped.
    expect(() => sqlite.prepare(`INSERT INTO project_collaborators(id,case_study_id,owner_org_id,collaborator_org_id,role)
      VALUES(?,?,?,?,'x')`).run(u("99"), PROJECT, A, B)).toThrow(/UNIQUE/);
    expect(await answerInvitation(db, { userId: B_OWNER, orgId: B }, { id }, "decline")).toBe("declined");
    expect((await tagCollaborator(db, owner, { caseStudyId: PROJECT, role: "Again", orgId: B })).ok).toBe(true);
  });

  it("caps tags per project and per company per day", async () => {
    seed();
    const fill = sqlite.prepare(`INSERT INTO project_collaborators(id,case_study_id,owner_org_id,invite_name,invite_email,role,created_at)
      VALUES(?,?,?,'X',?,'x',?)`);
    for (let i = 0; i < MAX_PER_PROJECT; i++) fill.run(u(`${10 + i}`), PROJECT, A, `p${i}@x.ca`, "2026-01-01T00:00:00.000Z");
    expect(await tagCollaborator(db, owner, { caseStudyId: PROJECT, role: "x", orgId: B })).toEqual({ ok: false, problem: "limit_project" });
    sqlite.exec("DELETE FROM project_collaborators");
    for (let i = 0; i < MAX_NEW_PER_ORG_PER_DAY; i++) fill.run(u(`${40 + i}`), DRAFT, A, `d${i}@x.ca`, new Date().toISOString());
    expect(await tagCollaborator(db, owner, { caseStudyId: PROJECT, role: "x", orgId: B })).toEqual({ ok: false, problem: "limit_daily" });
  });

  it("lets a business that has not joined confirm after it signs up, or decline without an account", async () => {
    seed();
    const r = await tagCollaborator(db, owner, { caseStudyId: PROJECT, role: "Lighting supply", email: " Ops@FreshSupply.ca ", name: "Fresh Supply" });
    expect(r.ok).toBe(true);
    const id = r.ok ? r.id : "";
    expect(await recipientFor(db, id)).toMatchObject({ kind: "email", email: "ops@freshsupply.ca", targetName: "Fresh Supply" });
    const token = await tokenFor(id);
    const view = await invitationByToken(db, token);
    expect(view).toMatchObject({ state: "open", kind: "email", createdBy: OWNER, ownerOrgId: A });
    expect(JSON.stringify(view)).not.toContain("freshsupply.ca");

    // From the dashboard (no link), or by a member of the tagging company: refused.
    expect(await answerInvitation(db, { userId: NEW_OWNER, orgId: FRESH }, { id }, "confirm")).toBe("not_allowed");
    expect(await answerInvitation(db, { userId: COLLEAGUE, orgId: A }, { token }, "confirm")).toBe("not_allowed");
    // Signed up, but no company yet.
    expect(await answerInvitation(db, { userId: NEW_OWNER, orgId: null }, { token }, "confirm")).toBe("not_allowed");
    sqlite.prepare("INSERT INTO organization_members(id,organization_id,user_id,role) VALUES('m5',?,?,'owner')").run(FRESH, NEW_OWNER);
    expect(await answerInvitation(db, { userId: NEW_OWNER, orgId: FRESH }, { token }, "confirm")).toBe("confirmed");
    expect(sqlite.prepare("SELECT collaborator_org_id,responded_by FROM project_collaborators WHERE id=?").get(id))
      .toEqual({ collaborator_org_id: FRESH, responded_by: NEW_OWNER });
    expect((await publicCollaborations(db, FRESH)).workedOn).toHaveLength(1);

    // A second invitation is declined by whoever holds the link, signed out.
    const r2 = await tagCollaborator(db, owner, { caseStudyId: PROJECT, role: "x", email: "someone@else.ca", name: "Else Co" });
    const t2 = await tokenFor(r2.ok ? r2.id : "");
    expect(await answerInvitation(db, null, { token: t2 }, "confirm")).toBe("not_allowed");
    expect(await answerInvitation(db, null, { token: t2 }, "decline")).toBe("declined");
  });

  it("won't confirm an email invitation into a company already tagged on the project", async () => {
    seed();
    await tagB();
    const r = await tagCollaborator(db, owner, { caseStudyId: PROJECT, role: "x", email: "lee@oakjoinery.ca", name: "Oak" });
    const token = await tokenFor(r.ok ? r.id : "");
    expect(await answerInvitation(db, { userId: B_OWNER, orgId: B }, { token }, "confirm")).toBe("duplicate");
  });

  it("expires links after 30 days and makes old links stop working when re-sent", async () => {
    seed();
    const id = await tagB();
    const token = await tokenFor(id);
    sqlite.prepare("UPDATE project_collaborators SET notified_at='2026-01-01T00:00:00.000Z' WHERE id=?").run(id);
    expect(await invitationByToken(db, token)).toMatchObject({ state: "expired" });
    expect(await answerInvitation(db, { userId: B_OWNER, orgId: B }, { token }, "confirm")).toBe("expired");
    const fresh = await tokenFor(id);
    expect(await invitationByToken(db, token)).toMatchObject({ state: "missing" });
    expect(await invitationByToken(db, fresh)).toMatchObject({ state: "open" });
  });

  it("lets either side remove a tag, which takes it off both profiles", async () => {
    seed();
    const id = await tagB();
    await answerInvitation(db, { userId: B_OWNER, orgId: B }, { id }, "confirm");
    expect(await removeCollaborator(db, { userId: C_OWNER, orgId: C }, id)).toBe(false);
    expect(await removeCollaborator(db, { userId: C_OWNER, orgId: A }, id)).toBe(false); // not a member of A
    expect(await removeCollaborator(db, bScope, id)).toBe(true);
    expect(status(id)).toBe("removed");
    expect(await publicCollaborations(db, A)).toEqual({ onOwn: [], workedOn: [] });
    expect(await publicCollaborations(db, B)).toEqual({ onOwn: [], workedOn: [] });
    const again = await tagB();
    expect(await removeCollaborator(db, owner, again)).toBe(true);
  });

  it("lists the right rows on each dashboard", async () => {
    seed();
    const id = await tagB();
    expect((await ownProjectCollaborators(db, owner, PROJECT))?.collaborators.map((c) => [c.id, c.orgName, c.orgSlug, c.status])).toEqual([[id, "Oak Joinery", "oak-joinery", "pending"]]);
    expect(await ownProjectCollaborators(db, bScope, PROJECT)).toBeNull();
    expect((await ownProjectCollaborators(db, owner, PROJECT))?.collaborators[0].canResend).toBe(true);
    await tokenFor(id);
    expect((await ownProjectCollaborators(db, owner, PROJECT))?.collaborators[0].canResend).toBe(false);
    const b = await orgCollaborations(db, bScope);
    expect(b.waiting.map((w) => [w.id, w.ownerName, w.projectTitle])).toEqual([[id, "Bright Electric", "Harbour Tower lobby"]]);
    expect(b.tagged).toEqual([]);
    expect(await orgCollaborations(db, { userId: C_OWNER, orgId: B })).toEqual({ waiting: [], tagged: [], workedOn: [] });
    const a = await orgCollaborations(db, owner);
    expect(a.tagged.map((t) => t.id)).toEqual([id]);
  });

  it("searches listed businesses only, never your own or ones you belong to", async () => {
    seed();
    const names = (await searchBusinesses(db, owner, "r")).map((h) => h.name).sort();
    // Not Bright Electric (own), Demo Bright Roofing (demo). Pending Plumbing (unapproved) is checked by "plumb".
    expect(names).toEqual(["Fresh Supply", "Oak Joinery"]);
    expect(await searchBusinesses(db, owner, "plumb")).toEqual([]);
    expect((await searchBusinesses(db, owner, "%")).length).toBe(0);
    expect((await searchBusinesses(db, { userId: B_OWNER, orgId: A }, "oak")).length).toBe(0); // not a member of A
  });
});

describe("collaborator emails", () => {
  const sent: SmtpMessage[] = [];
  const send = async (m: SmtpMessage) => {
    sent.push(m);
  };
  beforeEach(() => {
    sent.length = 0;
  });

  it("emails the tagged company's owner once, with a working link", async () => {
    seed();
    const id = await tagB();
    expect(await notifyCollaborator(db, id, { base: "https://pmrfp.com", send })).toBe("sent");
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ to: "lee@oakjoinery.ca", senderName: "PMRFP", replyTo: "info@pmrfp.com" });
    const token = /collaborations\/([A-Za-z0-9_-]{43})/.exec(sent[0].text ?? "")?.[1] ?? "";
    expect(await invitationByToken(db, token)).toMatchObject({ state: "open" });
    expect(await notifyCollaborator(db, id, { base: "https://pmrfp.com", send })).toBe("too_soon");
    expect(sent).toHaveLength(1);
  });

  it("sends French links with the language prefix", async () => {
    seed();
    const id = await tagB();
    await notifyCollaborator(db, id, { base: "https://pmrfp.com", lang: "fr", send });
    expect(sent[0].text).toContain("https://pmrfp.com/fr/collaborations/");
    expect(sent[0].subject).toContain("vous a identifié");
  });

  it("stops at the site's daily cap, counting failed sends", async () => {
    seed();
    const fill = sqlite.prepare(`INSERT INTO project_collaborators(id,case_study_id,owner_org_id,invite_name,invite_email,role,created_at,notified_at)
      VALUES(?,?,?,'X',?,'x','2026-01-01T00:00:00.000Z',?)`);
    for (let i = 0; i < DAILY_EMAIL_CAP - 1; i++) fill.run(u(`${10 + i}`), DRAFT, A, `c${i}@x.ca`, new Date().toISOString());
    const id = await tagB();
    const failing = async () => {
      throw new HostingerDeliveryError(false, true);
    };
    expect(await notifyCollaborator(db, id, { base: "https://pmrfp.com", send: failing })).toBe("failed");
    const r = await tagCollaborator(db, owner, { caseStudyId: PROJECT, role: "x", email: "ops@freshsupply.ca", name: "Fresh Supply" });
    expect(await notifyCollaborator(db, r.ok ? r.id : "", { base: "https://pmrfp.com", send })).toBe("cap");
    expect(sent).toHaveLength(0);
  });

  it("puts a rejected address on the do-not-contact list, and never emails a suppressed or internal address", async () => {
    seed();
    const id = await tagB();
    const bounced = async () => {
      throw new HostingerDeliveryError(true);
    };
    expect(await notifyCollaborator(db, id, { base: "https://pmrfp.com", send: bounced })).toBe("failed");
    expect(sqlite.prepare("SELECT reason FROM email_suppressions WHERE email_key='lee@oakjoinery.ca'").get()).toEqual({ reason: "bounce" });
    const r = await tagCollaborator(db, owner, { caseStudyId: DRAFT, role: "x", orgId: B });
    expect(await notifyCollaborator(db, r.ok ? r.id : "", { base: "https://pmrfp.com", send })).toBe("no_recipient");
    const internal = await tagCollaborator(db, owner, { caseStudyId: PROJECT, role: "x", email: "qa@pmrfp.com", name: "QA" });
    expect(await notifyCollaborator(db, internal.ok ? internal.id : "", { base: "https://pmrfp.com", send })).toBe("no_recipient");
    expect(sent).toHaveLength(0);
  });

  it("the unsubscribe link suppresses that tag's address", async () => {
    seed();
    const r = await tagCollaborator(db, owner, { caseStudyId: PROJECT, role: "x", email: "ops@freshsupply.ca", name: "Fresh" });
    expect(await suppressForCollaborator(db, r.ok ? r.id : "")).toBe(true);
    expect(sqlite.prepare("SELECT reason,detail FROM email_suppressions WHERE email_key='ops@freshsupply.ca'").get())
      .toEqual({ reason: "unsubscribe", detail: "collaborator emails" });
    expect(await notifyCollaborator(db, r.ok ? r.id : "", { base: "https://pmrfp.com", send })).toBe("no_recipient");
  });
});
