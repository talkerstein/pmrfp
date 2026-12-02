/**
 * Advertiser self-service data. Every function takes the advertiser id that
 * came from the signed-in user's own membership row (lib/ads/auth), never an
 * id from the browser, and every query filters on it.
 */
import { createHash } from "node:crypto";
import type { D1Binding } from "@/lib/d1/contracts";
import { checkSponsorCopy, COPY_PROBLEM_TEXT, type CopyProblem } from "@/lib/sponsors/model";
import type { AdPlan } from "./config";
import { assertAssets } from "./assets";
import { clampPct, type ImageFit } from "./creative-shape";
import { checkDestination, checkLinkTags, DESTINATION_TEXT, LINK_TAG_TEXT, type LinkTag, normalizeDomain, parseLinkTags, type TrackingMode } from "./destination";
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
  /** Optional picture: one upload, cut to each aspect ratio (lib/ads/creative-shape). */
  imageAssetId?: string | null;
  imageFocalX?: number;
  imageFocalY?: number;
  imageFit?: ImageFit;
  /** Empty = decorative (the headline next to it carries the message). */
  imageAlt?: string | null;
  logoAssetId?: string | null;
  /** "pmrfp" = PMRFP adds its utm_ tags; "own" = only the advertiser's tags. */
  trackingMode?: TrackingMode;
  linkTags?: LinkTag[];
}

/** The stored shape: every optional field filled, so hashing and inserts never disagree. */
export function creativeDefaults(c: CreativeInput): Required<CreativeInput> {
  const image = c.imageAssetId || null;
  return {
    ...c,
    headline: c.headline.trim(), body: c.body.trim(), ctaLabel: c.ctaLabel.trim(), destinationUrl: c.destinationUrl.trim(),
    imageAssetId: image,
    imageFocalX: image ? clampPct(c.imageFocalX ?? 50) : 50,
    imageFocalY: image ? clampPct(c.imageFocalY ?? 50) : 50,
    imageFit: image && c.imageFit === "contain" ? "contain" : "cover",
    imageAlt: image ? (c.imageAlt ?? "").trim().slice(0, 140) || null : null,
    logoAssetId: c.logoAssetId || null,
    trackingMode: c.trackingMode === "own" ? "own" : "pmrfp",
    linkTags: (c.linkTags ?? []).map(([k, v]) => [k.trim(), v] as LinkTag),
  };
}

/** A stored creative version row back into the input shape (admin review, previews, the edit form). */
export function creativeFromRow(r: Record<string, unknown>): Required<CreativeInput> {
  const cta = String(r.cta_type ?? "");
  const lang = String(r.language ?? "en");
  return creativeDefaults({
    headline: String(r.headline ?? ""), body: String(r.body ?? ""), ctaLabel: String(r.cta_label ?? ""), destinationUrl: String(r.destination_url ?? ""),
    ctaType: cta === "supplier_visit" || cta === "trade_account" ? cta : "materials_quote",
    language: lang === "fr" || lang === "es" ? lang : "en",
    branchId: (r.branch_id as string) || null,
    imageAssetId: (r.image_asset_id as string) || null,
    imageFocalX: Number(r.image_focal_x ?? 50),
    imageFocalY: Number(r.image_focal_y ?? 50),
    imageFit: r.image_fit === "contain" ? "contain" : "cover",
    imageAlt: (r.image_alt as string) ?? null,
    logoAssetId: (r.logo_asset_id as string) || null,
    trackingMode: r.tracking_mode === "own" ? "own" : "pmrfp",
    linkTags: parseLinkTags(r.link_tags),
  });
}

export type CreativeProblem = { field: string; message: string };


