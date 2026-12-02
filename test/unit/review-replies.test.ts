import { describe, expect, it, vi } from "vitest";
import { canReplyTo, parseReviewReply, REPLY_MAX } from "@/lib/reviews/reply";
import { listVpsOwnerReviews, saveVpsReviewReply } from "@/lib/d1/vps-project-reviews";
import { sqliteD1 } from "./fixtures/sqlite-d1";
import dash from "@/i18n/messages/dash";
import dashClient from "@/i18n/messages/dashClient";

vi.mock("@/lib/d1/http-binding", () => ({ vpsAppDatabase: vi.fn() }));

describe("reply rules", () => {
  it("trims, tidies blank lines and checks the length", () => {
    expect(parseReviewReply("  Thanks, Dana.\r\n\r\n\r\n\r\nGlad it went well.  ")).toEqual({ ok: true, reply: "Thanks, Dana.\n\nGlad it went well." });
    expect(parseReviewReply("")).toEqual({ ok: false, error: "empty" });
    expect(parseReviewReply("   \n ")).toEqual({ ok: false, error: "empty" });
    expect(parseReviewReply(null)).toEqual({ ok: false, error: "empty" });
    expect(parseReviewReply("x".repeat(REPLY_MAX))).toMatchObject({ ok: true });
    expect(parseReviewReply("x".repeat(REPLY_MAX + 1))).toEqual({ ok: false, error: "long" });
  });

  it("only a published review with no reply can be answered", () => {
    expect(canReplyTo({ status: "published", reply: null })).toBe(true);
    expect(canReplyTo({ status: "published", reply: "  " })).toBe(true);
    expect(canReplyTo({ status: "published", reply: "Thanks" })).toBe(false);
    expect(canReplyTo({ status: "pending_review", reply: null })).toBe(false);
    expect(canReplyTo({ status: "rejected", reply: null })).toBe(false);
  });
});

const SCHEMA = `
  CREATE TABLE _customer_app_authority(id INTEGER PRIMARY KEY,mode TEXT);
  CREATE TABLE organizations(id TEXT PRIMARY KEY,slug TEXT,status TEXT,organization_type TEXT);
  CREATE TABLE users_profile(id TEXT PRIMARY KEY,status TEXT);
  CREATE TABLE organization_members(organization_id TEXT,user_id TEXT,role TEXT);
  CREATE TABLE case_studies(id TEXT PRIMARY KEY,organization_id TEXT,slug TEXT,title TEXT);
  CREATE TABLE vendor_reviews(id TEXT PRIMARY KEY,organization_id TEXT,case_study_id TEXT,reviewer_name TEXT,reviewer_company TEXT,
    rating INTEGER,body TEXT,project_context TEXT,status TEXT,created_at TEXT,reply TEXT,reply_at TEXT);
  INSERT INTO _customer_app_authority VALUES(1,'native-v1');
  INSERT INTO organizations VALUES('org','northline','active','trade_company'),('other','rival','active','trade_company'),
    ('gone','paused','suspended','trade_company');
  INSERT INTO users_profile VALUES('owner','active'),('admin','active'),('member','active'),('blocked','suspended'),('rival','active'),('gone-owner','active');
  INSERT INTO organization_members VALUES('org','owner','owner'),('org','admin','admin'),('org','member','member'),
    ('org','blocked','owner'),('other','rival','owner'),('gone','gone-owner','owner');
  INSERT INTO case_studies VALUES('cs','org','lobby-refit','Lobby refit');
  INSERT INTO vendor_reviews VALUES
    ('r1','org','cs','Dana Whitfield','Harbour Property',5,'On time and tidy.','Lobby refit','published','2026-11-02T10:00:00Z',NULL,NULL),
    ('r2','org',NULL,'Sam Ortiz',NULL,2,'Slow to call back.','Roof patch','published','2026-11-20T10:00:00Z',NULL,NULL),
    ('r3','org','cs','Pending Person',NULL,4,'Waiting on moderation.',NULL,'pending_review','2026-11-21T10:00:00Z',NULL,NULL),
    ('r4','other',NULL,'Their Client',NULL,5,'Another company.',NULL,'published','2026-11-22T10:00:00Z',NULL,NULL),
    ('r5','gone',NULL,'Old Client',NULL,5,'Suspended company.',NULL,'published','2026-11-22T10:00:00Z',NULL,NULL);
`;
const NOW = "2026-12-01T20:00:00.000Z";
const reply = (db: Parameters<typeof saveVpsReviewReply>[1], reviewId: string, userId: string, organizationId = "org", text = "Thank you, Dana.") =>
  saveVpsReviewReply({ reviewId, organizationId, userId, reply: text, now: NOW }, db);

