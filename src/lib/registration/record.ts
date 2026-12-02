import "server-only";
import { isVpsLiveCustomerAuth } from "@/lib/d1/staging-config";
import { vpsAppDatabase, vpsDatabase } from "@/lib/d1/http-binding";
import { readD1 } from "@/lib/lifecycle/d1";
import { activeRequestAdmin } from "@/lib/d1/customer-requests";
import { isServiceConfigured } from "@/lib/supabase/config";
import { createServiceClient } from "@/lib/supabase/service";
import { CHANNEL_LABEL, isChannel } from "@/lib/attribution/channel";
import type { LeadRecord } from "./lead";

/** The stored account behind a lead, re-read from the database (never from the form that was just sent). */
export interface LeadDetail extends LeadRecord {
  status: string;
  createdAt: string | null;
  orgId: string | null;
  orgSlug: string | null;
  orgType: string | null;
}

export const LEAD_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface ProfileRow { id: string; email: string; full_name: string | null; primary_role: string; status: string; onboarding_completed: number | boolean; created_at: string | null }
interface OrgRow { id: string; slug: string; name: string; organization_type: string; website: string | null; phone: string | null; city: string | null; province: string | null; country: string | null; profile_status: string | null }
interface Named { slug: string; name: string }

function buyerKindOf(orgType: string | null | undefined): LeadRecord["buyerKind"] {
  return orgType === "builder" ? "builder" : orgType === "landlord" ? "landlord" : null;
}

function channelLabel(channel: unknown): string | null {
  return isChannel(channel) && channel !== "unknown" ? CHANNEL_LABEL[channel] : null;
}

function build(p: ProfileRow, org: OrgRow | null, categories: Named[], regions: Named[], extra: {
  emailVerified: boolean | null; channel: unknown; method: unknown; marketing: boolean | null;
}): LeadDetail {
  const listing = org && (org.organization_type === "trade_company" || org.organization_type === "supplier");
  return {
    userId: p.id,
    email: p.email,
    emailVerified: extra.emailVerified,
    fullName: p.full_name,
    role: p.primary_role,
    buyerKind: buyerKindOf(org?.organization_type),
    company: org?.name ?? null,
    categories,
    regions,
    city: org?.city ?? null,
    province: org?.province ?? null,
    country: org?.country ?? null,
    website: org?.website ?? null,
    phone: org?.phone ?? null,
    listingStatus: listing ? org!.profile_status : null,
    source: channelLabel(extra.channel),
    marketingConsent: extra.marketing,
    method: extra.method === "google" || extra.method === "email" ? extra.method : null,
    onboardingCompleted: p.onboarding_completed === true || p.onboarding_completed === 1,
    status: p.status,
    createdAt: p.created_at,
    orgId: org?.id ?? null,
    orgSlug: org?.slug ?? null,
    orgType: org?.organization_type ?? null,
  };
}

/**
 * One account as a lead. `adminUserId` (the signed-in admin) is checked in the
 * same D1 query on the live path, as the other admin pages do. Without it the
 * read is for server-side code only (the onboarding lead email).
 */
export async function loadLeadRecord(userId: string, adminUserId?: string): Promise<LeadDetail | null> {
  if (!LEAD_ID.test(userId)) return null;
  const id = userId.toLowerCase();
  if (isVpsLiveCustomerAuth()) return loadFromD1(id, adminUserId);
  if (isServiceConfigured()) return loadFromSupabase(id);
  return null;
}

