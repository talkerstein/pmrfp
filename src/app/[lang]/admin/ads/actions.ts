"use server";

import { redirect } from "next/navigation";
import { getLang } from "@/i18n/server";
import { localizePath } from "@/i18n/config";
import { requireAdsAdmin } from "@/lib/ads/auth";
import { reviewCreative, setEmergencyDisabled, setPlacementFlag } from "@/lib/ads/admin";
import { reconcileCheckout } from "@/lib/ads/checkout";
import { AdsError } from "@/lib/ads/store";

const s = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const go = (path: string, kind: "ok" | "error", msg: string): never => redirect(`${localizePath(path, getLang())}?${kind}=${encodeURIComponent(msg.slice(0, 300))}`);
const fail = (error: unknown, path: string): never => {
  if (error instanceof AdsError) go(path, "error", error.message);
  throw error;
};

export async function reviewAction(f: FormData) {
  const { db, session } = await requireAdsAdmin();
  const campaignId = s(f, "campaignId");
  const decision = s(f, "decision") === "approved" ? "approved" : "changes_requested";
  try {
    await reviewCreative(db, session.userId, campaignId, s(f, "creativeId"), decision, f.getAll("reasons").map(String), s(f, "note") || null);
  } catch (error) {
    fail(error, `/admin/ads/review/${campaignId}`);
  }
  go("/admin/ads", "ok", decision === "approved" ? "Approved. The supplier can now reserve and pay." : "Changes requested.");
}

export async function placementAction(f: FormData) {
  const { db, session } = await requireAdsAdmin();
  try {
    await setPlacementFlag(db, session.userId, s(f, "placement"), s(f, "enabled") === "1", s(f, "reason") || null);
  } catch (error) {
    fail(error, "/admin/ads");
  }
  go("/admin/ads", "ok", "Placement updated.");
}

export async function emergencyAction(f: FormData) {
  const { db, session } = await requireAdsAdmin();
  try {
    await setEmergencyDisabled(db, session.userId, s(f, "campaignId"), s(f, "disabled") === "1", s(f, "reason"));
  } catch (error) {
    fail(error, "/admin/ads");
  }
  go("/admin/ads", "ok", s(f, "disabled") === "1" ? "Campaign stopped." : "Campaign allowed again.");
}

export async function reconcileAction(f: FormData) {
  const { db } = await requireAdsAdmin();
  let result = "";
  try {
    result = await reconcileCheckout(db, s(f, "sessionId"), null);
  } catch (error) {
    fail(error, "/admin/ads");
  }
  go("/admin/ads", "ok", `Reconciled with Stripe: ${result}.`);
}
