"use server";

/**
 * Server actions for the referral program.
 *
 * TWO lanes:
 *  - PROJECT referral → public credit on the RFP once it is published, plus
 *    the Top Connectors leaderboard. No cash.
 *  - TRADE referral → PMRFP reaches out to the trade on the referrer's
 *    behalf so they can get found and bid on work. No cash.
 *
 * Referral rewards are OFF (owner decision, Dec 15, 2026). No fee is
 * promised or paid on either lane, and nothing here may say otherwise.
 *
 * Persistence: email-driven for v1. Admin manually triages each referral.
 */
import { headers } from "next/headers";
import { projectReferralSchema, tradeReferralSchema } from "@/lib/validations";
import {
  sendAdminReferral,
  sendAdminTradeReferral,
  sendReferralConfirmation,
  sendTradeReferralConfirmation,
} from "@/lib/email/send";
import { checkRateLimitByIp, checkRecipientLimit } from "@/lib/rate-limit";
import { trackEvent } from "@/lib/analytics";
import { syncProjectReferralToGhl, syncTradeReferralToGhl } from "@/lib/ghl/sync";

export interface ReferralActionState {
  error?: string;
  success?: string;
}

async function ip(): Promise<string> {
  const h = await headers();
  return (
    h.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    h.get("x-real-ip") ||
    h.get("cf-connecting-ip") ||
    "unknown"
  );
}

/**
 * PROJECT referral lane — anyone introduces a project. The referrer gets
 * public credit when the RFP is published live. No cash.
 */
export async function submitReferralAction(
  _prev: ReferralActionState,
  formData: FormData,
): Promise<ReferralActionState> {
  if (await checkRateLimitByIp(await ip(), "referral")) {
    return { error: "Too many submissions. Please wait a minute and try again." };
  }

  const parsed = projectReferralSchema.safeParse({
    projectDescription: formData.get("projectDescription"),
    projectCity: formData.get("projectCity"),
    projectProvince: formData.get("projectProvince"),
    projectCategory: formData.get("projectCategory") ?? "",
    projectPropertyType: formData.get("projectPropertyType") ?? "",
    ownerName: formData.get("ownerName") ?? "",
    ownerEmail: formData.get("ownerEmail") ?? "",
    ownerPhone: formData.get("ownerPhone") ?? "",
    referrerName: formData.get("referrerName"),
    referrerEmail: formData.get("referrerEmail"),
    referrerPhone: formData.get("referrerPhone") ?? "",
    referrerAffiliation: formData.get("referrerAffiliation") ?? "",
    permission: formData.get("permission") === "on",
    company_website: formData.get("company_website") ?? "",
  });

  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Please complete the required fields.",
    };
  }

  if (parsed.data.company_website && parsed.data.company_website.length > 0) {
    return { success: "Thanks — we received your referral and will be in touch." };
  }

  const d = parsed.data;
  const confirm = !(await checkRecipientLimit(d.referrerEmail));
  await Promise.all([
    sendAdminReferral({
      projectDescription: d.projectDescription,
      projectCity: d.projectCity,
      projectProvince: d.projectProvince,
      projectCategory: d.projectCategory || undefined,
      ownerName: d.ownerName || undefined,
      ownerEmail: d.ownerEmail || undefined,
      ownerPhone: d.ownerPhone || undefined,
      referrerName: d.referrerName,
      referrerEmail: d.referrerEmail,
      referrerPhone: d.referrerPhone || undefined,
      referrerAffiliation: d.referrerAffiliation || undefined,
    }),
    ...(confirm ? [sendReferralConfirmation(d.referrerEmail)] : []),
  ]);

  await trackEvent("project_referred" as never, {
    city: d.projectCity,
    province: d.projectProvince,
    hasOwnerContact: !!(d.ownerEmail || d.ownerPhone),
    hasAffiliation: !!d.referrerAffiliation,
  });

  await syncProjectReferralToGhl({
    referrerEmail: d.referrerEmail,
    referrerName: d.referrerName,
    referrerPhone: d.referrerPhone || undefined,
    referrerAffiliation: d.referrerAffiliation || undefined,
    projectCity: d.projectCity,
    projectProvince: d.projectProvince,
  });

  return {
    success:
      "Thanks for the referral. We'll review within one business day and reach out to you or the property contact next. When the RFP goes live, you'll get public credit on the listing + a spot on the Top Connectors leaderboard.",
  };
}

