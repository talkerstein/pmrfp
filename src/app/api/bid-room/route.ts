import { NextResponse } from "next/server";
import { getSession, isDemoMode } from "@/lib/access/access";
import { canSaveRfps, viewerOf } from "@/lib/access/free-actions";
import { D1ApiError, RFP_SLUG, readD1Json } from "@/lib/d1/contracts";
import { matchesCustomerOrigin } from "@/lib/d1/staging-config";
import { checkRateLimit, rateLimitResponse } from "@/lib/rate-limit";
import { MAX_SAVE_BYTES, OWN_ID, parseRoom } from "@/lib/bid-room/model";
import type { RoomSave } from "@/lib/bid-room/saver";
import { bidRoomDb, saveRoom } from "@/lib/bid-room/store";

/**
 * POST {owner, slug, rev, by, seq, room}: save the signed-in member's own Bid
 * Room (lib/bid-room/saver sends it).
 *
 * 200 {ok, rev} saved · 409 {error:"changed", rev, room, seen} saved from
 * another tab or phone since this copy was opened (`seen`: the last save of
 * this page that is in it) · 401 not signed in, or signed in
 * as someone else than the member the page was opened for · 403 not a Trade
 * Pro member now · 404 no such tender for this member.
 * The page's data is never cached and never leaves this member's account.
 */
const PRIVATE = { "Cache-Control": "private, no-store" };
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: PRIVATE });
const isCount = (v: unknown, from: number): v is number => typeof v === "number" && Number.isInteger(v) && v >= from && v <= 1_000_000_000;

function readBody(raw: unknown): RoomSave | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const { owner, slug, rev, by, seq, room } = raw as Record<string, unknown>;
  if (typeof owner !== "string" || !owner) return null;
  if (typeof slug !== "string" || !RFP_SLUG.test(slug)) return null;
  if (!isCount(rev, 0) || !isCount(seq, 1) || typeof by !== "string" || !OWN_ID.test(by)) return null;
  const parsed = parseRoom(room);
  return parsed ? { owner, slug, rev, by, seq, room: parsed } : null;
}

export async function POST(request: Request) {
  if (!matchesCustomerOrigin(request)) return json({ error: "forbidden" }, 403);
  const limited = await checkRateLimit(request, "bid-room");
  if (limited) return rateLimitResponse(limited);
  let input: ReturnType<typeof readBody>;
  try {
    input = readBody(await readD1Json(request, MAX_SAVE_BYTES));
  } catch (e) {
    const err = e instanceof D1ApiError ? e : new D1ApiError(400, "invalid_request");
    return json({ error: err.code }, err.status);
  }
  if (!input) return json({ error: "invalid_request" }, 400);
  // A local copy with no accounts: the page works, nothing is kept.
  if (isDemoMode()) return json({ ok: true, demo: true, rev: input.rev + 1 });

  const session = await getSession().catch(() => null);
  // A shared computer: someone else signed in while this page was open. It must not land in their account.
  if (!session || session.userId !== input.owner) return json({ error: "sign_in_required" }, 401);
  if (!canSaveRfps(viewerOf(session))) return json({ error: "trade_or_supplier_required" }, 403);
  if (!session.hasTradeAccess) return json({ error: "plan_required" }, 403);
  const db = bidRoomDb();
  if (!db) return json({ error: "not_available" }, 503);
  try {
    const { slug, room, rev, by, seq } = input;
    const result = await saveRoom(db, { userId: session.userId, slug, room, rev, by, seq });
    if (result.status === "saved") return json({ ok: true, rev: result.rev });
    if (result.status === "changed") return json({ error: "changed", rev: result.stored.rev, room: result.stored.room, seen: result.seen }, 409);
    return result.status === "plan" ? json({ error: "plan_required" }, 403) : json({ error: "not_found" }, 404);
  } catch (e) {
    // Never the room itself: what they wrote stays out of the logs.
    console.error("[bid-room] save failed", e instanceof Error ? e.message : "unknown");
    return json({ error: "try_again" }, 503);
  }
}
