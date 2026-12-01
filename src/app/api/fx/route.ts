import { NextResponse } from "next/server";
import { getUsdPerCad } from "@/lib/fx";

// The upstream fetch and HTTP response are cached without prerendering to disk.
export const dynamic = "force-dynamic";

/** Today's CAD → USD rate for client price components (cached ~12h). */
export async function GET() {
  return NextResponse.json(await getUsdPerCad(), {
    headers: { "Cache-Control": "public, s-maxage=43200, stale-while-revalidate=86400" },
  });
}
