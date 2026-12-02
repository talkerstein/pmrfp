import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { getStripe } from "@/lib/stripe/server";
import { adsEnvironment } from "@/lib/ads/config";
import { adsDb } from "@/lib/ads/db";
import { applyPaymentEvent } from "@/lib/ads/billing";
import { normalizeStripeEvent } from "@/lib/ads/stripe-events";

/**
 * Stripe webhook for supplier ads only (its own endpoint and signing secret,
 * PMRFP_ADS_STRIPE_WEBHOOK_SECRET). Signature first, then mode: a test-mode
 * event is refused on the live environment and the other way round. Each
 * event is applied once; unknown or unrelated events are acknowledged so
 * Stripe does not retry them forever.
 */
export async function POST(request: Request) {
  const secret = process.env.PMRFP_ADS_STRIPE_WEBHOOK_SECRET;
  if (!secret || !process.env.STRIPE_SECRET_KEY) return NextResponse.json({ error: "not_configured" }, { status: 503 });
  const body = await request.text();
  let event: Stripe.Event;
  try {
    event = getStripe().webhooks.constructEvent(body, request.headers.get("stripe-signature") ?? "", secret);
  } catch {
    return NextResponse.json({ error: "invalid_signature" }, { status: 400 });
  }
  if (event.livemode !== (adsEnvironment() === "live")) return NextResponse.json({ error: "wrong_mode" }, { status: 400 });
  const normalized = normalizeStripeEvent(event);
  if (!normalized) return NextResponse.json({ received: true, ignored: true });
  const db = await adsDb();
  if (!db) return NextResponse.json({ error: "unavailable" }, { status: 503 });
  try {
    const result = await applyPaymentEvent(db, normalized);
    return NextResponse.json({ received: true, result });
  } catch (error) {
    console.error("[ads] webhook failed", (error as Error).message);
    return NextResponse.json({ error: "retry" }, { status: 500 });
  }
}
