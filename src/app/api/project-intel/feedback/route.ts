import { NextResponse } from "next/server";
import { D1ApiError, UUID, readD1Json } from "@/lib/d1/contracts";
import { matchesCustomerOrigin } from "@/lib/d1/staging-config";
import { checkRateLimit, rateLimitResponse } from "@/lib/rate-limit";
import { intelAvailability } from "@/lib/project-intel/db";
import { currentAsker } from "@/lib/project-intel/asker";
import { recordFeedback } from "@/lib/project-intel/ask/feedback";

/** POST {answerId, label, note?}: feedback on one of the asker's own organization's answers. */
const PRIVATE = { "Cache-Control": "private, no-store" };
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: PRIVATE });

export async function POST(request: Request) {
  if (!matchesCustomerOrigin(request)) return json({ error: "forbidden" }, 403);
  const limited = await checkRateLimit(request, "save-rfp");
  if (limited) return rateLimitResponse(limited);
  let b: Record<string, unknown>;
  try {
    const raw = await readD1Json(request, 4096);
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new D1ApiError(400, "invalid_request");
    b = raw as Record<string, unknown>;
  } catch (e) {
    const err = e instanceof D1ApiError ? e : new D1ApiError(400, "invalid_request");
    return json({ error: err.code }, err.status);
  }
  if (typeof b.answerId !== "string" || !UUID.test(b.answerId) || typeof b.label !== "string") return json({ error: "invalid_request" }, 400);
  const asker = await currentAsker();
  if (!asker) return json({ error: "sign_in_required" }, 401);
  const avail = await intelAvailability();
  if (!avail.ok) return json({ error: "not_available" }, 503);
  const r = await recordFeedback(avail.db, {
    answerId: b.answerId, userId: asker.userId, organizationId: asker.organizationId, label: b.label,
    note: typeof b.note === "string" ? b.note : null,
  });
  if (!r.ok) return json({ error: r.reason }, r.reason === "not_found" ? 404 : 400);
  return json({ ok: true });
}
