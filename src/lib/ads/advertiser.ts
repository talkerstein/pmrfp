/**
 * Advertiser self-service data. Every function takes the advertiser id that
 * came from the signed-in user's own membership row (lib/ads/auth), never an
 * id from the browser, and every query filters on it.
 */
import { createHash } from "node:crypto";
import type { D1Binding } from "@/lib/d1/contracts";
import { checkSponsorCopy, COPY_PROBLEM_TEXT, type CopyProblem } from "@/lib/sponsors/model";
import type { AdPlan } from "./config";
import { checkDestination, type DestinationProblem, normalizeDomain } from "./destination";
import { type AdCountry, citySlug, regionCode } from "./geo";
import { inventoryKey, nationalKey } from "./inventory";
import { canTransition, type ConfigStatus } from "./lifecycle";
import { productFamily } from "./taxonomy";
import { AdsError, all, audit, commit, first, insert, invalidateDelivery, newId, nowIso, W } from "./store";

export type MemberRole = "viewer" | "editor" | "billing" | "admin";

export interface Membership {
  advertiserId: string;
  role: MemberRole;
  displayName: string;
  approvedDomain: string | null;
  country: AdCountry;
  status: string;
}

export async function membershipFor(db: D1Binding, userId: string): Promise<Membership | null> {
  const r = await first<{ advertiser_id: string; role: MemberRole; display_name: string; approved_domain: string | null; country: AdCountry; status: string }>(
    db,
    "SELECT m.advertiser_id, m.role, a.display_name, a.approved_domain, a.country, a.status FROM ad_advertiser_members m JOIN ad_advertisers a ON a.id = m.advertiser_id WHERE m.user_id = ? ORDER BY m.created_at LIMIT 1",
    userId,
  );
  return r ? { advertiserId: r.advertiser_id, role: r.role, displayName: r.display_name, approvedDomain: r.approved_domain, country: r.country, status: r.status } : null;
}

export function canEdit(role: MemberRole) {
  return role === "editor" || role === "admin";
}
export function canBill(role: MemberRole) {
  return role === "billing" || role === "admin";
}

export interface SetupInput {
  organizationId: string;
  userId: string;
  displayName: string;
  approvedDomain: string;
  country: AdCountry;
  branch: { name: string; region: string; city: string; markets: string[]; inquiryEmail: string; publicPhone: string; delivery: boolean; pickup: boolean };
  families: string[];
}

export async function createAdvertiser(db: D1Binding, s: SetupInput): Promise<string> {
  const domain = normalizeDomain(s.approvedDomain);
  const region = regionCode(s.country, s.branch.region);
  if (!s.displayName.trim() || s.displayName.length > 120) throw new AdsError("bad_input", "Company name is required.");
  if (!domain) throw new AdsError("bad_input", "Enter your company's website domain, for example example-supply.ca.");
  if (!region) throw new AdsError("bad_input", "Choose the branch's province or state.");
  if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(s.branch.inquiryEmail)) throw new AdsError("bad_input", "Enter the email address that should receive pricing requests.");
  const families = [...new Set(s.families)].filter((f) => productFamily(f));
  if (!families.length) throw new AdsError("bad_input", "Choose at least one product family you supply.");
  if (await first(db, "SELECT 1 AS x FROM ad_advertisers WHERE organization_id = ?", s.organizationId)) throw new AdsError("exists", "Your organization already has an advertiser account.");
  const id = newId();
  const at = nowIso();
  const markets = [...new Set(s.branch.markets.map((m) => citySlug(m)).filter((m): m is string => !!m))].slice(0, 50);
  await commit(db, [
    insert(db, "ad_advertisers", { id, organization_id: s.organizationId, display_name: s.displayName.trim().slice(0, 120), approved_domain: domain, country: s.country, status: "active", billing_customer_ref: null, created_at: at, updated_at: at }),
    insert(db, "ad_advertiser_members", { advertiser_id: id, user_id: s.userId, role: "admin", created_at: at }),
    insert(db, "ad_branches", {
      id: newId(), advertiser_id: id, name: s.branch.name.trim().slice(0, 120) || s.displayName.trim().slice(0, 120), country: s.country, region_code: region,
      city: s.branch.city.trim().slice(0, 80) || null, markets: JSON.stringify(markets), delivery_supported: s.branch.delivery ? 1 : 0, pickup_supported: s.branch.pickup ? 1 : 0,
      coverage_verified: 0, inquiry_email: s.branch.inquiryEmail.trim().slice(0, 200), public_phone: s.branch.publicPhone.trim().slice(0, 40) || null, created_at: at, updated_at: at,
    }),
    ...families.flatMap((f) => (productFamily(f)!.trades.map((t) => insert(db, "ad_product_mappings", { advertiser_id: id, product_family: f, trade: t, evidence_status: "advertiser_declared", created_at: at }, "", true)))),
    audit(db, { actorType: "advertiser", actorId: s.userId, action: "advertiser_created", subjectType: "advertiser", subjectId: id }),
  ]);
  return id;
}