describe("owner replies in D1", () => {
  it("lists the company's published reviews, newest first, to its members only", async () => {
    const { db } = sqliteD1(SCHEMA);
    const mine = await listVpsOwnerReviews("org", "member", db);
    expect(mine.map((r) => r.id)).toEqual(["r2", "r1"]);
    expect(mine[1]).toMatchObject({ reviewerName: "Dana Whitfield", reviewerCompany: "Harbour Property", rating: 5, projectTitle: "Lobby refit", reply: null });
    expect(mine[0].projectTitle).toBe("Roof patch");
    // Not a member of that company: nothing.
    expect(await listVpsOwnerReviews("org", "rival", db)).toEqual([]);
    expect(await listVpsOwnerReviews("other", "owner", db)).toEqual([]);
  });

  it("an owner replies once; the second try writes nothing", async () => {
    const { sqlite, db } = sqliteD1(SCHEMA);
    expect(await reply(db, "r1", "owner")).toEqual({ organizationSlug: "northline", projectSlug: "lobby-refit" });
    expect(sqlite.prepare("SELECT reply,reply_at FROM vendor_reviews WHERE id='r1'").get()).toEqual({ reply: "Thank you, Dana.", reply_at: NOW });
    expect(await reply(db, "r1", "admin", "org", "A second answer")).toBeNull();
    expect(sqlite.prepare("SELECT reply FROM vendor_reviews WHERE id='r1'").get()).toEqual({ reply: "Thank you, Dana." });
    expect((await listVpsOwnerReviews("org", "owner", db)).find((r) => r.id === "r1")).toMatchObject({ reply: "Thank you, Dana.", replyAt: NOW });
  });

  it("an admin on the account can reply; a review with no project has no project slug", async () => {
    const { db } = sqliteD1(SCHEMA);
    expect(await reply(db, "r2", "admin")).toEqual({ organizationSlug: "northline", projectSlug: null });
  });

  it("refuses plain members, suspended users, other companies, unpublished reviews and suspended companies", async () => {
    const { sqlite, db } = sqliteD1(SCHEMA);
    expect(await reply(db, "r1", "member")).toBeNull();
    expect(await reply(db, "r1", "blocked")).toBeNull();
    expect(await reply(db, "r1", "rival")).toBeNull();
    // Their own company id with someone else's review, and the reverse.
    expect(await reply(db, "r1", "rival", "other")).toBeNull();
    expect(await reply(db, "r4", "owner")).toBeNull();
    expect(await reply(db, "r3", "owner")).toBeNull();
    expect(await reply(db, "r5", "gone-owner", "gone")).toBeNull();
    expect(sqlite.prepare("SELECT count(*) AS n FROM vendor_reviews WHERE reply IS NOT NULL").get()).toEqual({ n: 0 });
  });

  it("writes nothing unless this app is the one in charge of the data", async () => {
    const { sqlite, db } = sqliteD1(SCHEMA);
    sqlite.exec("UPDATE _customer_app_authority SET mode='supabase'");
    expect(await reply(db, "r1", "owner")).toBeNull();
    expect(await listVpsOwnerReviews("org", "owner", db)).toEqual([]);
  });
});

describe("reply copy", () => {
  it("has every string in English, French and Spanish", () => {
    for (const lang of ["en", "fr", "es"] as const) {
      const p = dash[lang].projects;
      for (const key of ["repliesTitle", "repliesHint", "repliesFor", "yourReply", "repliedOn", "repliesOwnerOnly", "stars"] as const) {
        expect(p[key], `${lang}.${key}`).toBeTruthy();
      }
      const c = dashClient[lang].reviewReply;
      expect(c.label).toContain("{name}");
      expect(c.left).toContain("{n}");
      expect(Object.keys(c.errors).sort()).toEqual(["empty", "failed", "long", "signIn", "unavailable"]);
    }
    expect(dash.fr.projects.repliesTitle).not.toBe(dash.en.projects.repliesTitle);
    expect(dash.es.projects.repliesTitle).not.toBe(dash.en.projects.repliesTitle);
  });
});
