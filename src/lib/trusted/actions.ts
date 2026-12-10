"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getSession, type SessionContext } from "@/lib/access/access";
import { createServiceClient } from "@/lib/supabase/service";
import { isServiceConfigured } from "@/lib/supabase/config";
import { isVpsLiveCustomerAuth } from "@/lib/d1/staging-config";
import { isVpsTrustedTradeSaved, reorderVpsTrustedTrades, toggleVpsTrustedTrade, updateVpsTrustedNote, updateVpsTrustedPage } from "./native";
import { isRealtorPro } from "./data";
import { FREE_LIMIT, TRUSTED_ROLES, applyOrder, canAddTrade, handleFromName, normalizeHandle } from "./rules";

export interface ToggleResult {
  saved?: boolean;
  error?: string;
  /** The free limit was hit: show the upgrade. */
  limit?: boolean;
  handle?: string;
}

export interface PageFormState {
  error?: string;
  success?: string;
}

type Owner = { session: SessionContext; admin: SupabaseClient | null } | { error: string };

/** A signed-in realtor or property manager, plus the service client for writes. */
async function owner(): Promise<Owner> {
  const session = await getSession();
  if (!session) return { error: "Sign in to save trades to your page." };
  if (!(TRUSTED_ROLES as readonly string[]).includes(session.profile.primary_role)) {
    return { error: "Trusted-trades pages are for realtors and property managers." };
  }
  if (isVpsLiveCustomerAuth()) return { session, admin: null };
  if (!isServiceConfigured()) return { error: "This isn't available right now." };
  return { session, admin: createServiceClient() };
}

function refresh(handle: string) {
  revalidatePath(`/trusted/${handle}`);
  // The one-service links under it (/trusted/<handle>/<service>).
  revalidatePath("/[lang]/trusted/[handle]/[service]", "page");
  revalidatePath(`/embed/trusted/${handle}`);
  revalidatePath("/pm-dashboard/saved-vendors");
}

/** The owner's page, created on their first save (handle from their name). */
async function ensureList(admin: SupabaseClient, session: SessionContext): Promise<{ handle: string } | { error: string }> {
  const { data: existing, error: readErr } = await admin
    .from("trusted_lists")
    .select("handle")
    .eq("owner_id", session.userId)
    .maybeSingle<{ handle: string }>();
  if (readErr) return { error: "Trusted-trades pages aren't switched on yet. Try again soon." };
  if (existing) return { handle: existing.handle };

  const base = handleFromName(session.profile.full_name, session.organization?.name);
  const displayName = (session.profile.full_name?.trim() || session.organization?.name || "My trusted trades").slice(0, 80);
  for (let attempt = 0; attempt < 5; attempt++) {
    const handle = attempt === 0 ? base : `${base.slice(0, 34)}-${Math.random().toString(36).slice(2, 6)}`;
    const { error } = await admin.from("trusted_lists").insert({
      owner_id: session.userId,
      organization_id: session.organization?.id ?? null,
      handle,
      display_name: displayName.length >= 2 ? displayName : "My trusted trades",
      brokerage: session.organization?.name?.slice(0, 80) ?? null,
    });
    if (!error) return { handle };
    if (!/duplicate|unique/i.test(error.message)) break;
  }
  return { error: "Could not create your page. Please try again." };
}