export interface CreativeInput {
  headline: string;
  body: string;
  ctaType: "materials_quote" | "supplier_visit" | "trade_account";
  ctaLabel: string;
  destinationUrl: string;
  language: "en" | "fr" | "es";
  branchId: string | null;
}

export type CreativeProblem = { field: string; message: string };

const DEST_TEXT: Record<DestinationProblem, string> = {
  invalid: "The link is not a valid web address.",
  not_https: "The link must start with https://.",
  credentials: "The link must not contain a user name or password.",
  port: "The link must not use a custom port.",
  ip_literal: "Use your website's name, not an IP address.",
  internal_host: "The link must be a public website.",
  not_approved_domain: "The link must be on your approved website domain.",
  too_long: "The link is too long (500 characters at most).",
  redirector: "The link must go straight to your page, not through a redirect parameter.",
};

/** Same rules for advertiser drafts and admin review. */
export function checkCreative(c: CreativeInput, supplierName: string, approvedDomain: string | null, regionCodeOfCampaign: string): CreativeProblem[] {
  const out: CreativeProblem[] = [];
  for (const p of checkDestination(c.destinationUrl, approvedDomain)) out.push({ field: "destinationUrl", message: DEST_TEXT[p] });
  const copy = checkSponsorCopy({ name: supplierName, url: c.destinationUrl, headline: c.headline, message: c.body, cta: c.ctaLabel, ...(c.language === "fr" ? { headlineFr: c.headline, messageFr: c.body, ctaFr: c.ctaLabel } : {}) })
    .filter((p: CopyProblem) => p !== "url" && p !== "french_required" && p !== "french_length");
  for (const p of copy) out.push({ field: p.startsWith("headline") ? "headline" : p.startsWith("message") ? "body" : p.startsWith("cta") ? "ctaLabel" : "copy", message: COPY_PROBLEM_TEXT[p] });
  if (regionCodeOfCampaign === "QC" && c.language === "en") out.push({ field: "language", message: "Québec placements need a French version of the ad (language: French)." });
  return out;
}

const contentHash = (c: CreativeInput) => createHash("sha256").update(JSON.stringify([c.headline, c.body, c.ctaType, c.ctaLabel, c.destinationUrl, c.language, c.branchId])).digest("hex");

export interface CampaignInput {
  name: string;
  objective: "materials_quote" | "supplier_visit" | "trade_account" | "awareness";
  country: AdCountry;
  region: string; // province/state code or "*" for national
  trade: string;
  plan: AdPlan;
  creative: CreativeInput;
}

export async function createCampaign(db: D1Binding, m: Membership, actorId: string, input: CampaignInput): Promise<string> {
  if (!canEdit(m.role)) throw new AdsError("forbidden");
  if (input.country !== m.country) throw new AdsError("bad_input", "Campaigns run in your account's country.");
  const national = input.region === "*";
  const region = national ? "*" : regionCode(input.country, input.region);
  if (!region) throw new AdsError("bad_input", "Choose a province or state.");
  if (!/^[a-z0-9-]{1,60}$/.test(input.trade)) throw new AdsError("bad_input", "Choose a trade.");
  await assertBranch(db, m.advertiserId, input.creative.branchId);
  const problems = checkCreative(input.creative, m.displayName, m.approvedDomain, region);
  if (problems.length) throw new AdsError("creative_invalid", problems.map((p) => p.message).join(" "));
  const id = newId();
  const at = nowIso();
  const key = national ? nationalKey(input.country, input.trade) : inventoryKey(input.country, region, input.trade);
  await commit(db, [
    insert(db, "ad_campaigns", {
      id, advertiser_id: m.advertiserId, name: input.name.trim().slice(0, 120) || `${input.trade} ${region}`, objective: input.objective, country: input.country, region_code: region,
      trade: input.trade, scope: national ? "national" : "provincial", inventory_key: key, language: input.creative.language, plan: input.plan, start_date: null, end_date: null,
      offer_expires_at: null, targeting: JSON.stringify({ key, trade: input.trade, region, country: input.country }), targeting_version: 1, config_status: "draft",
      approved_creative_version_id: null, delivery_paused: 0, emergency_disabled: 0, created_by: actorId, created_at: at, updated_at: at,
    }),
    creativeInsert(db, id, 1, input.creative, actorId, at),
    audit(db, { actorType: "advertiser", actorId, action: "campaign_created", subjectType: "campaign", subjectId: id, details: { key } }),
  ]);
  return id;
}

