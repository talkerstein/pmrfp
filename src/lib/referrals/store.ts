/**
 * Member referrals: the D1 store (deploy/vps/member-growth.sql). Every write
 * runs only while the database is the native app authority, and only for
 * users and codes that exist. Reads are small (a member's own counts, or the
 * admin report), so they are computed live from users, organizations and
 * subscriptions instead of being copied into the referrals table.
 */
import { customerAppAuthority, type D1Binding } from "@/lib/d1/contracts";
import { isStepDone, stepsFor, type ListingFields } from "@/lib/organizations/listing-steps";
import { isPaidStatus } from "@/lib/access/access";
import { growthTablesReady } from "@/lib/growth/member-tables";
import { countReferrals, isRefCode, newRefCode, referralBlock, referralFlag, type ReferralCounts } from "./rules";

const randomBytes = (n: number) => crypto.getRandomValues(new Uint8Array(n));

/** Toronto calendar day, the day the counters are kept by. */
export function torontoDay(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** The member's code: the one they already have, or a new one (made once, kept for good). Null when unavailable. */
export async function referralCodeFor(userId: string, db: D1Binding, random = randomBytes): Promise<string | null> {
  if (!(await growthTablesReady(db))) return null;
  const existing = await db.prepare("SELECT code FROM referral_codes WHERE user_id=?").bind(userId).first<{ code: string }>();
  if (existing?.code) return existing.code;
  // A clash with someone else's code is astronomically rare (31^8); try a few times anyway.
  for (let attempt = 0; attempt < 4; attempt++) {
    const code = newRefCode(random);
    try {
      await db.prepare(`INSERT INTO referral_codes(user_id,code)
        SELECT id,? FROM users_profile WHERE id=? AND status='active' AND ${customerAppAuthority}
        ON CONFLICT(user_id) DO NOTHING`).bind(code, userId).run();
    } catch {
      continue; // UNIQUE(code) clash: draw again
    }
    const row = await db.prepare("SELECT code FROM referral_codes WHERE user_id=?").bind(userId).first<{ code: string }>();
    if (row?.code) return row.code;
    return null; // no such active user
  }
  return null;
}

export interface Referrer {
  userId: string;
  email: string;
  name: string | null;
  orgName: string | null;
}

/** Who owns a code (active members only). The org name is shown only when its listing is approved. */
export async function referrerFor(code: string, db: D1Binding): Promise<Referrer | null> {
  if (!isRefCode(code)) return null;
  const row = await db.prepare(`SELECT p.id,p.email,p.full_name,
      (SELECT o.name FROM organization_members m JOIN organizations o ON o.id=m.organization_id
        WHERE m.user_id=p.id AND o.status='active' AND o.profile_status='approved' AND o.is_demo=0
        ORDER BY m.created_at LIMIT 1) AS org_name
      FROM referral_codes c JOIN users_profile p ON p.id=c.user_id
      WHERE c.code=? AND p.status='active'`).bind(code).first<{ id: string; email: string; full_name: string | null; org_name: string | null }>();
  return row ? { userId: row.id, email: row.email, name: row.full_name, orgName: row.org_name } : null;
}

/** One more visit to pmrfp.com/r/<code> today. Codes that don't exist are not counted. */
export async function countReferralClick(code: string, db: D1Binding, now = new Date()): Promise<boolean> {
  if (!isRefCode(code) || !(await growthTablesReady(db))) return false;
  const result = await db.prepare(`INSERT INTO referral_clicks(day,code,clicks)
      SELECT ?,code,1 FROM referral_codes WHERE code=? AND ${customerAppAuthority}
      ON CONFLICT(day,code) DO UPDATE SET clicks=clicks+1`).bind(torontoDay(now), code).run();
  return Number(result.meta.changes ?? 0) > 0;
}

/** How old an account may be and still be credited to a link (sign-up, then set-up the same week). */
export const CREDIT_WINDOW_DAYS = 14;

export interface NewMember {
  userId: string;
  email: string;
  /** users_profile.created_at */
  createdAt: string;
}

export type CreditResult = "credited" | "already" | "self" | "same_mailbox" | "stale" | "unknown_code" | "unavailable";

/**
 * Credit a new account to the member whose link it came through. Once per
 * account (the table's primary key), never to the member themself, never to
 * an account older than CREDIT_WINDOW_DAYS, and, when the link visit time is
 * known, never to an account that existed before the visit.
 */
export async function creditReferral(
  member: NewMember,
  code: string,
  db: D1Binding,
  opts: { visitedAt?: number | null; source?: "link" | "collaborator_invite"; now?: number } = {},
): Promise<CreditResult> {
  if (!isRefCode(code)) return "unknown_code";
  if (!(await growthTablesReady(db))) return "unavailable";
  const created = Date.parse(member.createdAt);
  const now = opts.now ?? Date.now();
  if (!Number.isFinite(created) || now - created > CREDIT_WINDOW_DAYS * 86_400_000) return "stale";
  // The visit must come before the account (a minute of clock skew allowed).
  if (opts.visitedAt && opts.visitedAt > created + 60_000) return "stale";
  const referrer = await referrerFor(code, db);
  if (!referrer) return "unknown_code";
  const block = referralBlock({ userId: referrer.userId, email: referrer.email }, { userId: member.userId, email: member.email });
  if (block) return block;
  const flag = referralFlag({ userId: referrer.userId, email: referrer.email }, { userId: member.userId, email: member.email });
  const result = await db.prepare(`INSERT INTO referrals(referred_user_id,referrer_user_id,code,source,flag)
      SELECT p.id,?,?,?,? FROM users_profile p WHERE p.id=? AND p.id<>? AND ${customerAppAuthority}
      ON CONFLICT(referred_user_id) DO NOTHING`)
    .bind(referrer.userId, code, opts.source ?? "link", flag, member.userId, referrer.userId).run();
  return Number(result.meta.changes ?? 0) > 0 ? "credited" : "already";
}

/* ------------------------------------------------------------------ reads */

interface ReferredRow extends ListingFields {
  referred_user_id: string;
  flag: string | null;
  created_at: string;
  full_name: string | null;
  primary_role: string;
  onboarding_completed: number;
  org_name: string | null;
  organization_type: string | null;
  sub_status: string | null;
}

const REFERRED_SELECT = `SELECT r.referred_user_id,r.referrer_user_id,r.flag,r.code,r.source,r.created_at,
    p.full_name,p.email,p.primary_role,p.onboarding_completed,
    o.id AS org_id,o.name AS org_name,o.slug AS org_slug,o.organization_type,o.logo_url,o.short_description,o.full_description,
    o.website,o.phone,o.city,o.province,o.country,o.insurance_status,o.wsib_status,o.employee_count_range,
    s.status AS sub_status
  FROM referrals r JOIN users_profile p ON p.id=r.referred_user_id
  LEFT JOIN organization_members m ON m.user_id=p.id
    AND m.id=(SELECT m2.id FROM organization_members m2 WHERE m2.user_id=p.id ORDER BY m2.created_at LIMIT 1)
  LEFT JOIN organizations o ON o.id=m.organization_id
  LEFT JOIN subscriptions s ON s.organization_id=o.id`;

/** A listing company: every "Finish your listing" step done. Anyone else: set-up finished. */
export function profileCompleteFor(row: ListingFields & { organization_type?: string | null; onboarding_completed?: number | null }): boolean {
  const listing = row.organization_type === "trade_company" || row.organization_type === "supplier";
  if (!listing) return row.onboarding_completed === 1;
  return stepsFor(row).every((s) => isStepDone(s, row));
}

export interface MemberReferralStats extends ReferralCounts {
  code: string | null;
  recent: { name: string; joinedAt: string; profileComplete: boolean }[];
}

/** The member's own counts, for the "Refer a friend" card. Names: the company (approved or not), else first name. */
export async function memberReferralStats(userId: string, db: D1Binding): Promise<MemberReferralStats | null> {
  if (!(await growthTablesReady(db))) return null;
  const code = await referralCodeFor(userId, db);
  const [clicks, rows] = await Promise.all([
    db.prepare(`SELECT coalesce(sum(k.clicks),0) AS n FROM referral_clicks k JOIN referral_codes c ON c.code=k.code WHERE c.user_id=?`)
      .bind(userId).first<{ n: number }>(),
    db.prepare(`${REFERRED_SELECT} WHERE r.referrer_user_id=? ORDER BY r.created_at DESC LIMIT 200`).bind(userId).all<ReferredRow>(),
  ]);
  const states = rows.results.map((r) => ({ flag: r.flag, profileComplete: profileCompleteFor(r), paid: isPaidStatus(r.sub_status) }));
  const counts = countReferrals(Number(clicks?.n ?? 0), states);
  const recent = rows.results
    .filter((r) => !r.flag)
    .slice(0, 5)
    .map((r) => ({
      name: r.org_name || (r.full_name ?? "").trim().split(/\s+/)[0] || "",
      joinedAt: r.created_at,
      profileComplete: profileCompleteFor(r),
    }));
  return { ...counts, code, recent };
}

export interface AdminReferralRow {
  referredUserId: string;
  referredName: string | null;
  referredEmail: string;
  referredRole: string;
  orgName: string | null;
  orgSlug: string | null;
  referrerUserId: string;
  referrerName: string | null;
  referrerEmail: string;
  code: string;
  source: string;
  flag: string | null;
  createdAt: string;
  profileComplete: boolean;
  paid: boolean;
}

export interface AdminReferralReport {
  totals: ReferralCounts & { codes: number; referrers: number };
  clicksByDay: { day: string; clicks: number }[];
  top: { userId: string; name: string | null; email: string; clicks: number; joined: number; profileComplete: number; paid: number }[];
  recent: AdminReferralRow[];
}

/** Everything /admin/referrals shows. Sign-ups since `since` (ISO); clicks for the last `days`. */
export async function adminReferralReport(db: D1Binding, days = 30, now = new Date()): Promise<AdminReferralReport | null> {
  if (!(await growthTablesReady(db))) return null;
  const sinceDay = torontoDay(new Date(now.getTime() - days * 86_400_000));
  const [codes, clickDays, clickByCode, rows, users] = await Promise.all([
    db.prepare("SELECT count(*) AS n FROM referral_codes").first<{ n: number }>(),
    db.prepare("SELECT day,sum(clicks) AS clicks FROM referral_clicks WHERE day>=? GROUP BY day ORDER BY day").bind(sinceDay).all<{ day: string; clicks: number }>(),
    db.prepare("SELECT c.user_id,sum(k.clicks) AS clicks FROM referral_clicks k JOIN referral_codes c ON c.code=k.code GROUP BY c.user_id").all<{ user_id: string; clicks: number }>(),
    db.prepare(`${REFERRED_SELECT} ORDER BY r.created_at DESC LIMIT 2000`).all<ReferredRow & { referrer_user_id: string; code: string; source: string; email: string; org_slug: string | null }>(),
    db.prepare(`SELECT p.id,p.full_name,p.email FROM users_profile p WHERE p.id IN (SELECT referrer_user_id FROM referrals UNION SELECT user_id FROM referral_codes)`)
      .all<{ id: string; full_name: string | null; email: string }>(),
  ]);
  const people = new Map(users.results.map((u) => [u.id, u]));
  const recent: AdminReferralRow[] = rows.results.map((r) => ({
    referredUserId: r.referred_user_id,
    referredName: r.full_name,
    referredEmail: r.email,
    referredRole: r.primary_role,
    orgName: r.org_name,
    orgSlug: r.org_slug,
    referrerUserId: r.referrer_user_id,
    referrerName: people.get(r.referrer_user_id)?.full_name ?? null,
    referrerEmail: people.get(r.referrer_user_id)?.email ?? "",
    code: r.code,
    source: r.source,
    flag: r.flag,
    createdAt: r.created_at,
    profileComplete: profileCompleteFor(r),
    paid: isPaidStatus(r.sub_status),
  }));
  const clicksFor = new Map(clickByCode.results.map((c) => [c.user_id, Number(c.clicks) || 0]));
  const byReferrer = new Map<string, AdminReferralRow[]>();
  for (const r of recent) byReferrer.set(r.referrerUserId, [...(byReferrer.get(r.referrerUserId) ?? []), r]);
  const ids = new Set([...byReferrer.keys(), ...clicksFor.keys()]);
  const top = [...ids]
    .map((id) => {
      const c = countReferrals(clicksFor.get(id) ?? 0, (byReferrer.get(id) ?? []).map((r) => ({ flag: r.flag, profileComplete: r.profileComplete, paid: r.paid })));
      return { userId: id, name: people.get(id)?.full_name ?? null, email: people.get(id)?.email ?? "", clicks: c.clicks, joined: c.joined, profileComplete: c.profileComplete, paid: c.paid };
    })
    .sort((a, b) => b.joined - a.joined || b.clicks - a.clicks)
    .slice(0, 50);
  const totalClicks = [...clicksFor.values()].reduce((a, b) => a + b, 0);
  const totals = countReferrals(totalClicks, recent.map((r) => ({ flag: r.flag, profileComplete: r.profileComplete, paid: r.paid })));
  return {
    totals: { ...totals, codes: Number(codes?.n ?? 0), referrers: byReferrer.size },
    clicksByDay: clickDays.results.map((d) => ({ day: d.day, clicks: Number(d.clicks) || 0 })),
    top,
    recent: recent.slice(0, 200),
  };
}
