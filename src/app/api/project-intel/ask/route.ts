import { NextResponse } from "next/server";
import { D1ApiError, readD1Json } from "@/lib/d1/contracts";
import { matchesCustomerOrigin } from "@/lib/d1/staging-config";
import { checkRateLimit, rateLimitResponse } from "@/lib/rate-limit";
import { intelAvailability } from "@/lib/project-intel/db";
import { currentAsker } from "@/lib/project-intel/asker";
import { ask } from "@/lib/project-intel/ask/engine";
import { allowanceFor } from "@/lib/project-intel/ask/usage";
import type { ContextOverride } from "@/lib/project-intel/ask/context";

/**
 * POST {slug, question, override?: {trades?: string[], role?: "prime"|"sub"}, depth?: "standard"|"deep"}
 *   Same-origin, signed in, rate-limited. The organization is always the
 *   asker's own; nothing in the body can choose another.
 * GET ?slug=  the asker's allowance (used / remaining this month).
 */
const PRIVATE = { "Cache-Control": "private, no-store" };
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: PRIVATE });
const SLUG = /^[a-z0-9][a-z0-9-]{0,140}$/;
const TRADE = /^[a-z][a-z-]{1,40}$/;

function parseBody(raw: unknown): { slug: string; question: string; override?: ContextOverride; depth?: "standard" | "deep" } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new D1ApiError(400, "invalid_request");
  const b = raw as Record<string, unknown>;
  if (typeof b.slug !== "string" || !SLUG.test(b.slug)) throw new D1ApiError(400, "invalid_slug");
  if (typeof b.question !== "string") throw new D1ApiError(400, "invalid_question");
  const override: ContextOverride = {};
  if (b.override && typeof b.override === "object") {
    const o = b.override as Record<string, unknown>;
    if (Array.isArray(o.trades)) override.trades = o.trades.filter((t): t is string => typeof t === "string" && TRADE.test(t)).slice(0, 5);
    if (o.role === "prime" || o.role === "sub") override.role = o.role;
  }
  const depth = b.depth === "deep" ? "deep" : b.depth === "standard" ? "standard" : undefined;
  return { slug: b.slug, question: b.question.slice(0, 600), override, depth };
}

export async function GET() {
  const asker = await currentAsker();
  if (!asker) return json({ signedIn: false });
  const avail = await intelAvailability();
  if (!avail.ok) return json({ signedIn: true, available: false, reason: avail.reason });
  return json({ signedIn: true, available: true, allowance: await allowanceFor(avail.db, asker.organizationId, asker.plan, new Date()) });
}

export async function POST(request: Request) {
  if (!matchesCustomerOrigin(request)) return json({ error: "forbidden" }, 403);
  const limited = await checkRateLimit(request, "project-ask");
  if (limited) return rateLimitResponse(limited);
  let body: ReturnType<typeof parseBody>;
  try {
    body = parseBody(await readD1Json(request, 8192));
  } catch (e) {
    const err = e instanceof D1ApiError ? e : new D1ApiError(400, "invalid_request");
    return json({ error: err.code }, err.status);
  }
  const asker = await currentAsker();
  if (!asker) return json({ error: "sign_in_required", signUp: true }, 401);
  const avail = await intelAvailability();
  if (!avail.ok) return json({ error: "not_available", reason: avail.reason }, 503);
  try {
    const outcome = await ask(avail.db, { ...body, userId: asker.userId, organizationId: asker.organizationId, plan: asker.plan });
    switch (outcome.kind) {
      case "invalid": return json({ error: outcome.reason }, 400);
      case "not_found": return json({ error: "not_found" }, 404);
      case "not_entitled": return json({ error: "upgrade_required", plan: asker.plan }, 402);
      case "limit_reached": return json({ error: "limit_reached", allowance: outcome.allowance }, 429);
      default: {
        // The verifier's internal notes stay server-side; the user sees status and quality flags.
        const { verification, ...rest } = outcome;
        return json({ ...rest, verified: verification ? verification.ok : null });
      }
    }
  } catch (e) {
    console.error("[project-intel ask]", e instanceof Error ? e.message : e);
    return json({ error: "ask_failed" }, 500);
  }
}