/**
 * TRADE referral lane — an introduction. PMRFP reaches out to the trade on
 * the referrer's behalf. No referral fee (rewards are off since Dec 15, 2026).
 * The success text below must match miscClient referForm.server.tradeSuccess.
 */
export async function submitTradeReferralAction(
  _prev: ReferralActionState,
  formData: FormData,
): Promise<ReferralActionState> {
  if (await checkRateLimitByIp(await ip(), "referral")) {
    return { error: "Too many submissions. Please wait a minute and try again." };
  }

  const parsed = tradeReferralSchema.safeParse({
    tradeCompanyName: formData.get("tradeCompanyName"),
    tradeCategory: formData.get("tradeCategory") ?? "",
    tradeCity: formData.get("tradeCity"),
    tradeProvince: formData.get("tradeProvince"),
    tradeContactName: formData.get("tradeContactName") ?? "",
    tradeContactEmail: formData.get("tradeContactEmail") ?? "",
    tradeContactPhone: formData.get("tradeContactPhone") ?? "",
    tradeWebsite: formData.get("tradeWebsite") ?? "",
    whyThemNote: formData.get("whyThemNote") ?? "",
    referrerName: formData.get("referrerName"),
    referrerEmail: formData.get("referrerEmail"),
    referrerPhone: formData.get("referrerPhone") ?? "",
    referrerAffiliation: formData.get("referrerAffiliation") ?? "",
    permission: formData.get("permission") === "on",
    company_website: formData.get("company_website") ?? "",
  });

  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Please complete the required fields.",
    };
  }

  if (parsed.data.company_website && parsed.data.company_website.length > 0) {
    return { success: "Thanks — we received your referral and will be in touch." };
  }

  const d = parsed.data;
  const confirm = !(await checkRecipientLimit(d.referrerEmail));
  await Promise.all([
    sendAdminTradeReferral({
      tradeCompanyName: d.tradeCompanyName,
      tradeCategory: d.tradeCategory || undefined,
      tradeCity: d.tradeCity,
      tradeProvince: d.tradeProvince,
      tradeContactName: d.tradeContactName || undefined,
      tradeContactEmail: d.tradeContactEmail || undefined,
      tradeContactPhone: d.tradeContactPhone || undefined,
      tradeWebsite: d.tradeWebsite || undefined,
      whyThemNote: d.whyThemNote || undefined,
      referrerName: d.referrerName,
      referrerEmail: d.referrerEmail,
      referrerPhone: d.referrerPhone || undefined,
      referrerAffiliation: d.referrerAffiliation || undefined,
    }),
    ...(confirm ? [sendTradeReferralConfirmation(d.referrerEmail)] : []),
  ]);

  await trackEvent("trade_referred" as never, {
    city: d.tradeCity,
    province: d.tradeProvince,
    hasTradeContact: !!(d.tradeContactEmail || d.tradeContactPhone),
    hasAffiliation: !!d.referrerAffiliation,
  });

  await syncTradeReferralToGhl({
    referrerEmail: d.referrerEmail,
    referrerName: d.referrerName,
    referrerPhone: d.referrerPhone || undefined,
    referrerAffiliation: d.referrerAffiliation || undefined,
    tradeCompanyName: d.tradeCompanyName,
    tradeCategory: d.tradeCategory || undefined,
    tradeCity: d.tradeCity,
    tradeProvince: d.tradeProvince,
    tradeContactName: d.tradeContactName || undefined,
    tradeContactEmail: d.tradeContactEmail || undefined,
    tradeContactPhone: d.tradeContactPhone || undefined,
  });

  return {
    success:
      "Thanks for the referral. We'll review within one business day and reach out to you or the trade contact next.",
  };
}
