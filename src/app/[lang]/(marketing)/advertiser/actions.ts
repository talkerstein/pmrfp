"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getLang } from "@/i18n/server";
import { localizePath } from "@/i18n/config";
import { isVpsLiveCustomerAuth } from "@/lib/d1/staging-config";
import { addCreativeVersion, canBill, canEdit, createAdvertiser, createCampaign, type CreativeInput, setDeliveryPaused, submitForReview } from "@/lib/ads/advertiser";
import { requireAdvertiserArea, requireMembership } from "@/lib/ads/auth";
import { beginCheckout, cancelAtPeriodEnd, simulateTestPayment } from "@/lib/ads/checkout";
import type { AdPlan } from "@/lib/ads/config";
import type { AdCountry } from "@/lib/ads/geo";
import { reportSale, setInquiryStatus } from "@/lib/ads/inquiries";
import { clampPct } from "@/lib/ads/creative-shape";
import { parseLinkTags } from "@/lib/ads/destination";
import { AdsError } from "@/lib/ads/store";
import { UUID } from "@/lib/d1/contracts";

const s = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const L = (p: string) => localizePath(p, getLang());

function back(path: string, kind: "ok" | "error", message: string): never {
  redirect(`${L(path)}${path.includes("?") ? "&" : "?"}${kind}=${encodeURIComponent(message.slice(0, 300))}`);
}

function failure(error: unknown, path: string): never {
  if (error instanceof AdsError) back(path, "error", error.message === error.code ? "That action is not allowed right now." : error.message);
  throw error;
}

async function origin() {
  if (isVpsLiveCustomerAuth()) return "https://pmrfp.com";
  const h = await headers();
  return `${h.get("x-forwarded-proto") ?? "http"}://${h.get("x-forwarded-host") ?? h.get("host")}`;
}

const uuidOrNull = (v: string) => (UUID.test(v) ? v : null);

/**
 * The creative fields from the composer form. Ids are only shape-checked
 * here; createCampaign and addCreativeVersion check that each asset belongs
 * to the signed-in member's advertiser, never to an id the browser sent.
 */
function creativeFrom(f: FormData): CreativeInput {
  const cta = s(f, "ctaType");
  const lang = s(f, "language");
  return {
    headline: s(f, "headline"), body: s(f, "body"), ctaLabel: s(f, "ctaLabel"), destinationUrl: s(f, "destinationUrl"),
    ctaType: cta === "supplier_visit" || cta === "trade_account" ? cta : "materials_quote",
    language: lang === "fr" || lang === "es" ? lang : "en",
    branchId: s(f, "branchId") || null,
    imageAssetId: uuidOrNull(s(f, "imageAssetId")),
    imageFocalX: clampPct(Number(s(f, "imageFocalX") || 50)),
    imageFocalY: clampPct(Number(s(f, "imageFocalY") || 50)),
    imageFit: s(f, "imageFit") === "contain" ? "contain" : "cover",
    imageAlt: s(f, "imageAlt") || null,
    logoAssetId: uuidOrNull(s(f, "logoAssetId")),
    trackingMode: s(f, "trackingMode") === "own" ? "own" : "pmrfp",
    linkTags: parseLinkTags(String(f.get("linkTags") ?? "[]").slice(0, 8000)),
  };
}

export async function setupAction(f: FormData) {
  const { session, db, membership } = await requireAdvertiserArea();
  if (membership) back("/advertiser", "error", "You already have an advertiser account.");
  const orgId = session.organization?.id;
  if (!orgId) back("/advertiser", "error", "Your account needs a company profile first.");
  try {
    await createAdvertiser(db, {
      organizationId: orgId, userId: session.userId, displayName: s(f, "displayName"), approvedDomain: s(f, "approvedDomain"), country: (s(f, "country") === "US" ? "US" : "CA") as AdCountry,
      branch: { name: s(f, "branchName"), region: s(f, "branchRegion"), city: s(f, "branchCity"), markets: s(f, "markets").split(/[,\n]/), inquiryEmail: s(f, "inquiryEmail"), publicPhone: s(f, "publicPhone"), delivery: f.get("delivery") === "on", pickup: f.get("pickup") === "on" },
      families: f.getAll("families").map(String),
    });
  } catch (error) {
    failure(error, "/advertiser");
  }
  back("/advertiser", "ok", "Advertiser account created. Next: create your first campaign.");
}

export async function createCampaignAction(f: FormData) {
  const { db, membership, session } = await requireMembership();
  let id = "";
  try {
    id = await createCampaign(db, membership, session.userId, {
      name: s(f, "name"), objective: "materials_quote", country: membership.country, region: s(f, "region"), trade: s(f, "trade"),
      plan: (s(f, "plan") === "monthly" ? "monthly" : "pilot_30d") as AdPlan, creative: creativeFrom(f),
    });
  } catch (error) {
    failure(error, "/advertiser/campaigns/new");
  }
  back(`/advertiser/campaigns/${id}`, "ok", "Draft saved. Check the previews, then submit it for review.");
}