/** Save a trade to the owner's page, or remove it if it's already there. */
export async function toggleTrustedTradeAction(organizationId: string): Promise<ToggleResult> {
  if (!z.uuid().safeParse(organizationId).success) return { error: "Unknown company." };
  const o = await owner();
  if ("error" in o) return { error: o.error };
  const { session, admin } = o;
  if (!admin) {
    try {
      const { slug, ...result } = await toggleVpsTrustedTrade(session, organizationId);
      if (slug) revalidatePath(`/directory/${slug}`);
      if (result.handle) refresh(result.handle);
      return result;
    } catch {
      return { error: "Could not save that company. Please try again." };
    }
  }
  const list = await ensureList(admin, session);
  if ("error" in list) return { error: list.error };

  const [{ data: existing }, { data: org }] = await Promise.all([
    admin
      .from("trusted_list_items")
      .select("organization_id")
      .eq("owner_id", session.userId)
      .eq("organization_id", organizationId)
      .maybeSingle(),
    admin
      .from("organizations")
      .select("slug,organization_type,profile_status")
      .eq("id", organizationId)
      .maybeSingle<{ slug: string; organization_type: string; profile_status: string }>(),
  ]);
  // The trade's profile shows "Recommended by …"; refresh it too.
  if (org?.slug) revalidatePath(`/directory/${org.slug}`);
  if (existing) {
    await admin.from("trusted_list_items").delete().eq("owner_id", session.userId).eq("organization_id", organizationId);
    refresh(list.handle);
    return { saved: false, handle: list.handle };
  }

  if (!org || org.profile_status !== "approved" || !["trade_company", "supplier"].includes(org.organization_type)) {
    return { error: "That company isn't listed in the directory." };
  }
  const [{ count }, pro] = await Promise.all([
    admin.from("trusted_list_items").select("organization_id", { count: "exact", head: true }).eq("owner_id", session.userId),
    isRealtorPro(session.organization?.id ?? null),
  ]);
  if (!canAddTrade(count ?? 0, pro)) {
    return {
      error: `A free page holds ${FREE_LIMIT} trades. Realtor Pro makes it unlimited.`,
      limit: true,
      handle: list.handle,
    };
  }
  const { error } = await admin
    .from("trusted_list_items")
    .insert({ owner_id: session.userId, organization_id: organizationId, position: count ?? 0 });
  if (error) return { error: "Could not save that company. Please try again." };
  refresh(list.handle);
  return { saved: true, handle: list.handle };
}

/** The owner's one-line note on a trade ("Did the roof on my last 3 listings"). */
export async function updateTrustedNoteAction(organizationId: string, note: string): Promise<{ error?: string }> {
  if (!z.uuid().safeParse(organizationId).success) return { error: "Unknown company." };
  const o = await owner();
  if ("error" in o) return { error: o.error };
  const clean = note.trim().slice(0, 280);
  if (!o.admin) {
    try {
      const handle = await updateVpsTrustedNote(o.session.userId, organizationId, clean);
      if (!handle) return { error: "Save this trade first." };
      refresh(handle);
      return {};
    } catch {
      return { error: "Could not save the note." };
    }
  }
  const { data: list } = await o.admin
    .from("trusted_lists")
    .select("handle")
    .eq("owner_id", o.session.userId)
    .maybeSingle<{ handle: string }>();
  if (!list) return { error: "Save a trade first." };
  const { error } = await o.admin
    .from("trusted_list_items")
    .update({ note: clean || null })
    .eq("owner_id", o.session.userId)
    .eq("organization_id", organizationId);
  if (error) return { error: "Could not save the note." };
  refresh(list.handle);
  return {};
}

/**
 * The owner's order for the trades the editor shows. A free page shows its
 * first five, so the order decides which five clients see.
 */
export async function reorderTrustedTradesAction(organizationIds: string[]): Promise<{ error?: string }> {
  const failed = { error: "Could not save the order." };
  if (!z.array(z.uuid()).min(1).max(500).safeParse(organizationIds).success) return failed;
  const o = await owner();
  if ("error" in o) return { error: o.error };
  if (!o.admin) {
    try {
      const handle = await reorderVpsTrustedTrades(o.session.userId, organizationIds);
      if (!handle) return failed;
      refresh(handle);
      return {};
    } catch {
      return failed;
    }
  }
  const [{ data: list }, { data: items }] = await Promise.all([
    o.admin.from("trusted_lists").select("handle").eq("owner_id", o.session.userId).maybeSingle<{ handle: string }>(),
    o.admin.from("trusted_list_items").select("organization_id,position").eq("owner_id", o.session.userId),
  ]);
  const rows = ((items as { organization_id: string; position: number }[] | null) ?? []).sort(
    (a, b) => a.position - b.position || a.organization_id.localeCompare(b.organization_id),
  );
  const order = list ? applyOrder(rows.map((r) => r.organization_id), organizationIds) : null;
  if (!list || !order) return failed;
  const results = await Promise.all(
    order.map((id, position) =>
      o.admin!.from("trusted_list_items").update({ position }).eq("owner_id", o.session.userId).eq("organization_id", id),
    ),
  );
  if (results.some((r) => r.error)) return failed;
  refresh(list.handle);
  return {};
}