function creativeInsert(db: D1Binding, campaignId: string, version: number, c: CreativeInput, actorId: string, at: string) {
  return insert(db, "ad_creative_versions", {
    id: newId(), campaign_id: campaignId, version, headline: c.headline.trim(), body: c.body.trim(), cta_type: c.ctaType, cta_label: c.ctaLabel.trim(),
    destination_url: c.destinationUrl.trim(), branch_id: c.branchId, language: c.language, logo_url: null, claims: "[]", content_hash: contentHash(c),
    review_status: "draft", created_by: actorId, created_at: at,
  });
}

async function assertBranch(db: D1Binding, advertiserId: string, branchId: string | null) {
  if (!branchId) return;
  if (!(await first(db, "SELECT 1 AS x FROM ad_branches WHERE id = ? AND advertiser_id = ?", branchId, advertiserId))) throw new AdsError("bad_input", "Choose one of your branches.");
}

/** A material change makes a NEW version (old versions never change). The approved version keeps serving until the new one is approved. */
export async function addCreativeVersion(db: D1Binding, m: Membership, campaignId: string, actorId: string, c: CreativeInput): Promise<number> {
  if (!canEdit(m.role)) throw new AdsError("forbidden");
  const camp = await first<{ region_code: string; config_status: ConfigStatus }>(db, "SELECT region_code, config_status FROM ad_campaigns WHERE id = ? AND advertiser_id = ?", campaignId, m.advertiserId);
  if (!camp) throw new AdsError("not_found");
  if (camp.config_status === "archived") throw new AdsError("archived");
  await assertBranch(db, m.advertiserId, c.branchId);
  const problems = checkCreative(c, m.displayName, m.approvedDomain, camp.region_code);
  if (problems.length) throw new AdsError("creative_invalid", problems.map((p) => p.message).join(" "));
  const last = await first<{ version: number; content_hash: string }>(db, "SELECT version, content_hash FROM ad_creative_versions WHERE campaign_id = ? ORDER BY version DESC LIMIT 1", campaignId);
  if (last?.content_hash === contentHash(c)) return last.version;
  const version = (last?.version ?? 0) + 1;
  const at = nowIso();
  await commit(db, [
    creativeInsert(db, campaignId, version, c, actorId, at),
    db.prepare(`UPDATE ad_creative_versions SET review_status = 'superseded' WHERE campaign_id = ? AND version < ? AND review_status IN ('draft','pending_review','changes_requested') AND ${W}`).bind(campaignId, version),
    db.prepare(`UPDATE ad_campaigns SET config_status = CASE WHEN config_status IN ('approved','pending_review','changes_requested') THEN 'draft' ELSE config_status END, language = ?, updated_at = ? WHERE id = ? AND advertiser_id = ? AND ${W}`).bind(c.language, at, campaignId, m.advertiserId),
    audit(db, { actorType: "advertiser", actorId, action: "creative_version_added", subjectType: "campaign", subjectId: campaignId, details: { version } }),
  ]);
  return version;
}

export async function submitForReview(db: D1Binding, m: Membership, campaignId: string, actorId: string) {
  if (!canEdit(m.role)) throw new AdsError("forbidden");
  const camp = await first<{ config_status: ConfigStatus }>(db, "SELECT config_status FROM ad_campaigns WHERE id = ? AND advertiser_id = ?", campaignId, m.advertiserId);
  if (!camp) throw new AdsError("not_found");
  const latest = await first<{ id: string; review_status: string }>(db, "SELECT id, review_status FROM ad_creative_versions WHERE campaign_id = ? ORDER BY version DESC LIMIT 1", campaignId);
  if (!latest || latest.review_status !== "draft") throw new AdsError("nothing_to_submit", "There is no new draft to submit.");
  const from = camp.config_status;
  if (from !== "draft" && !canTransition("config", from, "pending_review")) throw new AdsError("bad_transition");
  const at = nowIso();
  await commit(db, [
    db.prepare(`UPDATE ad_campaigns SET config_status = 'pending_review', updated_at = ? WHERE id = ? AND advertiser_id = ? AND ${W}`).bind(at, campaignId, m.advertiserId),
    db.prepare(`UPDATE ad_creative_versions SET review_status = 'pending_review' WHERE id = ? AND ${W}`).bind(latest.id),
    audit(db, { actorType: "advertiser", actorId, action: "submitted_for_review", subjectType: "campaign", subjectId: campaignId }),
  ]);
}

