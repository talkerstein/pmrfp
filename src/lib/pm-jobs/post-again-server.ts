import "server-only";
import type { SessionContext } from "@/lib/access/access";
import { isDemoMode } from "@/lib/access/access";
import { UUID } from "@/lib/d1/contracts";
import { isVpsLiveCustomerAuth } from "@/lib/d1/staging-config";
import { readVpsOwnRfpForCopy } from "@/lib/d1/vps-rfp-copy";
import { GC_PACKAGE } from "@/lib/gc/packages";
import { createClient } from "@/lib/supabase/server";
import { buildPostAgainPrefill, type PostAgainChoices, type PostAgainPrefill, type PostAgainSource } from "./post-again";

/**
 * The new-RFP form's defaults for ?again=<id>: one of the manager's own
 * RFPs, copied with the dates left blank. Null when the id isn't theirs
 * (the form then opens as usual). Reads only; nothing is saved until the
 * manager submits the form.
 */
export async function postAgainDefaults(
  session: SessionContext,
  rfpId: string,
  choices: PostAgainChoices,
  notice: string,
): Promise<PostAgainPrefill | null> {
  if (!UUID.test(rfpId) || isDemoMode()) return null;
  try {
    const source = isVpsLiveCustomerAuth() ? await readVpsOwnRfpForCopy(session.userId, rfpId) : await readSupabase(session.userId, rfpId);
    return source ? buildPostAgainPrefill(source, choices, notice) : null;
  } catch (e) {
    console.error("[pm-jobs] post again", e instanceof Error ? e.message : e);
    return null;
  }
}

async function readSupabase(userId: string, rfpId: string): Promise<PostAgainSource | null> {
  const db = await createClient();
  const { data } = await db
    .from("rfp_posts")
    .select("title,summary,scope,requirements,submission_instructions,city,province,budget_min,budget_max,contact_name,contact_email,contact_phone,contact_visibility,source_type,regions(slug),property_types(slug),rfp_categories(trade_categories(slug))")
    .eq("id", rfpId)
    .eq("posted_by_user_id", userId)
    .maybeSingle();
  if (!data) return null;
  const r = data as unknown as Omit<PostAgainSource, "region_slug" | "property_type_slug" | "categories"> & {
    source_type: string | null;
    regions: { slug: string } | null;
    property_types: { slug: string } | null;
    rfp_categories: { trade_categories: { slug: string } | null }[] | null;
  };
  if (r.source_type === GC_PACKAGE) return null;
  return {
    ...r,
    region_slug: r.regions?.slug ?? null,
    property_type_slug: r.property_types?.slug ?? null,
    categories: (r.rfp_categories ?? []).map((c) => c.trade_categories?.slug).filter((s): s is string => !!s),
  };
}