const pageSchema = z.object({
  handle: z.string().trim().min(3, "Pick a link of at least 3 characters.").max(40),
  displayName: z.string().trim().min(2, "Add your name.").max(80),
  brokerage: z.string().trim().max(80),
  headline: z.string().trim().max(160),
  contactPhone: z.string().trim().max(30),
  contactEmail: z.union([z.literal(""), z.email("That email doesn't look right.").max(120)]),
});

/** Page settings: link, name, brokerage, headline; contact details for Realtor Pro. */
export async function updateTrustedPageAction(_prev: PageFormState, formData: FormData): Promise<PageFormState> {
  const o = await owner();
  if ("error" in o) return { error: o.error };
  const { session, admin } = o;
  const parsed = pageSchema.safeParse({
    handle: formData.get("handle") ?? "",
    displayName: formData.get("displayName") ?? "",
    brokerage: formData.get("brokerage") ?? "",
    headline: formData.get("headline") ?? "",
    contactPhone: formData.get("contactPhone") ?? "",
    contactEmail: formData.get("contactEmail") ?? "",
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Please check the form." };
  const handle = normalizeHandle(parsed.data.handle);
  if (!handle) return { error: "Use 3 to 40 letters, numbers or dashes for your link." };

  if (!admin) {
    try {
      const result = await updateVpsTrustedPage(session, { ...parsed.data, handle, published: formData.get("published") === "on" });
      if (result.error) return { error: result.error };
      if (result.previousHandle && handle !== result.previousHandle) refresh(result.previousHandle);
      refresh(handle);
      return { success: "Saved." };
    } catch {
      return { error: "Could not save your page." };
    }
  }
  const list = await ensureList(admin, session);
  if ("error" in list) return { error: list.error };
  const pro = await isRealtorPro(session.organization?.id ?? null);
  const { error } = await admin
    .from("trusted_lists")
    .update({
      handle,
      display_name: parsed.data.displayName,
      brokerage: parsed.data.brokerage || null,
      headline: parsed.data.headline || null,
      // The contact button is a Realtor Pro feature; free pages don't store it.
      contact_phone: pro ? parsed.data.contactPhone || null : null,
      contact_email: pro ? parsed.data.contactEmail || null : null,
      published: formData.get("published") === "on",
    })
    .eq("owner_id", session.userId);
  if (error) {
    return { error: /duplicate|unique/i.test(error.message) ? "That link is taken. Try another." : "Could not save your page." };
  }
  if (handle !== list.handle) revalidatePath(`/trusted/${list.handle}`);
  refresh(handle);
  return { success: "Saved." };
}

/**
 * What the save button on a (statically cached) directory profile should show
 * for whoever is looking: owners see saved/unsaved, everyone else a sign-up
 * nudge (anon) or nothing (trades).
 */
export async function trustedStateAction(
  organizationId: string,
): Promise<{ viewer: "owner" | "anon" | "other"; saved: boolean }> {
  const session = await getSession();
  if (!session) return { viewer: "anon", saved: false };
  if (!(TRUSTED_ROLES as readonly string[]).includes(session.profile.primary_role)) return { viewer: "other", saved: false };
  if (!z.uuid().safeParse(organizationId).success) return { viewer: "owner", saved: false };
  if (isVpsLiveCustomerAuth()) {
    return { viewer: "owner", saved: await isVpsTrustedTradeSaved(session.userId, organizationId).catch(() => false) };
  }
  if (!isServiceConfigured()) return { viewer: "owner", saved: false };
  const { data } = await createServiceClient()
    .from("trusted_list_items")
    .select("organization_id")
    .eq("owner_id", session.userId)
    .eq("organization_id", organizationId)
    .maybeSingle();
  return { viewer: "owner", saved: Boolean(data) };
}