/** Pause is not cancel: billing and the slot are untouched; only delivery stops. */
export async function setDeliveryPaused(db: D1Binding, m: Membership, campaignId: string, paused: boolean, actorId: string) {
  if (!canEdit(m.role)) throw new AdsError("forbidden");
  if (!(await first(db, "SELECT 1 AS x FROM ad_campaigns WHERE id = ? AND advertiser_id = ?", campaignId, m.advertiserId))) throw new AdsError("not_found");
  await commit(db, [
    db.prepare(`UPDATE ad_campaigns SET delivery_paused = ?, updated_at = ? WHERE id = ? AND advertiser_id = ? AND ${W}`).bind(paused ? 1 : 0, nowIso(), campaignId, m.advertiserId),
    audit(db, { actorType: "advertiser", actorId, action: paused ? "delivery_paused" : "delivery_resumed", subjectType: "campaign", subjectId: campaignId }),
  ]);
  invalidateDelivery();
}

export async function listCampaigns(db: D1Binding, advertiserId: string) {
  return all(db, `SELECT c.*, r.status AS reservation_status, r.hold_expires_at, r.paid_through, r.release_at,
      (SELECT status FROM ad_billing_periods b WHERE b.campaign_id = c.id ORDER BY created_at DESC LIMIT 1) AS billing_status,
      (SELECT COUNT(*) FROM ad_inquiries i WHERE i.campaign_id = c.id) AS inquiries
    FROM ad_campaigns c LEFT JOIN ad_reservations r ON r.campaign_id = c.id AND r.status IN ('held','reserved','release_scheduled')
    WHERE c.advertiser_id = ? ORDER BY c.created_at DESC`, advertiserId);
}

/** One campaign with everything its page shows. advertiserId = null only for PMRFP admins. */
export async function campaignDetail(db: D1Binding, advertiserId: string | null, campaignId: string) {
  const campaign = await first<Record<string, unknown>>(db, `SELECT c.*, a.display_name, a.approved_domain FROM ad_campaigns c JOIN ad_advertisers a ON a.id = c.advertiser_id WHERE c.id = ? ${advertiserId ? "AND c.advertiser_id = ?" : ""}`, ...(advertiserId ? [campaignId, advertiserId] : [campaignId]));
  if (!campaign) return null;
  const [creatives, reviews, reservation, periods] = await Promise.all([
    all(db, "SELECT v.*, b.name AS branch_name FROM ad_creative_versions v LEFT JOIN ad_branches b ON b.id = v.branch_id WHERE v.campaign_id = ? ORDER BY v.version DESC", campaignId),
    all(db, "SELECT * FROM ad_reviews WHERE campaign_id = ? ORDER BY created_at DESC", campaignId),
    first(db, "SELECT * FROM ad_reservations WHERE campaign_id = ? ORDER BY created_at DESC LIMIT 1", campaignId),
    all(db, "SELECT * FROM ad_billing_periods WHERE campaign_id = ? ORDER BY created_at DESC", campaignId),
  ]);
  return { campaign, creatives, reviews, reservation, periods };
}

export async function branchesOf(db: D1Binding, advertiserId: string) {
  return all<{ id: string; name: string; region_code: string; city: string | null }>(db, "SELECT id, name, region_code, city FROM ad_branches WHERE advertiser_id = ? ORDER BY created_at", advertiserId);
}

export async function inquiriesOf(db: D1Binding, advertiserId: string) {
  return all(db, `SELECT i.id, i.created_at, i.status, i.requester_name, i.requester_email, i.requester_phone, i.company, i.project_area, i.project_reference, i.requirements, i.timing,
      i.contact_method, i.marketing_opt_in, i.placement, i.campaign_id, i.environment, i.valid,
      (SELECT COUNT(*) FROM ad_sales_reports s WHERE s.inquiry_id = i.id) AS sales
    FROM ad_inquiries i WHERE i.advertiser_id = ? AND i.status <> 'spam_review' ORDER BY i.created_at DESC LIMIT 200`, advertiserId);
}
