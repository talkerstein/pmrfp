import "server-only";
/**
 * Who may use the advertiser and admin screens. The advertiser comes from the
 * signed-in user's membership row (ad_advertiser_members.user_id), never from
 * an id in a form, URL or cookie.
 */
import { notFound, redirect } from "next/navigation";
import { getSession, isAdminRole, isDemoMode, requireRole, type SessionContext } from "@/lib/access/access";
import { localizePath } from "@/i18n/config";
import { getLang } from "@/i18n/server";
import type { D1Binding } from "@/lib/d1/contracts";
import { adsSelfServeEnabled } from "./config";
import { adsDb } from "./db";
import { membershipFor, type Membership } from "./advertiser";

export interface AdvertiserContext {
  session: SessionContext;
  db: D1Binding;
  membership: Membership | null;
}

export async function requireAdvertiserArea(): Promise<AdvertiserContext> {
  if (!adsSelfServeEnabled()) notFound();
  // Signed out: sign in (or sign up from there) and come straight back here.
  if (!isDemoMode() && !(await getSession())) {
    redirect(localizePath(`/sign-in?next=${encodeURIComponent("/advertiser")}`, getLang()));
  }
  const session = await requireRole(["supplier", "trade", "admin", "super_admin"]);
  const db = await adsDb();
  if (!db) throw new Error("Supplier ads are not available right now.");
  return { session, db, membership: await membershipFor(db, session.userId) };
}

export async function requireMembership(): Promise<AdvertiserContext & { membership: Membership }> {
  const ctx = await requireAdvertiserArea();
  if (!ctx.membership) redirect(localizePath("/advertiser", getLang()));
  return ctx as AdvertiserContext & { membership: Membership };
}

export async function requireAdsAdmin(): Promise<{ session: SessionContext; db: D1Binding }> {
  const session = await requireRole(["admin", "super_admin"]);
  if (!isAdminRole(session.profile.primary_role)) notFound();
  const db = await adsDb();
  if (!db) throw new Error("Supplier ads are not available right now.");
  return { session, db };
}

/** For route handlers (CSV export, image upload): null instead of a redirect. */
export async function advertiserForRequest(): Promise<{ db: D1Binding; membership: Membership; userId: string } | null> {
  if (!adsSelfServeEnabled()) return null;
  const session = isDemoMode() ? await requireRole(["supplier"]) : await getSession();
  const db = await adsDb();
  if (!session || !db) return null;
  const membership = await membershipFor(db, session.userId);
  return membership ? { db, membership, userId: session.userId } : null;
}

/**
 * Who is asking for a creative image that is not public yet (a draft or an
 * unapproved version): the advertiser's own members and PMRFP admins only.
 * Demo mode (no auth backend, local only) can see everything.
 */
export async function mediaViewer(advertiserId: string, db: D1Binding): Promise<boolean> {
  if (isDemoMode()) return true;
  const session = await getSession();
  if (!session) return false;
  if (isAdminRole(session.profile.primary_role)) return true;
  if (!adsSelfServeEnabled()) return false;
  return (await membershipFor(db, session.userId))?.advertiserId === advertiserId;
}
