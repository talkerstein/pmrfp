import "server-only";
import { revalidatePath } from "next/cache";
import { UUID } from "@/lib/d1/contracts";
import { vpsAppDatabase } from "@/lib/d1/http-binding";
import { listVpsOwnerReviews, saveVpsReviewReply } from "@/lib/d1/vps-project-reviews";
import { createServiceClient } from "@/lib/supabase/service";
import { isServiceConfigured } from "@/lib/supabase/config";
import { checkRateLimitByIp } from "@/lib/rate-limit";
import type { ProjectSession } from "@/lib/projects/server";
import { parseReviewReply, type OwnerReview, type ReplyFailure } from "./reply";

/**
 * The company side of client reviews: read the published ones in the
 * dashboard and answer each once. Callers prove who the user is
 * (getProjectSession); this is not a "use server" module, so a browser
 * can't supply its own session.
 */

const native = () => process.env.PMRFP_VPS_CUSTOMER_ENGINE === "d1";

export interface OwnerReviews {
  reviews: OwnerReview[];
  /** The signed-in member is the company's owner or an admin on its account. */
  canReply: boolean;
}

/** Published reviews of the session's company. Empty when nothing is set up. */
export async function listOwnerReviews(session: ProjectSession): Promise<OwnerReviews> {
  const org = session.organization.id;
  try {
    if (native()) {
      const db = vpsAppDatabase();
      const [reviews, member] = await Promise.all([
        listVpsOwnerReviews(org, session.userId, db),
        db.prepare("SELECT role FROM organization_members WHERE organization_id=? AND user_id=?").bind(org, session.userId).first<{ role: string }>(),
      ]);
      return { reviews, canReply: member?.role === "owner" || member?.role === "admin" };
    }
    if (!isServiceConfigured()) return { reviews: [], canReply: false };
    const db = createServiceClient();
    const [{ data }, canReply] = await Promise.all([
      db.from("vendor_reviews")
        .select("id,reviewer_name,reviewer_company,rating,body,project_context,reply,reply_at,created_at,case_studies(title)")
        .eq("organization_id", org).eq("status", "published").order("created_at", { ascending: false }).limit(200),
      isOwnerOrAdmin(db, org, session.userId),
    ]);
    const rows = (data ?? []) as unknown as {
      id: string; reviewer_name: string; reviewer_company: string | null; rating: number; body: string;
      project_context: string | null; reply: string | null; reply_at: string | null; created_at: string;
      case_studies: { title: string } | null;
    }[];
    return {
      canReply,
      reviews: rows.map((r) => ({
        id: r.id, reviewerName: r.reviewer_name, reviewerCompany: r.reviewer_company, rating: r.rating, body: r.body,
        projectTitle: r.case_studies?.title ?? r.project_context, reply: r.reply, replyAt: r.reply_at, createdAt: r.created_at,
      })),
    };
  } catch (e) {
    console.error("[reviews/owner] list", e instanceof Error ? e.message : e);
    return { reviews: [], canReply: false };
  }
}

async function isOwnerOrAdmin(db: ReturnType<typeof createServiceClient>, org: string, userId: string): Promise<boolean> {
  const { data } = await db.from("organization_members").select("role").eq("organization_id", org).eq("user_id", userId).maybeSingle();
  const role = (data as { role: string } | null)?.role;
  return role === "owner" || role === "admin";
}

export type ReplyResult = { ok: true } | { ok: false; error: ReplyFailure };

/** Save the company's one reply to a published review of its own. */
export async function replyToReview(session: ProjectSession, input: { reviewId: unknown; reply: unknown }): Promise<ReplyResult> {
  const reviewId = typeof input.reviewId === "string" ? input.reviewId : "";
  if (!UUID.test(reviewId)) return { ok: false, error: "unavailable" };
  const parsed = parseReviewReply(input.reply);
  if (!parsed.ok) return { ok: false, error: parsed.error };
  if (!native() && !isServiceConfigured()) return { ok: false, error: "unavailable" };
  // Keyed by user: caps one account, wherever it signs in from.
  if (await checkRateLimitByIp(`user:${session.userId}`, "contact")) return { ok: false, error: "failed" };

  const org = session.organization.id;
  const now = new Date().toISOString();
  let slugs: { organizationSlug: string | null; projectSlug: string | null } | null = null;
  try {
    if (native()) {
      slugs = await saveVpsReviewReply({ reviewId, organizationId: org, userId: session.userId, reply: parsed.reply, now });
    } else {
      const db = createServiceClient();
      if (!(await isOwnerOrAdmin(db, org, session.userId))) return { ok: false, error: "unavailable" };
      const { data, error } = await db.from("vendor_reviews")
        .update({ reply: parsed.reply, reply_at: now })
        .eq("id", reviewId).eq("organization_id", org).eq("status", "published").is("reply", null)
        .select("organizations(slug),case_studies(slug)").maybeSingle();
      if (error) throw new Error(error.message);
      const row = data as unknown as { organizations: { slug: string } | null; case_studies: { slug: string } | null } | null;
      slugs = row ? { organizationSlug: row.organizations?.slug ?? null, projectSlug: row.case_studies?.slug ?? null } : null;
    }
  } catch (e) {
    console.error("[reviews/owner] reply", e instanceof Error ? e.message : e);
    return { ok: false, error: "failed" };
  }
  // Nothing written: not this company's review, not published, already
  // answered, or the member isn't an owner or admin.
  if (!slugs) return { ok: false, error: "unavailable" };

  // The public profile and the project page both show the reply.
  if (slugs.organizationSlug) revalidatePath(`/directory/${slugs.organizationSlug}`);
  if (slugs.projectSlug) revalidatePath(`/case-studies/${slugs.projectSlug}`);
  revalidatePath("/dashboard/projects");
  return { ok: true };
}