/** Same rules for advertiser drafts and admin review. */
export function checkCreative(c: CreativeInput, supplierName: string, approvedDomain: string | null, regionCodeOfCampaign: string): CreativeProblem[] {
  const out: CreativeProblem[] = [];
  for (const p of checkDestination(c.destinationUrl, approvedDomain)) out.push({ field: "destinationUrl", message: DESTINATION_TEXT[p] });
  const copy = checkSponsorCopy({ name: supplierName, url: c.destinationUrl, headline: c.headline, message: c.body, cta: c.ctaLabel, ...(c.language === "fr" ? { headlineFr: c.headline, messageFr: c.body, ctaFr: c.ctaLabel } : {}) })
    .filter((p: CopyProblem) => p !== "url" && p !== "french_required" && p !== "french_length");
  for (const p of copy) out.push({ field: p.startsWith("headline") ? "headline" : p.startsWith("message") ? "body" : p.startsWith("cta") ? "ctaLabel" : "copy", message: COPY_PROBLEM_TEXT[p] });
  if (regionCodeOfCampaign === "QC" && c.language === "en") out.push({ field: "language", message: "Québec placements need a French version of the ad (language: French)." });
  const d = creativeDefaults(c);
  for (const t of checkLinkTags(d.linkTags, d.destinationUrl, d.trackingMode)) {
    const tag = t.index === null ? "" : `Tag “${d.linkTags[t.index][0] || t.index + 1}”: `;
    out.push({ field: "linkTags", message: `${tag}${LINK_TAG_TEXT[t.problem]}` });
  }
  if (d.imageAlt && /https?:|www\./i.test(d.imageAlt)) out.push({ field: "imageAlt", message: "The image description cannot contain a web address." });
  return out;
}

const contentHash = (input: CreativeInput) => {
  const c = creativeDefaults(input);
  return createHash("sha256")
    .update(JSON.stringify([c.headline, c.body, c.ctaType, c.ctaLabel, c.destinationUrl, c.language, c.branchId, c.imageAssetId, c.imageFocalX, c.imageFocalY, c.imageFit, c.imageAlt, c.logoAssetId, c.trackingMode, c.linkTags]))
    .digest("hex");
};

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
  await assertAssets(db, m.advertiserId, input.creative);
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

function creativeInsert(db: D1Binding, campaignId: string, version: number, input: CreativeInput, actorId: string, at: string) {
  const c = creativeDefaults(input);
  return insert(db, "ad_creative_versions", {
    id: newId(), campaign_id: campaignId, version, headline: c.headline, body: c.body, cta_type: c.ctaType, cta_label: c.ctaLabel,
    destination_url: c.destinationUrl, branch_id: c.branchId, language: c.language, logo_asset_id: c.logoAssetId, image_asset_id: c.imageAssetId,
    image_focal_x: c.imageFocalX, image_focal_y: c.imageFocalY, image_fit: c.imageFit, image_alt: c.imageAlt, tracking_mode: c.trackingMode,
    link_tags: JSON.stringify(c.linkTags), claims: "[]", content_hash: contentHash(c), review_status: "draft", created_by: actorId, created_at: at,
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
  await assertAssets(db, m.advertiserId, c);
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

/** Plain objects (not driver rows), so pages can hand them to client components. */
export async function branchesOf(db: D1Binding, advertiserId: string) {
  const rows = await all<{ id: string; name: string; region_code: string; city: string | null }>(db, "SELECT id, name, region_code, city FROM ad_branches WHERE advertiser_id = ? ORDER BY created_at", advertiserId);
  return rows.map(({ id, name, region_code, city }) => ({ id, name, region_code, city }));
}

export async function inquiriesOf(db: D1Binding, advertiserId: string) {
  return all(db, `SELECT i.id, i.created_at, i.status, i.requester_name, i.requester_email, i.requester_phone, i.company, i.project_area, i.project_reference, i.requirements, i.timing,
      i.contact_method, i.marketing_opt_in, i.placement, i.campaign_id, i.environment, i.valid,
      (SELECT COUNT(*) FROM ad_sales_reports s WHERE s.inquiry_id = i.id) AS sales
    FROM ad_inquiries i WHERE i.advertiser_id = ? AND i.status <> 'spam_review' ORDER BY i.created_at DESC LIMIT 200`, advertiserId);
}
