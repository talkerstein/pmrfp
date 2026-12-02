import { NextResponse } from "next/server";
import { D1ApiError, readD1Json } from "@/lib/d1/contracts";
import { matchesCustomerOrigin } from "@/lib/d1/staging-config";
import { checkRateLimit, rateLimitResponse } from "@/lib/rate-limit";
import { intelAvailability } from "@/lib/project-intel/db";
import { currentAsker } from "@/lib/project-intel/asker";
import { projectBySlug } from "@/lib/project-intel/dossier";
import { followProject, unfollowProject } from "@/lib/project-intel/ask/feedback";

/**
 * POST {slug, action: "follow" | "unfollow"}. Any signed-in account may
 * follow a project: PMRFP then sends one notification per material change
 * (new deadline, scope, qualification, award), never one per refresh.
 */
const PRIVATE = { "Cache-Control": "private, no-store" };
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: PRIVATE });
const SLUG = /^[a-z0-9][a-z0-9-]{0,140}$/;

export async function POST(request: Request) {
  if (!matchesCustomerOrigin(request)) return json({ error: "forbidden" }, 403);
  const limited = await checkRateLimit(request, "save-rfp");
  if (limited) return rateLimitResponse(limited);
  let b: Record<string, unknown>;
  try {
    const raw = await readD1Json(request, 2048);
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new D1ApiError(400, "invalid_request");
    b = raw as Record<string, unknown>;
  } catch (e) {
    const err = e instanceof D1ApiError ? e : new D1ApiError(400, "invalid_request");
    return json({ error: err.code }, err.status);
  }
  const action = b.action === "follow" || b.action === "unfollow" ? b.action : null;
  if (typeof b.slug !== "string" || !SLUG.test(b.slug) || !action) return json({ error: "invalid_request" }, 400);
  const asker = await currentAsker();
  if (!asker) return json({ error: "sign_in_required", signUp: true }, 401);
  const avail = await intelAvailability();
  if (!avail.ok) return json({ error: "not_available" }, 503);
  const project = await projectBySlug(avail.db, b.slug);
  if (!project) return json({ error: "not_found" }, 404);
  if (action === "follow") {
    const org = asker.organizationId.startsWith("user:") ? null : asker.organizationId;
    await followProject(avail.db, { userId: asker.userId, organizationId: org, projectId: project.id, version: project.version });
  } else {
    await unfollowProject(avail.db, asker.userId, project.id);
  }
  return json({ ok: true, following: action === "follow" });
}