async function loadFromD1(id: string, adminUserId?: string): Promise<LeadDetail | null> {
  const db = vpsAppDatabase();
  const guard = adminUserId ? ` AND ${activeRequestAdmin}` : "";
  const [profile] = await readD1<ProfileRow>(db, `SELECT id,email,full_name,primary_role,status,onboarding_completed,created_at
    FROM users_profile WHERE id=?${guard}`, ...(adminUserId ? [id, adminUserId] : [id]));
  if (!profile) return null;
  const [org] = await readD1<OrgRow>(db, `SELECT o.id,o.slug,o.name,o.organization_type,o.website,o.phone,o.city,o.province,o.country,o.profile_status
    FROM organization_members m JOIN organizations o ON o.id=m.organization_id
    WHERE m.user_id=? AND o.status<>'deleted' ORDER BY (m.role='owner') DESC,m.created_at,o.id LIMIT 1`, id);
  const [categories, regions] = org ? await Promise.all([
    readD1<Named>(db, `SELECT c.slug,c.name FROM organization_categories oc JOIN trade_categories c ON c.id=oc.category_id
      WHERE oc.organization_id=? ORDER BY c.sort_order,c.name LIMIT 100`, org.id),
    readD1<Named>(db, `SELECT r.slug,r.name FROM organization_regions orr JOIN regions r ON r.id=orr.region_id
      WHERE orr.organization_id=? ORDER BY r.sort_order,r.name LIMIT 100`, org.id),
  ]) : [[], []];
  // Optional context: a failure here never hides the record.
  const [attribution] = await readD1<{ channel: string; method: string | null }>(db,
    "SELECT channel,method FROM signup_attribution WHERE user_id=?", id).catch(() => []);
  const marketing = await readD1<{ granted: number }>(db, `SELECT 1 AS granted FROM email_consents
    WHERE user_id=? AND scope='marketing' AND NOT EXISTS (SELECT 1 FROM email_suppressions WHERE email_key=lower(?)) LIMIT 1`,
    id, profile.email).then((rows) => rows.length > 0, () => null);
  const [auth] = await readD1<{ emailVerified: number }>(vpsDatabase("auth"),
    "SELECT emailVerified FROM user WHERE id=?", id).catch(() => []);
  return build(profile, org ?? null, categories, regions, {
    emailVerified: auth ? auth.emailVerified === 1 : null,
    channel: attribution?.channel, method: attribution?.method, marketing,
  });
}

async function loadFromSupabase(id: string): Promise<LeadDetail | null> {
  const admin = createServiceClient();
  const { data: profile } = await admin.from("users_profile")
    .select("id,email,full_name,primary_role,status,onboarding_completed,created_at").eq("id", id).maybeSingle<ProfileRow>();
  if (!profile) return null;
  const { data: member } = await admin.from("organization_members")
    .select("organization:organizations(id,slug,name,organization_type,website,phone,city,province,country,profile_status,status)")
    .eq("user_id", id).order("created_at").limit(1).maybeSingle<{ organization: (OrgRow & { status: string }) | null }>();
  const org = member?.organization && member.organization.status !== "deleted" ? member.organization : null;
  let categories: Named[] = [];
  let regions: Named[] = [];
  if (org) {
    const [c, r] = await Promise.all([
      admin.from("organization_categories").select("category:trade_categories(slug,name,sort_order)").eq("organization_id", org.id),
      admin.from("organization_regions").select("region:regions(slug,name,sort_order)").eq("organization_id", org.id),
    ]);
    const pick = (rows: unknown, key: string): Named[] => ((rows ?? []) as Record<string, (Named & { sort_order: number }) | null>[])
      .map((row) => row[key]).filter((v): v is Named & { sort_order: number } => !!v)
      .sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name)).map(({ slug, name }) => ({ slug, name }));
    categories = pick(c.data, "category");
    regions = pick(r.data, "region");
  }
  const [{ data: attribution }, { data: consent }, auth] = await Promise.all([
    admin.from("signup_attribution").select("channel,method").eq("user_id", id).maybeSingle<{ channel: string; method: string | null }>(),
    admin.from("email_consents").select("id").eq("user_id", id).eq("scope", "marketing").limit(1),
    admin.auth.admin.getUserById(id).catch(() => null),
  ]);
  const user = auth && "data" in auth ? auth.data.user : null;
  return build(profile, org, categories, regions, {
    emailVerified: user ? Boolean(user.email_confirmed_at) : null,
    channel: attribution?.channel, method: attribution?.method,
    marketing: consent ? consent.length > 0 : null,
  });
}