export async function submitReviewAction(f: FormData) {
  const { db, membership, session } = await requireMembership();
  const id = s(f, "campaignId");
  try {
    await submitForReview(db, membership, id, session.userId);
  } catch (error) {
    failure(error, `/advertiser/campaigns/${id}`);
  }
  revalidatePath(L(`/advertiser/campaigns/${id}`));
  back(`/advertiser/campaigns/${id}`, "ok", "Submitted. PMRFP reviews ads before anything can be reserved or paid.");
}

export async function newVersionAction(f: FormData) {
  const { db, membership, session } = await requireMembership();
  const id = s(f, "campaignId");
  let version = 0;
  try {
    version = await addCreativeVersion(db, membership, id, session.userId, creativeFrom(f));
  } catch (error) {
    failure(error, `/advertiser/campaigns/${id}`);
  }
  back(`/advertiser/campaigns/${id}`, "ok", `Saved as version ${version}. Submit it for review; your approved version keeps running meanwhile.`);
}

export async function payAction(f: FormData) {
  const { db, membership, session } = await requireMembership();
  const id = s(f, "campaignId");
  if (!canBill(membership.role)) back(`/advertiser/campaigns/${id}`, "error", "Only billing or admin members can pay.");
  let url = "";
  try {
    url = (await beginCheckout(db, { advertiserId: membership.advertiserId, campaignId: id, actorId: session.userId, origin: await origin(), lang: getLang() })).url;
  } catch (error) {
    failure(error, `/advertiser/campaigns/${id}`);
  }
  redirect(url);
}

export async function simulatePaymentAction(f: FormData) {
  const { db, membership } = await requireMembership();
  const id = s(f, "campaignId");
  let result = "";
  try {
    result = await simulateTestPayment(db, membership.advertiserId, s(f, "billingPeriodId"));
  } catch (error) {
    failure(error, `/advertiser/campaigns/${id}`);
  }
  back(`/advertiser/campaigns/${id}`, result === "applied" || result === "already_applied" ? "ok" : "error",
    result === "applied" ? "TEST payment recorded (simulated, no money moved). The slot is reserved." : result === "late_payment_conflict" ? "The hold had expired and another supplier took the slot. PMRFP would refund this payment." : `Payment result: ${result}`);
}

export async function pauseAction(f: FormData) {
  const { db, membership, session } = await requireMembership();
  const id = s(f, "campaignId");
  const paused = s(f, "paused") === "1";
  try {
    await setDeliveryPaused(db, membership, id, paused, session.userId);
  } catch (error) {
    failure(error, `/advertiser/campaigns/${id}`);
  }
  back(`/advertiser/campaigns/${id}`, "ok", paused ? "Paused. Your slot and billing are unchanged." : "Resumed.");
}

export async function cancelAction(f: FormData) {
  const { db, membership } = await requireMembership();
  const id = s(f, "campaignId");
  if (!canBill(membership.role)) back(`/advertiser/campaigns/${id}`, "error", "Only billing or admin members can change billing.");
  const cancel = s(f, "cancel") === "1";
  try {
    await cancelAtPeriodEnd(db, membership.advertiserId, id, cancel);
  } catch (error) {
    failure(error, `/advertiser/campaigns/${id}`);
  }
  back(`/advertiser/campaigns/${id}`, "ok", cancel ? "Cancelled at the end of the paid period. Your ad runs until then." : "Cancellation undone.");
}

export async function inquiryStatusAction(f: FormData) {
  const { db, membership, session } = await requireMembership();
  if (!canEdit(membership.role) && !canBill(membership.role)) back("/advertiser/inquiries", "error", "Viewers cannot change requests.");
  try {
    await setInquiryStatus(db, membership.advertiserId, s(f, "inquiryId"), s(f, "status"), session.userId, s(f, "note") || null);
  } catch (error) {
    failure(error, "/advertiser/inquiries");
  }
  back("/advertiser/inquiries", "ok", "Updated.");
}

export async function saleAction(f: FormData) {
  const { db, membership, session } = await requireMembership();
  const amount = s(f, "amount");
  try {
    await reportSale(db, membership.advertiserId, s(f, "inquiryId"), {
      reference: s(f, "reference"), outcomeDate: s(f, "outcomeDate"), currency: s(f, "currency") === "USD" ? "USD" : "CAD",
      amountMinor: amount ? Math.round(Number(amount.replace(/[^0-9.]/g, "")) * 100) : null,
    }, session.userId);
  } catch (error) {
    failure(error, "/advertiser/inquiries");
  }
  back("/advertiser/inquiries", "ok", "Sale recorded as supplier-reported.");
}
