import { NextResponse } from "next/server";
import { adsDb } from "@/lib/ads/db";
import { runRetention } from "@/lib/ads/retention";

/** Daily: roll up yesterday's metrics and apply the supplier-ads retention rules (lib/ads/retention.ts). */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret && request.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = await adsDb();
  if (!db) return NextResponse.json({ skipped: "no_database" });
  try {
    return NextResponse.json({ retention: await runRetention(db) });
  } catch (error) {
    const message = (error as Error).message;
    if (/no such table/i.test(message)) return NextResponse.json({ skipped: "tables_missing" });
    console.error("[ads] retention failed", message);
    return NextResponse.json({ error: "failed" }, { status: 500 });
  }
}
